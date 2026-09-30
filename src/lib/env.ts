import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1).default("postgresql://outbox:outbox@localhost:5432/outbox?schema=public"),
  REDIS_URL: z.string().url().default("redis://localhost:6379"),
  ELASTICSEARCH_NODE: z.string().url().optional(),
  ELASTICSEARCH_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().default("smtp.ethereal.email"),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(8),
  MIN_SEND_INTERVAL_MS: z.coerce.number().int().min(0).default(2000),
  MAX_EMAILS_PER_HOUR_PER_SENDER: z.coerce.number().int().positive().default(200),
  SLACK_NOTIFICATION_CHANNEL: z.string().optional(),
});

export const env = schema.parse({
  DATABASE_URL: process.env.DATABASE_URL,
  REDIS_URL: process.env.REDIS_URL,
  ELASTICSEARCH_NODE: process.env.ELASTICSEARCH_NODE,
  ELASTICSEARCH_API_KEY: process.env.ELASTICSEARCH_API_KEY,
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASS: process.env.SMTP_PASS,
  WORKER_CONCURRENCY: process.env.WORKER_CONCURRENCY,
  MIN_SEND_INTERVAL_MS: process.env.MIN_SEND_INTERVAL_MS,
  MAX_EMAILS_PER_HOUR_PER_SENDER: process.env.MAX_EMAILS_PER_HOUR_PER_SENDER,
  SLACK_NOTIFICATION_CHANNEL: process.env.SLACK_NOTIFICATION_CHANNEL,
});
