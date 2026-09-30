# Outbox Scheduler

Production-oriented email scheduling with a Next.js dashboard, an Express/BullMQ worker, Postgres, Redis, Elasticsearch indexing, Ethereal SMTP, and OAuth for Google and Slack.

## Submission demo

**Demo video:** Add the final recording link here before submitting: `[5-minute demo video](REPLACE_WITH_VIDEO_LINK)`.

The recording checklist is included in [docs/demo-script.md](docs/demo-script.md). It covers scheduling emails, the Scheduled and Sent dashboard views, a worker restart, and a rate-limit demonstration.

## Features implemented

| Area | Implemented functionality |
| --- | --- |
| Backend scheduler | TypeScript API stores a campaign and individual delivery rows in PostgreSQL, then creates BullMQ delayed jobs in Redis. |
| Persistence and idempotency | Delivery rows are durable; each queue job has a deterministic `delivery-<id>` ID; sent deliveries are skipped if a job is replayed. The worker reconciles scheduled rows at startup. |
| Concurrency and pacing | `WORKER_CONCURRENCY` sets BullMQ parallelism. Redis Lua operations reserve pacing slots across worker instances. |
| Rate limiting | A Redis-backed per-sender/per-hour counter defers, rather than drops, work at the next hourly window. |
| Search | Successful deliveries are indexed in Elasticsearch using the delivery ID as the document ID. |
| Notifications | Slack OAuth installation is stored per user; an hourly-limit event sends one Slack alert per sender per hour when connected. |
| Authentication | Google OAuth login through Auth.js, with the signed-in user's name, email, and avatar shown in the dashboard. |
| Frontend | Figma-inspired dashboard, compose flow, CSV/text lead parsing, scheduling controls, scheduled/sent views, loading states, empty states, and inline errors. |
| Queue visibility | Express-hosted Bull Board provides protected real-time BullMQ visibility. |

## Architecture

`apps` are intentionally separated by runtime responsibility:

- **Next.js web/API**: deploy this repository root to Vercel. It handles Google login, dashboard rendering, schedule requests, and Slack OAuth callbacks.
- **Express worker**: deploy `Dockerfile.worker` to Railway, Render, Fly.io, ECS, or another always-on container service. It owns BullMQ processing and the live Bull Board at `/admin/queues`.
- **Postgres / Redis / Elasticsearch**: managed services in production, or the included Docker Compose stack locally.

A long-lived BullMQ consumer must not run inside a Vercel function: serverless instances are request-scoped and can stop between jobs. The web tier is still fully Vercel-compatible; the worker uses the same database and Redis connection strings.

### Scheduling, persistence, and restart behavior

1. The frontend submits a campaign to `POST /api/emails`.
2. The API writes the campaign and all recipient deliveries to PostgreSQL in durable rows.
3. The API adds a delayed BullMQ job for each delivery. Redis owns delayed-job timing; no cron job is used.
4. At startup, the worker reconciles remaining `SCHEDULED` rows back into the queue using the same deterministic job ID. Existing BullMQ job IDs make this safe to repeat.
5. Before SMTP delivery, the worker checks the database state and returns immediately for a previously sent record. This protects against duplicate sends after retries or restarts.

### Rate limiting and concurrency

- `WORKER_CONCURRENCY` controls how many BullMQ jobs one worker can process at once.
- A Redis Lua operation allocates a send slot per sender, enforcing `max(campaign interval, MIN_SEND_INTERVAL_MS)` across all workers.
- A second Redis Lua operation increments a sender-and-hour key atomically. If `MAX_EMAILS_PER_HOUR_PER_SENDER` is exhausted, the job throws a retryable error with a delay until the next hour rather than failing permanently.
- A Redis `SET NX` key prevents duplicate Slack alerts for the same sender and hour.

## Run locally

### Prerequisites

- Node.js 22+
- Docker Desktop (for local PostgreSQL, Redis, and Elasticsearch)
- A Google OAuth client for login
- An Ethereal account for stable fake SMTP credentials

### 1. Configure environment variables

Copy `.env.example` to `.env`, then fill the secrets described below. Add this local Google redirect URI in Google Cloud Console:

```txt
http://localhost:3000/api/auth/callback/google
```

### 2. Run infrastructure and database

```powershell
docker compose up -d
npm install
npm run db:generate
npm run db:push
```

### 3. Run the frontend and API

In the first terminal:

```powershell
npm run dev
```

Open `http://localhost:3000` and sign in with Google.

### 4. Run the backend worker

In a second terminal:

```powershell
npm run worker
```

Bull Board is at `http://localhost:4000/admin/queues` and uses `BULL_BOARD_USER` / `BULL_BOARD_PASSWORD` basic authentication.

## Environment variables

| Variable | Required by | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | API and worker | PostgreSQL connection string. |
| `REDIS_URL` | API and worker | Redis connection string for BullMQ, rate limiting, and pacing. |
| `ELASTICSEARCH_NODE` | Worker | Elasticsearch endpoint. |
| `ELASTICSEARCH_API_KEY` | Worker, hosted Elasticsearch only | Optional Elastic Cloud API key. |
| `AUTH_SECRET` | Frontend/API | Auth.js session encryption secret. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Frontend/API | Google OAuth Web Client credentials. |
| `APP_URL` | Frontend/API | Public web URL, used by Slack OAuth callbacks. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Worker | Ethereal SMTP connection details. |
| `WORKER_CONCURRENCY` | Worker | Number of simultaneous BullMQ jobs. |
| `MIN_SEND_INTERVAL_MS` | Worker | Provider-throttling delay floor per sender. |
| `MAX_EMAILS_PER_HOUR_PER_SENDER` | Worker | Sender-level hourly cap. |
| `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` | Frontend/API | Slack OAuth credentials. |
| `SLACK_NOTIFICATION_CHANNEL` | Worker | Channel ID for rate-limit alerts. |
| `BULL_BOARD_USER`, `BULL_BOARD_PASSWORD` | Worker | Bull Board basic-auth credentials. |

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

## Assumptions, shortcuts, and trade-offs

- **Deployment split:** Vercel hosts the Next.js dashboard/API; a persistent Railway-style service hosts the Express/BullMQ worker. Running a long-lived BullMQ worker in Vercel serverless functions would be unreliable.
- **Ethereal is demo-only:** Ethereal proves SMTP integration but does not deliver to real inboxes. A production provider such as SES, Postmark, or Resend should replace it for a real product.
- **Fixed hourly windows:** The rate limiter uses a simple sender/hour Redis key. It is atomic across workers and easy to observe, but a rolling window or provider-specific limiter may be fairer in a high-volume product.
- **Search read path:** The worker indexes sent delivery documents in Elasticsearch. The current dashboard's lightweight filter still queries Postgres; a production-scale global search endpoint should query Elasticsearch directly.
- **Slack token storage:** Tokens are persisted to satisfy OAuth reconnect behavior. A production deployment should encrypt this column with a KMS or application-level envelope encryption before storing it.
- **No retry UI:** BullMQ retries transient worker failures; the dashboard currently focuses on scheduled and sent/failed records rather than exposing manual retry/cancel controls.
- **One tenant per authenticated user:** The current ownership boundary is the Google-authenticated user. A team/organization model can be added if multiple users must share senders and Slack installations.
