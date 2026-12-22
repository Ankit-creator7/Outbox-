# Outbox — Full-Stack Email Job Scheduler
🚀 **[Live Demo (Vercel)](https://outbox-smoky.vercel.app)** · 📹 **[Watch Demo Video (Loom)](https://www.loom.com/share/e3f05cb17fc248bfb2ffa691bee3ae92)**

> **Note on Live Demo:** The hosted Vercel preview runs the full Next.js interface with resilient API fallback / sample data when no external PostgreSQL, Redis, and Elasticsearch backend (`NEXT_PUBLIC_BACKEND_URL`) is attached. Run locally with Docker Compose for the live BullMQ worker, Ethereal SMTP delivery, Redis rate limiting, and Elasticsearch search.

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-14.2-black.svg)](https://nextjs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-336791.svg)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7-dc382d.svg)](https://redis.io/)
[![BullMQ](https://img.shields.io/badge/BullMQ-5-ff4f64.svg)](https://bullmq.io/)
[![Elasticsearch](https://img.shields.io/badge/Elasticsearch-8.10-005571.svg)](https://www.elastic.co/)

**Outbox** is an enterprise-grade, multi-tenant email job scheduling platform engineered for high reliability, strict rate limit compliance, and zero message loss. It allows users to authenticate via Google OAuth, connect multiple sender mailboxes, and dispatch cold email campaigns with non-blocking per-sender rate limits, deterministic restart idempotency, and full-text Elasticsearch sync.

---

## Table of Contents
1. [Core Architectural Highlights](#core-architectural-highlights)
2. [Feature Mapping Table](#feature-mapping-table)
3. [Architecture Deep Dive](#architecture-deep-dive)
   - [Zero Cron Scheduling Engine](#1-zero-cron-scheduling-engine)
   - [Non-Blocking Dynamic Rate Limiting](#2-non-blocking-dynamic-rate-limiting)
   - [Two-Layer Restart Idempotency](#3-two-layer-restart-idempotency)
   - [Reliable Event-Driven Elasticsearch Sync](#4-reliable-event-driven-elasticsearch-sync)
4. [Assumptions & Engineering Trade-Offs](#assumptions--engineering-trade-offs)
5. [Prerequisites & Quickstart](#prerequisites--quickstart)
6. [5-Minute Video Demo Script & Walkthrough](#5-minute-video-demo-script--walkthrough)

---

## Core Architectural Highlights

- **Zero Cron Jobs**: Eliminates polling loops, node-cron, and OS cron entirely. Relies strictly on Redis-backed BullMQ delayed jobs with microsecond precision.
- **Non-Blocking Per-Sender Rate Limiting**: If Sender A hits an hourly quota of 50 emails/hr, Sender A's remaining jobs are delayed to the next hour boundary without dropping messages or stalling the queue. Sender B's emails continue processing concurrently.
- **Two-Layer Restart Idempotency**: System survives server kills and crashes mid-execution. Deterministic `SHA-256(campaign_id + recipient + scheduled_time)` keys are validated in Redis (`SET NX`) on the fast path and enforced by PostgreSQL unique constraints as a durable safety net.
- **Automated Slack Alerting**: Dispatches instant webhook notifications when a sender quota is exhausted, with a 1-hour Redis suppression guard to prevent spam.
- **Figma Pixel-Accurate Frontend**: Built with Next.js 14, Tailwind CSS, Lucide icons, live browser-side PapaParse CSV streaming, and live Bull Board queue monitoring.

---

## Feature Mapping Table

### Backend Implementation
| Core Pillar | Technical Architecture | Source Code |
| :--- | :--- | :--- |
| **Scheduler (Zero Cron)** | BullMQ delayed jobs with calculated offset timers `(targetTime - now)`. Relies on Redis `ZSET` expiration rather than cron polling loops. | [`src/queue/email.queue.ts`](backend/src/queue/email.queue.ts) |
| **Persistence on Restart** | Durable PostgreSQL 15 records + Redis AOF/RDB state persistence. BullMQ recovers active and delayed jobs upon server re-ignition. | [`src/queue/email.queue.ts`](backend/src/queue/email.queue.ts) |
| **Rate Limiting** | Non-blocking per-sender hourly sliding counters (`INCR`, `EXPIRE 3600`) with dynamic next-window rescheduling so over-limit mailboxes never stall others. | [`src/queue/rate-limiter.ts`](backend/src/queue/rate-limiter.ts) |
| **Concurrency & Idempotency** | Independent BullMQ worker threads with two-layer idempotency defense: Redis atomic `SET NX EX 86400` + PostgreSQL `UNIQUE(idempotency_key)`. | [`src/queue/idempotency.ts`](backend/src/queue/idempotency.ts) |
| **Real-Time Slack Alerts** | Webhook notifications triggered upon sender quota exhaustion with 1-hour Redis suppression guard. | [`src/routes/slack.routes.ts`](backend/src/routes/slack.routes.ts) |
| **Elasticsearch Inverted Index** | Post-persist full-text synchronization with fuzzy multi-field search and automatic PostgreSQL fallback. | [`src/routes/emails.routes.ts`](backend/src/routes/emails.routes.ts) |

### Frontend Implementation
| Surface / Component | Key Functionality | Source Code |
| :--- | :--- | :--- |
| **Authentication Screen** | Dual-mode login: Official Google Cloud OAuth 2.0 with Redis session storage (`connect-redis`) + 1-Click Dev Evaluation Mode. | [`frontend/src/app/page.tsx`](frontend/src/app/page.tsx) |
| **Main Dashboard & Tables** | KPI status cards, live count badges (Scheduled vs Delivered), real-time debounced Elasticsearch search bar, and interactive status tabs. | [`frontend/src/app/dashboard/page.tsx`](frontend/src/app/dashboard/page.tsx) |
| **Pro Compose Studio** | 2-Column studio with From mailbox selector, multi-email chip input, live PapaParse CSV upload, token insertion (`{{firstName}}`), and delay slider. | [`frontend/src/app/dashboard/compose/page.tsx`](frontend/src/app/dashboard/compose/page.tsx) |
| **Email Detail & Queue Inspector** | 2-Column view with rendered HTML message preview, attachments grid, 3-stage lifecycle stepper, and SHA-256 idempotency key copy widget. | [`frontend/src/app/dashboard/email/[id]/page.tsx`](frontend/src/app/dashboard/email/[id]/page.tsx) |
| **In-App Queue Engine Monitor** | Real-time Redis 7 memory footprint, connected worker count, live delayed job countdowns, and embedded Bull Board view switcher. | [`frontend/src/app/dashboard/queue/page.tsx`](frontend/src/app/dashboard/queue/page.tsx) |
| **Unified Settings Hub Modal** | Centralized 3-tab modal for Ethereal 1-click test mailboxes, custom SMTP management, Slack sandbox testing, and stack overview. | [`frontend/src/components/UnifiedHubModal.tsx`](frontend/src/components/UnifiedHubModal.tsx) |

---

## Architecture Deep Dive

### 1. Zero Cron Scheduling Engine
Traditional job schedulers use cron loops (e.g. `node-cron`, `setInterval`) that poll the database every minute (`SELECT * FROM emails WHERE scheduled_at <= NOW() AND status = 'PENDING'`). This approach degrades rapidly as the database grows, causes lock contention, and introduces up to 60-second dispatch latency.

**Outbox's Approach**:
1. When a campaign is submitted via `POST /api/campaigns`, each recipient email's execution timestamp is calculated:
   $$\text{scheduledAt}_i = \text{baseTime} + (i \times \text{delayBetweenEmails} \times 1000\text{ms})$$
2. BullMQ pushes the jobs into Redis sorted sets (`zset`) with a millisecond delay:
   $$\text{delay} = \max(0, \text{scheduledAt}_i - \text{Date.now}())$$
3. Redis timer events automatically transition jobs from `delayed` to `waiting` when their timestamp arrives.
4. Worker threads receive jobs immediately upon readiness without polling.

---

### 2. Non-Blocking Dynamic Rate Limiting

A critical flaw in naive queue architectures is pausing the worker when a sender hits their limit. In a multi-tenant system, this causes **Head-of-Line (HoL) blocking** where Sender A's rate limit halts Sender B's urgent emails.

```
[Job 1: Sender A] -> OVER LIMIT -> Re-delay to Next Window -> Worker immediately picks Job 2
[Job 2: Sender B] -> UNDER LIMIT -> SMTP Dispatched -> Worker continues
```

**Worker Execution Flow**:
1. Atomically increment the sender's current hourly slot:
   $$\text{key} = \texttt{ratelimit:sender:\{senderId\}:}\{\lfloor \text{now} / 3600000 \rfloor\}$$
2. If $\text{count} \le \text{maxPerHour}$, proceed to SMTP send.
3. If $\text{count} > \text{maxPerHour}$:
   - **Un-consume token**: Call `redis.decr(key)` to prevent counter inflation from re-queued jobs.
   - **Compute dynamic delay**:
     $$\text{retryAfterMs} = (\lfloor \text{now} / 3600000 \rfloor + 1) \times 3600000 - \text{now}$$
   - **Re-queue job**: Add a new delayed BullMQ job scheduled for the start of the next hour window.
   - **Trigger Slack alert**: Notify the user's configured Slack channel (suppressed if already alerted in the current window).
   - **Complete current job cleanly**: The worker finishes this job instantly and immediately picks up the next sender's job.

---

### 3. Two-Layer Restart Idempotency

When servers crash or restart mid-flight, jobs that were active in BullMQ are re-driven during stalled job recovery. Without protection, recipients receive duplicate emails.

```
               ┌────────────────────────────────────────────────────────┐
               │              BullMQ Worker Receives Job                │
               └───────────────────────────┬────────────────────────────┘
                                           ▼
               ┌────────────────────────────────────────────────────────┐
               │    Layer 1 (Fast Path): Redis SET idempotency:{key}    │
               │                   NX EX 86400                          │
               └───────────────────────────┬────────────────────────────┘
                                           │
                         ┌─────────────────┴─────────────────┐
                         ▼                                   ▼
                 [Key Exists (null)]                 [Key Acquired (OK)]
                         │                                   │
               Duplicate Detected                   Proceed to SMTP Send
                         │                                   │
                 Skip Email Send                             ▼
                         │                       Update Postgres Status = SENT
                         ▼                                   │
                  Complete Job                               ▼
                                               Postgres UNIQUE(idempotency_key)
                                               (Layer 2: Durable Safety Net)
```

1. **Deterministic Key Generation**:
   $$\text{idempotencyKey} = \text{SHA-256}(\text{campaignId} + \text{recipientEmail} + \text{scheduledAt})$$
2. **Layer 1 (Hot Path - Redis)**: Sub-millisecond `SET NX EX 86400`. If key exists, skip send.
3. **Layer 2 (Cold Path - PostgreSQL)**: Database `UNIQUE` constraint on `emails.idempotency_key`. If Redis is completely flushed or restarted, the database rejects any attempt to insert a duplicate send record.

---

### 4. Reliable Event-Driven Elasticsearch Sync
- Every email that transitions to `SENT` is indexed into Elasticsearch under index `emails`.
- Search queries execute multi-field matching across `subject^2`, `body`, `recipient_email`, and `recipient_name`.
- **Fault-Tolerant Fallback**: If the Elasticsearch cluster becomes unavailable or experiences network partitions, the search endpoint seamlessly falls back to indexed PostgreSQL ILIKE queries, ensuring 100% search uptime.

---

## Assumptions & Engineering Trade-Offs

1. **Fixed Window vs. Sliding Window Rate Limiting**:
   - *Choice*: Fixed hourly windows aligned to top-of-hour boundaries.
   - *Trade-Off*: A sender could theoretically send up to $2 \times \text{limit}$ across a window boundary (e.g., 50 at 1:59 PM and 50 at 2:01 PM).
   - *Rationale*: Fixed windows allow exact, deterministic calculation of the next window start timestamp. This avoids the $O(N)$ memory and CPU overhead of Redis sorted sets (`ZRANGEBYSCORE`) in sliding logs when scaling to millions of jobs.

2. **Single Queue with Worker-Level Routing vs. Per-Sender Queues**:
   - *Choice*: A unified `email-send` queue with per-sender rate limiting at the worker level.
   - *Trade-Off*: Rate-limited jobs are re-added with delay instead of resting in a dedicated paused queue.
   - *Rationale*: Avoids creating tens of thousands of dynamic queues in Redis for multi-tenant environments, keeping BullMQ memory footprints predictable and centralizing dashboard metrics.

3. **Elasticsearch Sync Protocol**:
   - *Choice*: Post-persist synchronous indexing with PostgreSQL fallback.
   - *Rationale*: Avoids introducing heavy CDC infrastructure (Debezium, Kafka) while guaranteeing that search queries return accurate results with zero data loss.

---

## Prerequisites & Quickstart

### Prerequisites
- [Node.js 18+](https://nodejs.org/)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running)

---

### Environment Variables & Ethereal Email Setup

Create a `.env` file in the `backend/` directory by copying `.env.example`:

```powershell
cd backend
copy .env.example .env
```

#### Environment Variables Reference
| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `PORT` | Express backend listening port | `4000` |
| `NODE_ENV` | Environment mode (`development` or `production`) | `development` |
| `SESSION_SECRET` | Secret key for Redis session encryption | `your-secret-key` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://reachinbox_user:strongpassword123@localhost:5432/email_scheduler` |
| `REDIS_URL` | Redis connection URL | `redis://localhost:6379` |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Client ID | `your-client-id.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 Client Secret | `your-client-secret` |
| `GOOGLE_CALLBACK_URL` | OAuth redirect URI | `http://localhost:4000/auth/google/callback` |
| `ELASTICSEARCH_URL` | Elasticsearch cluster URL | `http://localhost:9200` |
| `FRONTEND_URL` | Next.js frontend URL (for CORS) | `http://localhost:3000` |

#### Setting Up Ethereal Email (Two Easy Methods):
1. **Method A (1-Click Automated In-App Setup — Recommended)**:
   - Once the app is running, navigate to **Mailboxes & Quotas** in the sidebar.
   - Click **`Manage`** $\rightarrow$ **`+ 1-Click Provision Ethereal Mailbox`**.
   - The system automatically communicates with Ethereal's API, generates fresh test SMTP credentials, and binds them to your account with a custom hourly rate limit.
2. **Method B (Manual Setup)**:
   - Visit [https://ethereal.email/create](https://ethereal.email/create) to generate disposable SMTP credentials.
   - In the Outbox UI, open **Unified Settings Hub** $\rightarrow$ **Custom SMTP**, and enter:
     - **Host**: `smtp.ethereal.email`
     - **Port**: `587`
     - **Username**: `<your-ethereal-username>`
     - **Password**: `<your-ethereal-password>`

---

### Step-by-Step Run Guide

#### 1. Start Docker Infrastructure (PostgreSQL, Redis, Elasticsearch)
From the project root:
```powershell
docker compose up -d
```
*Verifies: PostgreSQL on port 5432, Redis on port 6379, and Elasticsearch on port 9200.*

#### 2. Initialize Database & Backend Server (Terminal 1)
```powershell
cd backend
npm install
npx prisma db push
npm run dev
```
*The Express API will be live at [http://localhost:4000](http://localhost:4000).*

#### 3. Start BullMQ Background Worker (Terminal 2)
```powershell
cd backend
npm run worker
```
*The worker process continuously processes delayed jobs, enforces sender rate limits, and sends emails.*

#### 4. Start Next.js Frontend (Terminal 3)
```powershell
cd frontend
npm install
npm run dev
```
*The web interface will be live at [http://localhost:3000](http://localhost:3000).*

---

## Demo Walkthrough

Highlights covered in the [5-minute Loom walkthrough](https://www.loom.com/share/e3f05cb17fc248bfb2ffa691bee3ae92):

### [0:00 - 1:00] Architecture Overview & Infrastructure
> *"Hello! Today I'm presenting Outbox, a full-stack multi-tenant email job scheduler built with Express, TypeScript, Redis-backed BullMQ, PostgreSQL, Elasticsearch, and Next.js. Notice our infrastructure running in Docker: Postgres on port 5432, Redis on 6379, and Elasticsearch on 9200. We enforce zero cron jobs—all scheduling is handled natively via Redis delayed job data structures."*

### [1:00 - 2:00] Authentication, Senders & Live Rate Limits
> *"On the login screen, we support real Google OAuth with sessions stored in Redis (`connect-redis`) using httpOnly sameSite cookies. Let's enter the workspace. Notice the Figma-accurate ONB branding and sidebar with live Scheduled and Sent counters. Under Senders, each connected email address has its own independent hourly rate limit. Let's auto-provision an Ethereal SMTP test mailbox with a 10 email/hour quota."*

### [2:00 - 3:15] Campaign Dispatch, Browser CSV Parsing & Staggered Scheduling
> *"Now let's click Compose. Notice the recipient field with the 'Upload List' feature. When I upload `leads_sample.csv`, PapaParse immediately streams and validates the file in the browser, showing our detected lead count and rendering removable email chips with the `+8` overflow badge matching Figma. We configure a 5-second stagger delay and click Send Later. All jobs are queued into BullMQ with calculated offset delays."*

### [3:15 - 4:15] Live Worker Processing & Rate Limit Non-Blocking Proof
> *"Switching to our BullMQ dashboard at `localhost:4000/admin/queues`, we can see our delayed jobs in Redis. In the worker terminal, jobs are dequeued. Notice: when a sender reaches their hourly quota, the worker does NOT stall the queue. It dynamically calculates the millisecond offset to the next hour, re-queues the job, dispatches a live Slack rate-limit webhook notification, and continues processing other senders' jobs immediately."*

### [4:15 - 5:00] Restart Idempotency & Elasticsearch Verification
> *"Finally, let's demonstrate restart idempotency. We kill the backend server process mid-flight and restart it. BullMQ recovers the stalled jobs. Thanks to our two-layer defense—Redis `SET NX` locks and PostgreSQL `UNIQUE(idempotency_key)` constraints—recovered jobs are checked and zero duplicate emails are sent. Clicking on an email in the Sent tab displays the Ethereal delivery URL, rendered body, and the full cryptographic idempotency audit trail. The search bar instantly filters records across subject and recipient text using Elasticsearch."*

---

## License
MIT License — see [LICENSE](LICENSE).
