# Outbox Scheduler

Production-oriented email scheduling with a Next.js dashboard, an Express/BullMQ worker, Postgres, Redis, Elasticsearch indexing, Ethereal SMTP, and OAuth for Google and Slack.

## Architecture

`apps` are intentionally separated by runtime responsibility:

- **Next.js web/API**: deploy this repository root to Vercel. It handles Google login, dashboard rendering, schedule requests, and Slack OAuth callbacks.
- **Express worker**: deploy `Dockerfile.worker` to Railway, Render, Fly.io, ECS, or another always-on container service. It owns BullMQ processing and the live Bull Board at `/admin/queues`.
- **Postgres / Redis / Elasticsearch**: managed services in production, or the included Docker Compose stack locally.

A long-lived BullMQ consumer must not run inside a Vercel function: serverless instances are request-scoped and can stop between jobs. The web tier is still fully Vercel-compatible; the worker uses the same database and Redis connection strings.

## Local setup

1. Copy `.env.example` to `.env` and fill Google OAuth credentials. Set the Google redirect URI to `http://localhost:3000/api/auth/callback/google`.
2. Start dependencies: `docker compose up -d`.
3. Install packages: `npm install`.
4. Generate the client and apply the schema: `npm run db:generate`, then `npm run db:push`.
5. Start the dashboard: `npm run dev`.
6. Start the worker in a second terminal: `npm run worker`.

Open `http://localhost:3000`. Bull Board is at `http://localhost:4000/admin/queues` and uses the configured basic-auth credentials.

## OAuth configuration

Google uses Auth.js with `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and `AUTH_SECRET`. For Vercel, set `APP_URL` to the production web URL and add its Google callback URI.

Slack Connect initiates Slack OAuth with `chat:write`, persists the installation token per user, and posts a live `chat.postMessage` when that user's sender reaches its hourly cap. Set `SLACK_NOTIFICATION_CHANNEL` to a channel ID the installed app can post into; add `${APP_URL}/api/slack/callback` as the Slack redirect URL.

## Creating credentials

Keep every value below server-side in `.env` locally and Vercel's **Project Settings > Environment Variables** in production. Never prefix these names with `NEXT_PUBLIC_`, and never commit `.env`.

### Google login

1. Go to [Google Cloud Console](https://console.cloud.google.com/), create or select a project, then open **APIs & Services > OAuth consent screen**. Choose External for a normal public demo, fill in the app details, and add your own Google account as a test user while the app remains in Testing.
2. Open **Credentials > Create credentials > OAuth client ID**, choose **Web application**, and add these Authorized redirect URIs:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://your-vercel-domain.vercel.app/api/auth/callback/google`
3. Copy the client ID to `AUTH_GOOGLE_ID` and client secret to `AUTH_GOOGLE_SECRET`.
4. Generate `AUTH_SECRET` locally with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.

### Slack rate-limit alerts

1. Go to [Slack API Apps](https://api.slack.com/apps), select **Create New App > From scratch**, and choose the Slack workspace where alerts should appear.
2. In **OAuth & Permissions**, add the Bot Token Scope `chat:write`. Add the redirect URL `http://localhost:3000/api/slack/callback` locally and `https://your-vercel-domain.vercel.app/api/slack/callback` for production.
3. Install the app to the workspace. Copy its client ID and secret into `SLACK_CLIENT_ID` and `SLACK_CLIENT_SECRET`.
4. Invite the installed Slack app into the alert channel with `/invite @YourAppName`; use that channel's ID as `SLACK_NOTIFICATION_CHANNEL`.

### SMTP, database, Redis, and search

- Create Ethereal SMTP credentials at [ethereal.email](https://ethereal.email/create) and set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS`. The worker can generate a temporary Ethereal account when these are omitted, but explicit credentials make previews stable across restarts.
- Use Vercel Postgres, Neon, Supabase, or Railway Postgres for `DATABASE_URL`; provision Redis with Upstash or Redis Cloud for `REDIS_URL`; use Elastic Cloud for `ELASTICSEARCH_NODE` if you need hosted search.
- Set `APP_URL` to `http://localhost:3000` locally and the exact `https://...vercel.app` URL in Vercel. Put the same SMTP, database, Redis, Slack, and Elasticsearch values on the worker host.

## Scheduling and delivery behavior

- A schedule request creates a campaign and durable Postgres delivery records, then adds one BullMQ delayed job per record with `jobId=delivery-<deliveryId>`.
- BullMQ keeps delayed jobs in Redis, so process restarts do not reschedule previously delivered emails. The worker checks the database state and skips an already-sent job, giving a second idempotency guard.
- `WORKER_CONCURRENCY` controls parallel job processing (default `8`).
- `MIN_SEND_INTERVAL_MS` defaults to `2000`. A Redis Lua operation allocates send slots atomically across worker instances, applying the configured campaign delay or global minimum, whichever is larger.
- `MAX_EMAILS_PER_HOUR_PER_SENDER` is configurable. Each campaign may override it. Redis atomically reserves a per-sender, per-hour slot; if the cap is reached, BullMQ retries the same job at the next hour boundary. Jobs are deferred rather than discarded, and a Redis `SET NX` key limits Slack to one rate-limit alert per sender per hour.
- At 1000 simultaneous scheduled emails, jobs are persisted first, worker concurrency remains bounded, and Redis pacing/rate reservations serialize access without in-memory counters.

## Elasticsearch

The worker indexes every successful delivery into `email-deliveries` using the delivery ID as its document ID. This keeps indexing idempotent. The web API currently uses Postgres for small, tenant-scoped dashboard filters; swap `/api/search` to an Elasticsearch `multi_match` query for large production datasets without changing the worker contract.

## Production deployment

Create the following environment variables in Vercel: `DATABASE_URL`, `REDIS_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `APP_URL`, `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, and `SLACK_NOTIFICATION_CHANNEL`. Add the SMTP and Elasticsearch variables to both Vercel and the worker host. Deploy the worker image separately with the same `DATABASE_URL` and `REDIS_URL`.

Use a managed Redis service with durable persistence and a managed Postgres database. Do not run `docker-compose.yml` on Vercel; it is intended for local development.
