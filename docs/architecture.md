# IMS Architecture Notes

## Technology Choices

The implementation uses Node.js and Express for the API because the ingestion path is IO-heavy and benefits from async concurrency. Redis Streams provides a durable queue, consumer groups, pending-message ownership, and bounded memory controls. MongoDB is the raw signal lake because signal payloads are heterogeneous. PostgreSQL is the transactional source of truth because incident state changes, RCA records, and audits need ACID semantics. Redis also serves the dashboard cache, rate limiter, and debounce coordinator.

## Failure Mediation Workflow

```text
OPEN -> INVESTIGATING -> RESOLVED -> CLOSED
  |           |              |
  +-----------+--------------+
```

`CLOSED` is terminal. `RESOLVED -> CLOSED` requires a complete RCA. All transitions are performed inside a PostgreSQL transaction with row-level locking.

## Debounce Guarantees

The debouncer is component-scoped. Within a 10 second window, one work item is created per component. The worker acquires a short Redis lock before creation and then writes the work item ID into the component debounce key. Other workers re-check after waiting, so bursty signals converge on the same work item.

## Backpressure

The system protects itself in layers:

1. API rate limiting by API key or IP.
2. Maximum accepted batch size.
3. Redis Stream depth guard.
4. Approximate stream trimming.
5. Bounded worker parallelism.
6. Stale pending-message reclaim with `XAUTOCLAIM`.
7. Idempotent signal links through MongoDB `signal_id` and a unique SQL signal index.
8. Retry with exponential backoff.
9. DLQ for poison messages.

## Kafka Upgrade Path

Redis Streams can be replaced by Kafka with one topic such as `ims.signals.raw`, partitioned by `component_id`. The worker consumer group semantics remain the same. Debounce windows still use Redis or a compacted Kafka state store. MongoDB and PostgreSQL writes do not change.
