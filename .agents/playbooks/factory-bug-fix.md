---
extends: bug-fix
when: Fixing any Nebula bug.
---

- **Before** "Reproduce it yourself on the matching surface" Create a work item with only `intent.md`, `source: bug`, describing the symptom. It needs no human gate. When step 3 requires `architect`, write `spec.md` and `plan.md` and get them accepted before implementing.
- **After** "Stage the commits so the failing repro lands before the fix in git history." If the bug came from a mistake Claude has made before, run `pstack:correct` so the lesson lands in `CLAUDE.md` or a hook.
