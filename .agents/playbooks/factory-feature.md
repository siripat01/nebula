---
extends: feature
when: Building any Nebula work item, including /factory build.
---

- **Before** "Trace the affected subsystem." Open the work item in `docs/work/NNNN-*/`. Its `spec.md` and `plan.md` must both say `status: accepted`. If either does not, stop and run `/factory` for the missing stage.
- **Before** "`architect` for the shape." Use `plan.md` Files that change and Order of work as the scope. `architect` refines the shape inside it; a change outside it goes back to the user as a plan revision.
- **After** "Verify on the matching surface." Every row of `plan.md` Proof passes on its named surface, or the reply lists it as failing. Compare the diff with Files that change; if they differ, update `plan.md` in the same commit and say why.
- **Before** "Run **Opening a PR**." Run `pstack:thermos` with `REVIEW.md` as the checklist and fix its accepted findings. Set `plan.md` `status: built` and update `docs/work/README.md`.
