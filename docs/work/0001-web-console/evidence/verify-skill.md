# Verify skill run

Skill: `.claude/skills/verify/` (generated with `pstack:create-verification-skill`). Run on 2026-12-14 at the
head of work/0001-p4, healthy scenario, Chromium from Playwright 1.66.0.

Commands, in order: `scripts/up.sh healthy`, `scripts/doctor.sh`, `node scripts/drive.mjs`, `scripts/down.sh`.

Result: all checks passed.

```
Ready: console http://localhost:5410  mock http://localhost:4410  scenario healthy
ok    (7 doctor checks)
PASS overview {"spend":"$4.12/h","today":"$61.40","month":"$412 of $1,000","clusters":3,"runningRows":4}
PASS deployments {"rows":2,"sortInUrl":"?project=support-assistant&sort=name&dir=desc"}
PASS playground {"status":200,"contentType":"text/event-stream","growthSamples":15,"finalChars":318}
Stopped.
```

After `down.sh` the ports 4410 and 5410 were closed, `.verify-run/` was gone and
`.verify-evidence/<timestamp>/` still held `evidence.json` and three screenshots. An unknown journey name
exits 1 with a `FAIL` line, which shows the script reports failures.

Run in this checkout, which already had `node_modules`. The fresh-clone check covers a cold install.
Not exercised: the `empty`, `degraded`, `slow` and `errors` scenarios (the drive script refuses them by
design) and the two unscripted features, detail and new deployment.
