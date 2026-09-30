import "dotenv/config";
import express from "express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import { Worker } from "bullmq";
import nodemailer from "nodemailer";
import { EmailStatus } from "@prisma/client";
import { db } from "../src/lib/db";
import { env } from "../src/lib/env";
import { EMAIL_QUEUE, emailQueue, type SendEmailJob } from "../src/lib/queue";
import { redis } from "../src/lib/redis";
import { indexDelivery } from "../src/lib/search";
import { DeferredByPacing, DeferredByRateLimit, markRateLimitNotification, reservePacingSlot, reserveSenderHour } from "../src/lib/rate-limit";

async function reconcileScheduledDeliveries() {
  const deliveries = await db.emailDelivery.findMany({
    where: { status: EmailStatus.SCHEDULED },
    select: { id: true, scheduledAt: true },
    take: 10_000,
  });
  await Promise.all(deliveries.map((delivery) => emailQueue.add("send", { deliveryId: delivery.id }, {
    jobId: `delivery-${delivery.id}`,
    delay: Math.max(0, delivery.scheduledAt.getTime() - Date.now()),
  })));
}

async function transport() {
  if (env.SMTP_USER && env.SMTP_PASS) {
    return nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: false, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } });
  }
  const account = await nodemailer.createTestAccount();
  return nodemailer.createTransport({ host: account.smtp.host, port: account.smtp.port, secure: account.smtp.secure, auth: { user: account.user, pass: account.pass } });
}

async function notifySlack(ownerId: string, sender: string, limit: number) {
  const installation = await db.slackInstallation.findUnique({ where: { userId: ownerId } });
  if (!installation || !env.SLACK_NOTIFICATION_CHANNEL || !(await markRateLimitNotification(sender))) return;
  await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: { Authorization: `Bearer ${installation.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ channel: env.SLACK_NOTIFICATION_CHANNEL, text: `Outbox paused ${sender}: its hourly send limit (${limit}) has been reached. Pending deliveries will resume next hour.` }),
  });
}

async function main() {
const smtp = await transport();
await reconcileScheduledDeliveries();

const worker = new Worker<SendEmailJob>(
  EMAIL_QUEUE,
  async (job) => {
    const delivery = await db.emailDelivery.findUnique({ include: { campaign: true }, where: { id: job.data.deliveryId } });
    if (!delivery || delivery.status === EmailStatus.SENT) return;

    try {
      await reserveSenderHour(delivery.senderEmail, delivery.campaign.hourlyLimit || env.MAX_EMAILS_PER_HOUR_PER_SENDER);
      await reservePacingSlot(delivery.senderEmail, Math.max(delivery.campaign.intervalMs, env.MIN_SEND_INTERVAL_MS));
    } catch (error) {
      if (error instanceof DeferredByRateLimit) await notifySlack(delivery.campaign.ownerId, delivery.senderEmail, delivery.campaign.hourlyLimit);
      throw error;
    }

    await db.emailDelivery.update({ where: { id: delivery.id }, data: { status: EmailStatus.PROCESSING, errorMessage: null } });
    try {
      const info = await smtp.sendMail({ from: delivery.senderEmail, to: delivery.recipient, subject: delivery.subject, text: delivery.body });
      const sent = await db.emailDelivery.update({ where: { id: delivery.id }, data: { status: EmailStatus.SENT, sentAt: new Date(), providerMessage: info.messageId } });
      await indexDelivery({ id: sent.id, recipient: sent.recipient, senderEmail: sent.senderEmail, subject: sent.subject, status: sent.status, scheduledAt: sent.scheduledAt.toISOString(), sentAt: sent.sentAt?.toISOString() });
    } catch (error) {
      await db.emailDelivery.update({ where: { id: delivery.id }, data: { status: EmailStatus.FAILED, errorMessage: error instanceof Error ? error.message : "SMTP delivery failed" } });
      throw error;
    }
  },
  {
    connection: redis,
    concurrency: env.WORKER_CONCURRENCY,
    settings: {
      backoffStrategy: (_attempts, _type, error) => {
        if (error instanceof DeferredByRateLimit || error instanceof DeferredByPacing) return error.retryAfterMs;
        return 15_000;
      },
    },
  },
);

worker.on("failed", (job, error) => console.error(`Job ${job?.id} failed: ${error.message}`));
worker.on("error", (error) => console.error("Worker error", error));

const app = express();
const adapter = new ExpressAdapter();
adapter.setBasePath("/admin/queues");
createBullBoard({ queues: [new BullMQAdapter(emailQueue)], serverAdapter: adapter });
app.use("/admin/queues", (request, response, next) => {
  const token = request.headers.authorization?.split(" ")[1];
  const expected = Buffer.from(`${process.env.BULL_BOARD_USER}:${process.env.BULL_BOARD_PASSWORD}`).toString("base64");
  if (token !== expected) return response.status(401).setHeader("WWW-Authenticate", "Basic").end("Authentication required");
  next();
});
app.use("/admin/queues", adapter.getRouter());

const port = Number(process.env.PORT ?? process.env.WORKER_PORT ?? 4000);
app.listen(port, () => console.log(`Worker and Bull Board listening on :${port}`));

async function shutdown() {
  await worker.close();
  await emailQueue.close();
  await redis.quit();
  await db.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
}

void main().catch(async (error) => {
  console.error("Worker startup failed", error);
  await db.$disconnect();
  await redis.quit();
  process.exit(1);
});
