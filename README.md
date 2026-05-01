# Mission-Critical Incident Management System

Production-oriented Incident Management System (IMS) for ingesting high-volume failure signals, debouncing them into workflow-driven incidents, enforcing RCA before closure, and exposing an operator dashboard.

## 1. High-Level System Design (HLD)

### Architecture Diagram

```text
Distributed Stack
 APIs | MCP Hosts | Caches | Queues | RDBMS | NoSQL
        |
        v
+------------------+      +--------------------+
| Ingestion API    | ---> | Redis Streams       |
| Express + limiter|      | async durable buffer|
+------------------+      +--------------------+
        |                            |
        | 202 Accepted               v
        |                    +------------------+
        |                    | Worker Consumers |
        |                    | debounce + state |
        |                    +------------------+
        |                       |       |      |
        v                       v       v      v
+------------------+  +-----------+ +--------+ +------------------+
| React Dashboard  |  | MongoDB   | | Postgres| | Redis Dashboard |
| live feed + RCA  |  | raw lake  | | truth   | | hot-path cache  |
+------------------+  +-----------+ +--------+ +------------------+
                                      |
                                      v
                              signal_aggregates
                              minute time buckets
```

### Component Breakdown

Ingestion Layer: `POST /api/v1/signals` accepts single or batched JSON signals, validates shape, applies Redis-backed per-identity rate limiting, checks stream depth, and writes to Redis Streams. It does not synchronously write to MongoDB or PostgreSQL, so slow persistence cannot crash the hot path.

Processing Layer: `backend/src/worker.js` consumes Redis Streams with a consumer group, processes batches concurrently, retries transient failures, moves poison messages to a DLQ stream, and acknowledges only after successful storage and linking.

Storage Layer: MongoDB stores raw signal audit payloads, PostgreSQL stores transactional work items, RCA records, state transitions, and signal links, Redis stores hot dashboard state and debounce windows, and PostgreSQL `signal_aggregates` stores minute-level timeseries counters.

Workflow Engine: `backend/src/domain/workItemState.js` implements lifecycle transitions with a State Pattern. `backend/src/domain/alertStrategies.js` implements component-specific alert severity/channel selection with a Strategy Pattern.

API Layer: Express exposes ingestion, incident listing/detail, RCA submission, status transitions, `/health`, `/metrics`, and queue depth.

Frontend: React + Zustand dashboard polls active incidents, shows raw linked signals, supports status transitions, and validates/saves RCA fields.

### Data Flow

1. A system component emits a signal to `POST /api/v1/signals`.
2. API validates and normalizes each signal, checks rate and queue depth, then appends to Redis Streams.
3. Worker reads the stream using consumer groups.
4. Worker writes the raw signal to MongoDB for audit/query.
5. Worker resolves the debounce window for `component_id`.
6. First signal in a window creates a PostgreSQL work item transactionally.
7. Later signals inside the same 10 second component window append links to the same work item.
8. Worker updates MongoDB with `work_item_id`, updates Redis dashboard cache, and increments minute aggregates.
9. UI fetches active incidents from Redis-backed APIs and detail views from PostgreSQL + MongoDB.
10. RCA is submitted and MTTR is calculated from `start_time` and `end_time`.
11. Close transition is rejected unless RCA is complete.

### Handling 10k Signals/Sec Bursts

The ingestion API is intentionally thin: validate, rate-limit, enqueue, return `202`. Redis Streams absorbs burst pressure and lets workers scale horizontally by adding consumers in the same group. The API also caps batch size and stream depth, so it sheds load with `503 Retry-After` before memory exhaustion.

### Backpressure Strategy

- Redis Stream depth is checked before accepting new signals.
- `MAXLEN ~` keeps streams bounded.
- Ingestion rate limiter prevents one caller from cascading failure.
- Worker concurrency is bounded by `WORKER_PARALLELISM`.
- Consumer groups are created from stream offset `0`, so signals accepted before a worker starts are still processed.
- Workers reclaim stale pending messages with `XAUTOCLAIM`, so a crashed consumer does not strand incidents forever.
- Failed messages are retried and then sent to `ims:signals:dlq`.
- Persistence writes are retried with exponential backoff.

### Tradeoffs

Redis Streams is used instead of Kafka to keep the local submission easy to run while preserving async durable queue semantics, consumer groups, replay, and backpressure. At very large multi-region scale, Kafka/Pulsar would replace Redis Streams for partitioned retention and stronger operational tooling.

## 2. Low-Level Design (LLD)

### Entities

Signal: immutable raw event with `signal_id`, `component_id`, `component_type`, `event_type`, `message`, `received_at`, `source`, and arbitrary `payload`.

WorkItem: structured incident with `status`, severity, component, signal count, first/last signal timestamps, alert channels, and optimistic `version`.

RCA: mandatory closure record with incident start/end, category, fix applied, prevention steps, submitter, and computed `mttr_seconds`.

Component: monitored logical unit such as `RDBMS_PRIMARY_01`, `CACHE_CLUSTER_01`, or `MCP_HOST_07`.

### Database Schemas

SQL schema lives in `infra/postgres/001_init.sql`.

Core SQL tables:

- `work_items`: source of truth for incident lifecycle.
- `rca_records`: one complete RCA per work item.
- `work_item_signal_links`: structured linkage from work item to raw signal IDs.
- `work_item_transitions`: append-only lifecycle audit.
- `signal_aggregates`: minute buckets by component and severity.

MongoDB collection:

- `raw_signals`: full signal payload, indexed by `signal_id`, `component_id`, `received_at`, `work_item_id`, and severity.

### APIs

`POST /api/v1/signals`

```json
{
  "signals": [
    {
      "component_id": "CACHE_CLUSTER_01",
      "component_type": "CACHE",
      "event_type": "EVICTION_STORM",
      "message": "hit ratio dropped",
      "payload": { "hit_ratio": 0.41 }
    }
  ]
}
```

Response:

```json
{
  "accepted": 1,
  "stream": "ims:signals",
  "stream_ids": ["1710000000000-0"],
  "signal_ids": ["..."]
}
```

Other APIs:

- `GET /api/v1/incidents?status=ACTIVE&limit=100`
- `GET /api/v1/incidents/:id`
- `PUT /api/v1/incidents/:id/rca`
- `PATCH /api/v1/incidents/:id/status`
- `GET /health`
- `GET /metrics`
- `GET /api/v1/queue/depth`

### Debouncing Logic

`backend/src/services/debounceCoordinator.js` stores a Redis debounce window per `component_id`. The first worker to acquire the component lock creates the work item and writes `{ workItemId, windowStart }` with a 10 second window. Competing workers re-check the window after the lock is released. All signals inside the window reuse that `workItemId`, preventing duplicate incidents during bursts.

### Work Item Linking

Each signal is first upserted into MongoDB. After debounce resolution, PostgreSQL records the link in `work_item_signal_links`, and MongoDB raw signal documents are updated with `work_item_id`. This gives fast structured joins in SQL and raw payload lookup in MongoDB.

### MTTR Calculation

`backend/src/domain/rcaValidation.js` computes `mttr_seconds = end_time - start_time`. The API rejects missing fields and inverted timestamps.

### Design Patterns

Strategy Pattern: `selectAlertingStrategy(componentType)` maps component classes to severity, channels, and escalation policy. RDBMS is P0, cache is P2, queue/MCP/NoSQL are P1 by default.

State Pattern: `assertValidTransition(current, target, context)` delegates rules to state objects and blocks invalid transitions. `RESOLVED -> CLOSED` requires a complete RCA.

## 3. Concurrency & Async Design

The system is event-driven. API instances enqueue only; worker instances process with bounded concurrency. Redis consumer groups ensure each signal is owned by one consumer, and stale pending messages are reclaimed after `PENDING_MIN_IDLE_MS`. PostgreSQL status transitions use `SELECT ... FOR UPDATE`, which prevents race conditions when two responders attempt conflicting updates. Signal writes are idempotent through unique `signal_id` in MongoDB, a unique SQL signal-link index, and `ON CONFLICT DO NOTHING` guarded counters.

## 4. Data Layer Design

Data Lake: MongoDB keeps high-volume raw payloads because signals vary by component and need flexible payload query.

Source of Truth: PostgreSQL owns workflow, RCA, state transitions, and transactional links.

Cache: Redis stores dashboard-ready active incident JSON and severity ordering to avoid polling PostgreSQL on every refresh.

Aggregation Store: PostgreSQL `signal_aggregates` keeps minute-level buckets. In production this can move to TimescaleDB, ClickHouse, Druid, or Prometheus remote-write.

## 5. Backend Implementation

Backend code is under `backend/src`.

Folder highlights:

```text
backend/src
  app.js                     Express routes and error handling
  server.js                  API process
  worker.js                  Redis Stream consumer
  db/                        Postgres, Mongo, Redis clients
  domain/                    pure validation, state, strategy, debounce rules
  services/                  ingestion, processing, persistence, cache
  utils/                     retry, logger, async handler
```

Implemented:

- Signal ingestion API with rate limiting.
- Async Redis Streams producer/consumer.
- Debounce and work item creation.
- Raw signal storage and SQL signal linking.
- Mandatory RCA validation.
- MTTR calculation.
- `/health` and `/metrics`.
- Throughput logging every 5 seconds.
- Retry logic and DLQ.
- Idempotent signal replay handling to avoid duplicate work item links or inflated signal counts.

## 6. Frontend

Frontend code is under `frontend/src`.

Components:

- `IncidentFeed.jsx`: active incidents sorted by severity.
- `IncidentDetail.jsx`: status, facts, raw signals, RCA panel.
- `RCAForm.jsx`: datetime pickers, category dropdown, fix/prevention text areas.
- `StatusStepper.jsx`: lifecycle transition controls.
- `store/incidentsStore.js`: Zustand API state.

The UI polls every 3 seconds and is responsive across desktop and mobile.

## 7. DevOps & Deployment

Services in `docker-compose.yml`:

- `backend`: Express ingestion/API.
- `worker`: async signal processor.
- `frontend`: React build served by Nginx.
- `redis`: stream, cache, debounce, rate limit.
- `postgres`: source of truth and aggregates.
- `mongo`: raw signal lake.

Run locally:

```bash
docker compose up --build
```

Open:

- Frontend: http://localhost:5173
- Backend health: http://localhost:8080/health
- Metrics: http://localhost:8080/metrics

## 8. Observability & Resilience

Logging: Pino structured logs include throughput, retries, DLQ movement, and startup details.

Metrics:

- `ims_signals_accepted_total`
- `ims_signals_processed_total`
- `ims_signals_failed_total`
- `ims_signal_queue_depth`
- process and Node.js default metrics

Health checks validate PostgreSQL, MongoDB, and Redis.

Recovery:

- API can continue accepting while SQL/Mongo are slow until stream depth limit is reached.
- Worker retries transient DB failures.
- Poison events go to DLQ instead of blocking the stream.
- Redis dashboard cache is rebuilt from PostgreSQL on cache miss.

## 9. Testing Strategy

Unit tests:

```bash
npm --prefix backend test
```

Covered:

- RCA mandatory field validation.
- MTTR calculation.
- Close transition rejection without RCA.
- Debounce reuse and expiry policy.
- Signal normalization and batch-size validation.

Load testing:

```bash
node scripts/simulate-failure.mjs --url http://localhost:8080/api/v1/signals --batch-size 100
```

For sustained 10k/sec validation, run k6/vegeta against `POST /api/v1/signals` with 100 to 500 signal batches and observe stream depth, accepted/sec, processed/sec, and DLQ count.

## 10. README Content

This README includes the architecture explanation, setup steps, backpressure explanation, API examples, test instructions, and sample data simulation required by the assignment.

## 11. Bonus Enhancements

- WebSocket or Server-Sent Events dashboard updates.
- Slack, PagerDuty, Opsgenie alert strategy adapters.
- ML-assisted incident grouping using component topology, trace IDs, and message embeddings.
- Runbook suggestions generated from historical RCA records.
- Multi-tenant org isolation and RBAC.
- Kafka/Pulsar queue backend for partitioned global ingestion.
- TimescaleDB/ClickHouse for long-retention analytics.
- OpenTelemetry tracing across API, stream, worker, and DB writes.
