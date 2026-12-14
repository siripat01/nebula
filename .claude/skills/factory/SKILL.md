---
name: factory
description: Nebula's AI-native SDLC. Moves a work item through intent → spec → plan → build → verify → review → deploy → maintain, writing one committed artifact per stage and stopping at each human gate. Use for /factory, "new feature/idea", "start work on", "write the spec/plan for", "what's the status of work items", or when a production signal (cost, SLO, incident) should become new work.
---

# Factory

Every stage commits an artifact the next stage reads. A human accepts each of
intent, spec and plan before the next stage starts. Nothing is implemented without
an accepted `plan.md`.

## Work items

One folder per item: `docs/work/NNNN-slug/` holding `intent.md`, `spec.md`,
`plan.md`. Number = highest existing + 1, zero-padded to 4. Templates are in
`templates/` next to this file. Each artifact's frontmatter `status` is one of
`draft`, `accepted`, `rejected`; `plan.md` also takes `built` and `shipped`.
`docs/work/README.md` is the index: one row per item, updated in the same commit
as any status change.

A stage changes `status` to `accepted` only when the user says so in this
conversation. Record who accepted and the date in the frontmatter, then commit
with `docs(work-NNNN): accept <artifact>`.

## Commands

Read the argument and run the matching stage. With no argument, run `status`.

| Command | Stage | Reads | Writes |
|---|---|---|---|
| `new <idea>` | Plan | the idea, `docs/design.md` | `intent.md` |
| `incident <signal>` | Maintain → Plan | the alert, metric or log | `intent.md` with `source: incident` |
| `spec <NNNN>` | Design | accepted `intent.md` | `spec.md`, ADRs |
| `plan <NNNN>` | Build planning | accepted `spec.md` | `plan.md` |
| `build <NNNN>` | Build, verify, review | accepted `plan.md` | code, tests, PR |
| `status` | — | `docs/work/*` | a table of items, stage, next action |

Refuse a stage whose input artifact is not `accepted`; name the missing gate.

## Stages and the pstack skills each uses

**Plan (`intent.md`).** Restate the idea with `pstack:in-your-own-words`, then
deepen it with `pstack:sharpen`. Fill the template from the conversation; ask the
user only for what the template needs and you cannot infer. Link it to the design
doc section or milestone it serves. Stop at the gate.

**Design (`spec.md`).** Trace the code the item touches with `pstack:how`, and
past decisions with `pstack:why`. Shape types, interfaces and modules with
`pstack:architect`. A UI or interaction fork with no precedent goes through the
poteto-mode Prototype playbook (`prototype/` folder, throwaway). A contested
design goes to `pstack:interrogate`. Each decision worth defending in an interview
becomes `docs/adr/NNNN-title.md` and is linked from the spec. Stop at the gate.

**Build planning (`plan.md`).** Fill `Files that change`, `Order of work` (small
units, each ending in a check, per `pstack:principle-sequence-verifiable-units`),
`Risks`, and `Proof`. Proof names the surface (unit tests, the project verify
skill, a kind cluster, a real cloud run) and the exact observation that passes.
Stop at the gate.

**Build (`build <NNNN>`).** Invoke `pstack:poteto-mode` with the Feature playbook,
or Bug fix for `source: bug`. The project playbooks in `.agents/playbooks/` add
the factory gates to those playbooks. Each file-writing delegate gets its own
worktree.

**Verify.** Prove each item in Proof on its named surface
(`pstack:principle-prove-it-works`). Use the project verify skill when one exists;
create it with `/create-verification-skill` once there is a running app. Any
benchmark number (cold start, TTFT, cost) goes through
`pstack:benchmark-checklist` before it is reported or put in the README.

**Review.** `/deslop`, then `pstack:no-comments`, then `pstack:thermos` with
`REVIEW.md` as the checklist. Prepare the PR with
`pstack:make-pr-easy-to-review` and the Opening a PR playbook. Set `plan.md`
`status: built`.

**Deploy.** Anything that creates or changes cloud resources (`make up`,
`tofu apply`, `kubectl apply` against EKS/GKE) waits for the user's explicit go in
this conversation, every time. Record the run in the work item. Set
`status: shipped`.

**Maintain.** At the end of a session, run `pstack:reflect`. When Claude makes the
same mistake twice, run `pstack:correct` so the fix lands in `CLAUDE.md` under
"Things Claude gets wrong" or as a hook. Keep the verify skill current with
`pstack:maintain-verification-skill`. A cost, SLO or incident signal becomes
`incident <signal>`, which starts the loop again.

## Status

For `status`, read every `docs/work/*/` folder and print: id, title, stage
(the latest artifact and its status), next action, and days since the intent was
created. Then list any item whose `plan.md` Files that change no longer matches its
merged diff.
