import { redis } from "@/lib/redis";

export class DeferredByRateLimit extends Error {
  constructor(public readonly retryAfterMs: number) {
    super("Sender hourly limit reached");
  }
}

export class DeferredByPacing extends Error {
  constructor(public readonly retryAfterMs: number) {
    super("Minimum send interval not reached");
  }
}

const hourWindow = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours());

export async function reserveSenderHour(sender: string, limit: number) {
  const current = hourWindow();
  const key = `outbox:hour:${sender}:${current.toISOString()}`;
  const ttl = 60 * 60 * 2;
  const result = await redis.eval(
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; if n>tonumber(ARGV[2]) then redis.call('DECR',KEYS[1]); return 0 end; return 1",
    1,
    key,
    ttl,
    limit,
  );
  if (result === 1) return;
  const next = new Date(current.getTime() + 60 * 60 * 1000);
  throw new DeferredByRateLimit(Math.max(1000, next.getTime() - Date.now()));
}

export async function reservePacingSlot(sender: string, intervalMs: number) {
  if (intervalMs <= 0) return;
  const key = `outbox:pacing:${sender}`;
  const now = Date.now();
  const scheduled = Number(await redis.eval(
    "local now=tonumber(ARGV[1]); local gap=tonumber(ARGV[2]); local prior=tonumber(redis.call('GET',KEYS[1]) or '0'); local slot=math.max(now,prior); redis.call('SET',KEYS[1],slot+gap,'PX',gap*2); return slot",
    1,
    key,
    now,
    intervalMs,
  ));
  if (scheduled > now) throw new DeferredByPacing(scheduled - now);
}

export async function markRateLimitNotification(sender: string) {
  const current = hourWindow().toISOString();
  return (await redis.set(`outbox:rate-alert:${sender}:${current}`, "1", "EX", 3700, "NX")) === "OK";
}
