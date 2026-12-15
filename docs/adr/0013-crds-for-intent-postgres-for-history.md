# 0013. CRDs for intent, Postgres for audit, cost and history

Status: accepted 2026-12-14 (work item 0002).

## Context

Nebula needs a store for what should run, and a store for what happened. etcd is
built for the first: small objects, watches, optimistic concurrency, a size limit
around 1.5 MB per object and a few GB in total. It is poor at the second: no
queries across objects, no aggregation, and history grows without bound.

## Decision

- Kubernetes custom resources hold intent and observed status (`ModelDeployment`,
  `Cluster`, later `TrainingRun`, `Workspace`). Controllers reconcile them.
- Postgres holds append-mostly records: the audit log, idempotency keys, chat
  request history (which feeds metrics until VictoriaMetrics exists), spend
  samples, and later approvals, job history and model metadata.
- Nothing is the source of truth in both. A resource never reads Postgres to
  decide what to run.

## Consequences

- Every write touches two stores without a shared transaction. ADR 0016 says how.
- Reads of current state come from the informer cache; reads of history come from
  SQL.
- The hub can lose Postgres and keep running workloads; it loses audit and cost
  views until it is back.
