import { EmailStatus } from "@prisma/client";
import { z } from "zod";
import { currentUser } from "@/lib/current-user";
import { db } from "@/lib/db";
import { enqueueDelivery } from "@/lib/queue";

const scheduleSchema = z.object({
  subject: z.string().trim().min(1).max(180),
  body: z.string().trim().min(1).max(50_000),
  recipients: z.array(z.string().email()).min(1).max(10_000),
  senderEmail: z.string().email(),
  startAt: z.string().datetime(),
  intervalMs: z.number().int().min(0).max(3_600_000),
  hourlyLimit: z.number().int().positive().max(100_000),
});

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const status = new URL(request.url).searchParams.get("status");
  const deliveries = await db.emailDelivery.findMany({
    where: {
      campaign: { ownerId: user.id },
      ...(status === "sent" ? { status: { in: [EmailStatus.SENT, EmailStatus.FAILED] } } : { status: { in: [EmailStatus.SCHEDULED, EmailStatus.PROCESSING] } }),
    },
    select: { id: true, recipient: true, subject: true, scheduledAt: true, sentAt: true, status: true, errorMessage: true },
    orderBy: status === "sent" ? { sentAt: "desc" } : { scheduledAt: "asc" },
    take: 100,
  });
  return Response.json({ deliveries });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = scheduleSchema.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 422 });
  const input = parsed.data;
  const requestKey = request.headers.get("idempotency-key") ?? crypto.randomUUID();
  const recipients = [...new Set(input.recipients.map((email) => email.toLowerCase()))];
  const startAt = new Date(input.startAt);
  if (startAt.getTime() < Date.now() - 60_000) return Response.json({ error: "Start time must be in the future." }, { status: 422 });

  const campaign = await db.campaign.create({
    data: {
      ownerId: user.id,
      senderEmail: input.senderEmail,
      subject: input.subject,
      body: input.body,
      startAt,
      intervalMs: input.intervalMs,
      hourlyLimit: input.hourlyLimit,
      deliveries: {
        create: recipients.map((recipient, index) => ({
          recipient,
          senderEmail: input.senderEmail,
          subject: input.subject,
          body: input.body,
          scheduledAt: new Date(startAt.getTime() + index * input.intervalMs),
          idempotencyKey: `${user.id}:${requestKey}:${recipient}`,
        })),
      },
    },
    include: { deliveries: { select: { id: true, scheduledAt: true } } },
  });

  await Promise.all(campaign.deliveries.map((delivery) => enqueueDelivery(delivery.id, delivery.scheduledAt)));
  return Response.json({ campaignId: campaign.id, scheduled: campaign.deliveries.length }, { status: 201 });
}
