import { Queue } from "bullmq";
import { redis } from "@/lib/redis";

export type SendEmailJob = { deliveryId: string };

export const EMAIL_QUEUE = "email-delivery";
export const emailQueue = new Queue<SendEmailJob>(EMAIL_QUEUE, {
  connection: redis,
  defaultJobOptions: {
    attempts: 24,
    removeOnComplete: { age: 60 * 60 * 24 * 7, count: 10_000 },
    removeOnFail: { age: 60 * 60 * 24 * 30, count: 10_000 },
  },
});

export async function enqueueDelivery(deliveryId: string, scheduledAt: Date) {
  const delay = Math.max(0, scheduledAt.getTime() - Date.now());
  await emailQueue.add("send", { deliveryId }, { jobId: `delivery-${deliveryId}`, delay });
}
