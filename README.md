<img src="assets/icon.svg" width="64" height="64" alt="">

# nebula

Created in [T3 Code](https://t3.codes).

## Run the console

The web console runs against a mock API that serves the contract in `api/openapi.yaml`. It needs no cloud account or credentials.

![The Overview page with the spend meter, the hub and spoke map, and the running workloads](docs/images/console-overview.png)

You need Node 22 and Corepack. Corepack ships with Node and installs the pnpm version the repo pins.

```
corepack pnpm i
corepack pnpm dev
```

Open <http://localhost:5173>. `pnpm dev` starts the mock API on port 4010 and the console on port 5173.

Pick the data the mock serves with `NEBULA_MOCK_SCENARIO`:

| Scenario | What you see |
|---|---|
| `healthy` | The default. Two clusters at work, four running workloads. |
| `empty` | Nothing is running. |
| `degraded` | A spoke is disconnected and a run has failed. |
| `slow` | Every response takes 1.5 s longer. |
| `errors` | Every call fails with a 503 problem response. |

For example, `NEBULA_MOCK_SCENARIO=degraded corepack pnpm dev`.

The pages, the data they show and the budgets they meet are in [the console spec](docs/work/0001-web-console/spec.md). The commands for tests, builds and budgets are in [CLAUDE.md](CLAUDE.md).
