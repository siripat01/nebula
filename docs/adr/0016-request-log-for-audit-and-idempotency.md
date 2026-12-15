# 0016. A request log in Postgres for audit and idempotency

Status: accepted 2026-12-14 (work item 0002).

## Context

A create writes a custom resource to the Kubernetes API and an audit row to
Postgres (ADR 0013). The two cannot share a transaction. Clients (the console,
the CLI, and agents through MCP) retry on timeouts, so a create must also be safe
to repeat. The contract promises a synchronous `201` with the created deployment.

## Decision

One table, `request_log`, is both the audit log and the idempotency store. A
write runs in this order:

1. Insert a `pending` row: actor, project, action, target, body hash, and the
   `Idempotency-Key` if sent (unique per actor). A conflict on the key returns the
   stored response if the body hash matches, or `409` if it does not.
2. Create the resource, labelled `nebula.dev/request-id=<row id>`.
3. Update the row to `committed` (or `failed`) with the HTTP status and response.

A sweeper runs every 30 s. For each row `pending` for more than 30 s, it looks up
the resource by the request-id label: found → `committed`, not found → `failed`.

## Consequences

- No write reaches Kubernetes without an audit row first, so a crash never loses
  the record of an attempt.
- A crash after step 2 leaves a resource whose row is pending for at most a minute;
  the label makes the sweeper's answer exact.
- Rejected requests (validation, conflict, auth after the actor is known) are
  audited too.
- If Postgres is down, writes fail with `503` while reads keep working. Writes
  without an audit trail are not allowed.
- Rejected alternative: a transactional outbox with a relay to Kubernetes. It
  would make create asynchronous and break the `201` promise in the contract.
