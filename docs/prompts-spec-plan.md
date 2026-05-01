# Prompts, Spec, and Implementation Plan

## Assignment Spec Summary

Build a mission-critical Incident Management System that ingests high-volume distributed-stack signals, debounces duplicate component failures, stores raw and structured data separately, alerts responders, supports workflow state transitions, enforces mandatory RCA before closure, calculates MTTR, exposes health/metrics, and provides a React dashboard.

## Design Prompt Used

Act as a senior Staff Software Engineer and Distributed Systems Architect. Build a production-level IMS with high-level design, low-level design, concurrency strategy, data-layer separation, Node.js backend, React frontend, Docker Compose deployment, observability, tests, README, sample data, and bonus enhancements.

## Implementation Plan

1. Create a monorepo with `/backend`, `/frontend`, `/infra`, `/sample-data`, `/scripts`, and `/docs`.
2. Use Express for ingestion and operational APIs.
3. Use Redis Streams as the async ingestion buffer and worker queue.
4. Store raw signals in MongoDB and transactional workflow records in PostgreSQL.
5. Use Redis for debounce windows, rate limiting, and dashboard cache.
6. Implement Strategy Pattern for alert classification and State Pattern for incident lifecycle.
7. Build React/Zustand dashboard for feed, detail, raw signals, RCA, and transitions.
8. Add Docker Compose, SQL init, sample failure data, simulation script, and tests.
