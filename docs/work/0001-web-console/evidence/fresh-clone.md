# Fresh-clone check

Verdict: following the README on a fresh clone reaches a working console with data.

Setup: `git clone` of the work/0001-p4 worktree at commit 1c51226 into an empty temp directory, Node 22.23.5,
Corepack pnpm 12.29.0, no `node_modules`, no cloud credentials set.

1. `corepack pnpm i`: exit 0, 581 packages. (Before this branch it exited 1 because pnpm 12 blocks esbuild's
   install script. `allowBuilds: { esbuild: false }` in `pnpm-workspace.yaml` fixes that.)
2. `corepack pnpm dev`: the mock API started on 4010. Port 5173 was already used by another app on this
   machine, so Vite served the console on 5174 and printed that URL. On a free 5173 the README's URL is right.
3. Playwright opened the printed URL with no query string. The app redirected to `?project=support-assistant`.
   The page title was "Overview · Nebula", the Spend region read "$4.12 per hour right now ... $61.40 today",
   and the Running now table had its header and 4 rows.
4. Both servers were stopped and ports 4010 and 5174 were closed.

The README step "Open <http://localhost:5173>" does not mention the busy-port case. Vite's output names the
port it used.
