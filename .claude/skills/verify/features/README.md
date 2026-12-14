# Console feature map

What a user can do in the console at M1, and how `scripts/drive.mjs` proves it. Each file: what it is, how to
reach it, how to drive it, what end state proves it. Spec: `docs/work/0001-web-console/spec.md`.

| Feature | Route | Scripted |
|---|---|---|
| [Overview](overview.md) | `/` | yes |
| [Deployments list](deployments-list.md) | `/deployments` | yes |
| [Deployment detail](deployment-detail.md) | `/deployments/:name` | no |
| [Playground](playground.md) | `/deployments/:name?tab=playground` | yes |
| [New deployment](new-deployment.md) | `/deployments/new` | no |

Every route takes `?project=support-assistant`; without it the app redirects to the first project.
Not mapped yet: Training and Workspaces appear only as sidebar counts.
