import type { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import type {
  Cluster,
  Deployment,
  DeploymentList,
  MetricSeries,
  Placement,
  Problem,
  SpendSummary,
} from "../src/gen";
import { scenarios } from "../src/scenarios";
import { API, appFor, get, newDeployment, PROJECT, post } from "./helpers";

const items = async <T>(res: Response): Promise<T[]> =>
  ((await res.json()) as { items: T[] }).items;
const deploymentNames = async (app: Hono) =>
  (await items<Deployment>(await get(app, `${PROJECT}/deployments`))).map((d) => d.name);
const clusters = async (app: Hono) => items<Cluster>(await get(app, `${API}/clusters`));

describe("pagination", () => {
  it("walks every cluster exactly once through the cursor", async () => {
    const app = appFor("healthy");
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const url: string = `${API}/clusters?limit=1${cursor ? `&cursor=${cursor}` : ""}`;
      const page = (await (await get(app, url)).json()) as {
        items: Cluster[];
        nextCursor: string | null;
      };
      expect(page.items).toHaveLength(1);
      seen.push(...page.items.map((c) => c.name));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual((await clusters(app)).map((c) => c.name));
    expect(new Set(seen).size).toBe(3);
  });

  it("rejects a cursor it did not issue and an out-of-range limit", async () => {
    const app = appFor("healthy");
    for (const query of ["cursor=not-a-cursor", "limit=0", "limit=501", "limit=abc"]) {
      const res = await get(app, `${API}/clusters?${query}`);
      expect(res.status).toBe(400);
      expect(res.headers.get("content-type")).toContain("application/problem+json");
    }
  });
});

describe("workloads", () => {
  it("filters by phase and sorts by cost, descending", async () => {
    const res = await get(appFor("healthy"), `${PROJECT}/workloads?phase=Running&sort=-usdPerHour`);
    const rows = await items<{ name: string; usdPerHour: number; status: { phase: string } }>(res);
    expect(rows.map((r) => r.name)).toEqual(["qwen-support-lora", "support-bot", "eval-sweep-3"]);
    expect(rows.every((r) => r.status.phase === "Running")).toBe(true);
  });

  it("sorts by name by default", async () => {
    const rows = await items<{ name: string }>(
      await get(appFor("healthy"), `${PROJECT}/workloads`),
    );
    expect(rows.map((r) => r.name)).toEqual([...rows.map((r) => r.name)].sort());
  });
});

describe("dry run", () => {
  it("returns the cheapest spoke with free GPUs and changes nothing", async () => {
    const app = appFor("healthy");
    const beforeNames = await deploymentNames(app);
    const beforeClusters = await clusters(app);

    const res = await post(app, `${PROJECT}/deployments?dryRun=true`, newDeployment("preview"));
    expect(res.status).toBe(200);
    const placement = (await res.json()) as Placement;
    expect(placement.chosen).toMatchObject({ cluster: "gke-spoke-us-central1", usdPerHour: 0.71 });
    expect(placement.candidates.map((c) => c.cluster).sort()).toEqual([
      "eks-spoke-us-east-1",
      "gke-spoke-us-central1",
    ]);

    expect(await deploymentNames(app)).toEqual(beforeNames);
    const afterClusters = await clusters(app);
    expect(afterClusters.map((c) => c.gpus)).toEqual(beforeClusters.map((c) => c.gpus));
  });

  it("rejects a spoke without enough free GPUs and says why", async () => {
    const app = appFor("healthy");
    const spec = newDeployment("big", { replicas: { min: 5, max: 5 } });
    const placement = (await (
      await post(app, `${PROJECT}/deployments?dryRun=true`, spec)
    ).json()) as Placement;
    expect(placement.chosen.cluster).toBe("eks-spoke-us-east-1");
    const gke = placement.candidates.find((c) => c.cluster === "gke-spoke-us-central1");
    expect(gke?.rejected).toMatch(/4 of 12 GPUs are free/);
  });

  it("skips a disconnected spoke", async () => {
    const app = appFor("degraded");
    const spec = newDeployment("elsewhere", { pool: "l4-spot" });
    const placement = (await (
      await post(app, `${PROJECT}/deployments?dryRun=true`, spec)
    ).json()) as Placement;
    expect(placement.chosen.cluster).toBe("gke-spoke-us-central1");
    const eks = placement.candidates.find((c) => c.cluster === "eks-spoke-us-east-1");
    expect(eks?.rejected).toMatch(/disconnected/);
  });

  it("answers 503 when no spoke has room", async () => {
    const spec = newDeployment("huge", { replicas: { min: 9, max: 9 } });
    const res = await post(appFor("healthy"), `${PROJECT}/deployments?dryRun=true`, spec);
    expect(res.status).toBe(503);
  });
});

describe("creating a deployment", () => {
  it("is Pending at once, listed, then Ready", async () => {
    const waiting: (() => void)[] = [];
    const app = appFor("healthy", () => new Promise<void>((resolve) => waiting.push(resolve)));

    const res = await post(app, `${PROJECT}/deployments`, newDeployment("faq-bot"));
    expect(res.status).toBe(201);
    const created = (await res.json()) as Deployment;
    expect(created).toMatchObject({
      name: "faq-bot",
      cluster: "gke-spoke-us-central1",
      cloud: "gcp",
    });
    expect(created.status.phase).toBe("Pending");

    expect(await deploymentNames(app)).toContain("faq-bot");
    const rows = await items<{ name: string; status: { phase: string } }>(
      await get(app, `${PROJECT}/workloads`),
    );
    expect(rows.find((r) => r.name === "faq-bot")?.status.phase).toBe("Pending");

    for (const release of waiting) release();
    await Promise.resolve();
    const ready = (await (await get(app, `${PROJECT}/deployments/faq-bot`)).json()) as Deployment;
    expect(ready.status.phase).toBe("Ready");
    expect(ready.replicas.ready).toBe(1);
  });

  it("uses up GPUs, so a later dry run sees less room", async () => {
    const app = appFor("healthy");
    await post(
      app,
      `${PROJECT}/deployments`,
      newDeployment("fill", { replicas: { min: 4, max: 4 } }),
    );
    const spec = newDeployment("next", { replicas: { min: 1, max: 1 } });
    const placement = (await (
      await post(app, `${PROJECT}/deployments?dryRun=true`, spec)
    ).json()) as Placement;
    expect(placement.chosen.cluster).toBe("eks-spoke-us-east-1");
  });

  it("answers 409 for a duplicate name, on create and on dry run", async () => {
    const app = appFor("healthy");
    for (const url of [`${PROJECT}/deployments`, `${PROJECT}/deployments?dryRun=true`]) {
      const res = await post(app, url, newDeployment("support-bot"));
      expect(res.status).toBe(409);
      expect(((await res.json()) as Problem).title).toBe("Already exists");
    }
  });

  it("answers 400 problem+json for an invalid body", async () => {
    const app = appFor("healthy");
    const cases: unknown[] = [
      { name: "Bad_Name" },
      newDeployment("ok", { replicas: { min: 3, max: 1 } }),
      newDeployment("ok", { pool: "h100-spot" }),
    ];
    for (const body of cases) {
      const res = await post(app, `${PROJECT}/deployments`, body);
      expect(res.status).toBe(400);
      expect(res.headers.get("content-type")).toContain("application/problem+json");
      expect(((await res.json()) as Problem).detail).not.toBe("");
    }
    const notJson = await app.request(`${PROJECT}/deployments`, { method: "POST", body: "{" });
    expect(notJson.status).toBe(400);
  });
});

describe("what creating a deployment changes", () => {
  const spend = async (app: Hono) =>
    (await (await get(app, `${PROJECT}/spend/summary`)).json()) as SpendSummary;
  const inference = (s: SpendSummary) =>
    s.byCategory.find((c) => c.category === "inference")?.usdPerHour;
  const workloadRows = async (app: Hono) =>
    items<{ name: string; kind: string; gpus: { count: number }; usdPerHour: number }>(
      await get(app, `${PROJECT}/workloads`),
    );

  it("seeds figures that add up: clusters, categories and the total agree", async () => {
    const app = appFor("healthy");
    const byName = Object.fromEntries((await clusters(app)).map((c) => [c.name, c]));
    expect(byName["gke-spoke-us-central1"]).toMatchObject({ gpus: { busy: 8 }, usdPerHour: 2.67 });
    expect(byName["eks-spoke-us-east-1"]).toMatchObject({ gpus: { busy: 3 }, usdPerHour: 1.45 });

    const summary = await spend(app);
    expect(summary.usdPerHour).toBe(4.12);
    expect(Object.fromEntries(summary.byCategory.map((c) => [c.category, c.usdPerHour]))).toEqual({
      training: 1.9,
      inference: 1.28,
      workspaces: 0.62,
      idle: 0.32,
    });
    const clusterTotal = (await clusters(app)).reduce((n, c) => n + c.usdPerHour, 0);
    expect(summary.usdPerHour).toBeCloseTo(clusterTotal, 4);
  });

  it("raises the cluster's busy GPUs and cost and the spend by the same amount", async () => {
    const app = appFor("healthy");
    const before = await spend(app);
    const gkeBefore = (await clusters(app)).find((c) => c.name === "gke-spoke-us-central1");

    await post(
      app,
      `${PROJECT}/deployments`,
      newDeployment("grow", { replicas: { min: 2, max: 2 } }),
    );

    const gke = (await clusters(app)).find((c) => c.name === "gke-spoke-us-central1");
    expect(gke?.gpus.busy).toBe((gkeBefore?.gpus.busy ?? 0) + 2);
    expect(gke?.usdPerHour).toBeCloseTo((gkeBefore?.usdPerHour ?? 0) + 1.42, 4);
    const after = await spend(app);
    expect(after.usdPerHour).toBeCloseTo(before.usdPerHour + 1.42, 4);
    expect(inference(after)).toBeCloseTo((inference(before) ?? 0) + 1.42, 4);
  });

  it("keeps a deployment's workload row in step with the deployment", async () => {
    const waiting: (() => void)[] = [];
    const app = appFor("healthy", () => new Promise<void>((resolve) => waiting.push(resolve)));
    await post(app, `${PROJECT}/deployments`, newDeployment("twin"));
    const row = async () => (await workloadRows(app)).find((r) => r.name === "twin");

    expect(await row()).toMatchObject({ kind: "ModelDeployment", gpus: { count: 1 } });
    for (const release of waiting) release();
    await Promise.resolve();

    const deployment = (await (await get(app, `${PROJECT}/deployments/twin`)).json()) as Deployment;
    expect(await row()).toMatchObject({
      gpus: { count: deployment.replicas.ready },
      usdPerHour: deployment.usdPerHour,
      status: { phase: "Running" },
    });
  });

  it("shows a failed deployment's workload as Failed with the same message", async () => {
    const app = appFor("degraded");
    const bot = (await (await get(app, `${PROJECT}/deployments/support-bot`)).json()) as Deployment;
    const rows = await items<{ name: string; status: { phase: string; message: string } }>(
      await get(app, `${PROJECT}/workloads?phase=Failed`),
    );
    expect(rows.find((r) => r.name === "support-bot")?.status).toEqual({
      phase: "Failed",
      message: bot.status.message,
    });
  });

  it("does not count a queued training run as holding GPUs", async () => {
    const app = appFor("degraded");
    const queued = await items<{ name: string }>(
      await get(app, `${PROJECT}/workloads?phase=Pending`),
    );
    expect(queued.map((w) => w.name)).toContain("qwen-support-lora-v2");
    const gke = (await clusters(app)).find((c) => c.name === "gke-spoke-us-central1");
    expect(gke?.gpus.busy).toBe(8);
  });
});

describe("not found", () => {
  it("names the missing deployment and the missing project", async () => {
    const app = appFor("healthy");
    const dep = await get(app, `${PROJECT}/deployments/nope`);
    expect(dep.status).toBe(404);
    expect(((await dep.json()) as Problem).detail).toContain("'nope'");
    const proj = await get(app, `${API}/projects/nope/workloads`);
    expect(proj.status).toBe(404);
    expect((await get(app, "/api/v1/unknown")).status).toBe(404);
  });
});

describe("metrics", () => {
  const fixed = createApp({
    scenario: scenarios.healthy,
    sleep: async () => {},
    now: () => 1_765_704_000_000,
  });
  const series = async (query: string) =>
    (await (
      await get(fixed, `${PROJECT}/deployments/support-bot/metrics?${query}`)
    ).json()) as MetricSeries;

  it("returns one point per minute for the window, oldest first", async () => {
    for (const [window, count] of [
      ["15m", 15],
      ["1h", 60],
      ["6h", 360],
      ["24h", 1440],
    ] as const) {
      const s = await series(`metric=requests_per_second&window=${window}`);
      expect(s.points).toHaveLength(count);
      const times = s.points.map(([t]) => t);
      expect(times.slice(1).every((t, i) => t - (times[i] ?? 0) === 60)).toBe(true);
    }
  });

  it("repeats itself for the same minute and defaults to one hour", async () => {
    const a = await series("metric=ttft_p95_ms");
    const b = await series("metric=ttft_p95_ms&window=1h");
    expect(a).toEqual(b);
    expect(a.points).toHaveLength(60);
  });

  it("is not flat", async () => {
    const values = (await series("metric=tokens_per_second")).points.map(([, v]) => v);
    expect(new Set(values).size).toBeGreaterThan(10);
  });

  it("rejects a missing or unknown metric and an unknown window", async () => {
    for (const query of ["", "metric=bogus", "metric=replicas&window=2h"]) {
      const res = await get(fixed, `${PROJECT}/deployments/support-bot/metrics?${query}`);
      expect(res.status).toBe(400);
    }
  });
});

describe("scenarios", () => {
  it("errors: every /api route answers 503 problem+json", async () => {
    const app = appFor("errors");
    for (const path of [
      `${API}/projects`,
      `${API}/clusters`,
      `${PROJECT}/deployments`,
      `${API}/nope`,
    ]) {
      const res = await get(app, path);
      expect(res.status).toBe(503);
      expect(res.headers.get("content-type")).toContain("application/problem+json");
      expect(((await res.json()) as Problem).status).toBe(503);
    }
    expect((await post(app, `${PROJECT}/deployments`, newDeployment("x"))).status).toBe(503);
  });

  it("empty: no workloads or deployments and zero spend", async () => {
    const app = appFor("empty");
    expect(await items(await get(app, `${PROJECT}/workloads`))).toEqual([]);
    expect(await items(await get(app, `${PROJECT}/deployments`))).toEqual([]);
    const spend = (await (await get(app, `${PROJECT}/spend/summary`)).json()) as {
      usdPerHour: number;
      todayUsd: number;
    };
    expect(spend).toMatchObject({ usdPerHour: 0, todayUsd: 0 });
    expect((await clusters(app)).length).toBe(3);
  });

  it("degraded: a stale spoke, a Failed deployment and a Pending workload with a reason", async () => {
    const app = appFor("degraded");
    const eks = (await clusters(app)).find((c) => c.name === "eks-spoke-us-east-1");
    expect(eks?.connected).toBe(false);
    expect(Date.now() - Date.parse(eks?.lastSeen ?? "")).toBeGreaterThan(60_000);

    const deployments = (await (await get(app, `${PROJECT}/deployments`)).json()) as DeploymentList;
    expect(deployments.items.some((d) => d.status.phase === "Failed")).toBe(true);

    const pending = await items<{ status: { phase: string; message: string } }>(
      await get(app, `${PROJECT}/workloads?phase=Pending`),
    );
    expect(pending[0]?.status.message).toMatch(/Waiting for/);
    expect((await clusters(app)).some((c) => c.queue.waiting > 0 && c.queue.reason)).toBe(true);
  });

  it("slow: adds 1500 ms before each /api response", async () => {
    const waits: number[] = [];
    const app = appFor("slow", async (ms) => void waits.push(ms));
    await get(app, `${API}/projects`);
    expect(waits).toEqual([1500]);
  });

  it("each app starts from a fresh store", async () => {
    await post(appFor("healthy"), `${PROJECT}/deployments`, newDeployment("only-here"));
    expect(await deploymentNames(appFor("healthy"))).not.toContain("only-here");
  });
});
