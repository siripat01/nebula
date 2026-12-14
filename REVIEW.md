# Review checklist

Reviewers, human or agent, check every PR against this list. A finding cites the
item number.

## Correctness

1. Each requirement in the work item's `spec.md` is implemented, and each row of
   `plan.md` Proof has evidence in the PR's Verification section.
2. Controllers are idempotent: running a reconcile twice, or after a crash,
   converges to the same state.
3. Status and lifecycle are modelled as explicit states (Workspace, TrainingRun,
   Approval), not as combinations of booleans.
4. External input (API requests, MCP tool arguments, cloud API responses) is
   parsed and validated at the boundary; internal code trusts the types.

## Security

5. No long-lived credentials anywhere: no access keys, no kubeconfigs with static
   tokens, no secrets in Git, images or logs. Cloud access goes through workload
   identity.
6. Every write path goes through the API server's authorization, policy and
   audit. The web UI, CLI and MCP server have no private back doors.
7. MCP write tools support dry-run, require an idempotency key, apply the
   project budget and approval threshold, and act with the calling person's
   permissions only.
8. Project isolation holds: one project cannot read, change or schedule onto
   another's resources.

## Cost

9. Nothing new keeps a GPU running by default. New GPU workloads scale to zero or
   have an idle stop, and spot is the default where the workload can be preempted.
10. Cross-cloud data movement is either avoided or counted in the placement score.

## Operability

11. New components export metrics the dashboards need, and failures surface as a
    readable condition or event (`explain_why_pending` can explain it).
12. `make up` and `make down` still rebuild and remove everything the change adds.

## Docs

13. A decision a reviewer would ask "why?" about has an ADR in `docs/adr/`.
14. `docs/design.md` and the work item reflect what was actually built.
