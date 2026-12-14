import type { Cluster, Deployment, SpendSummary, Workload } from "../gen";
import type { ProjectState, Store } from "../store";
import type { Scenario } from "./types";

const HOST = "https://api.nebula.example.com";

function clusters(now: number): Cluster[] {
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
  return [
    {
      name: "gke-hub-us-central1",
      cloud: "gcp",
      region: "us-central1",
      role: "hub",
      gpus: { total: 0, busy: 0, type: "L4" },
      usdPerHour: 0,
      queue: { waiting: 0 },
      connected: true,
      lastSeen: ago(0),
    },
    {
      name: "gke-spoke-us-central1",
      cloud: "gcp",
      region: "us-central1",
      role: "spoke",
      gpus: { total: 12, busy: 8, type: "L4" },
      usdPerHour: 2.67,
      queue: { waiting: 1, reason: "waiting for a spot L4" },
      connected: true,
      lastSeen: ago(0),
    },
    {
      name: "eks-spoke-us-east-1",
      cloud: "aws",
      region: "us-east-1",
      role: "spoke",
      gpus: { total: 8, busy: 3, type: "L4" },
      usdPerHour: 1.45,
      queue: { waiting: 0 },
      connected: true,
      lastSeen: ago(2),
    },
  ];
}

const workloads = (): Workload[] => [
  {
    kind: "TrainingRun",
    name: "qwen-support-lora",
    cluster: "gke-spoke-us-central1",
    gpus: { count: 2, type: "L4", capacity: "spot" },
    status: { phase: "Running", message: "Step 1,840 of 3,000" },
    usdPerHour: 1.06,
  },
  {
    kind: "TrainingRun",
    name: "eval-sweep-3",
    cluster: "eks-spoke-us-east-1",
    gpus: { count: 2, type: "L4", capacity: "spot" },
    status: { phase: "Running", message: "Running" },
    usdPerHour: 0.84,
  },
  {
    kind: "ModelDeployment",
    name: "support-bot",
    cluster: "eks-spoke-us-east-1",
    gpus: { count: 1, type: "L4", capacity: "on-demand" },
    status: { phase: "Running", message: "Serving 14 req/s" },
    usdPerHour: 0.8,
  },
  {
    kind: "Workspace",
    name: "nok-notebook",
    cluster: "gke-spoke-us-central1",
    gpus: { count: 1, type: "L4", capacity: "on-demand" },
    status: { phase: "Idle", message: "Idle 38 min, stops in 22" },
    usdPerHour: 0.71,
  },
  {
    kind: "ModelDeployment",
    name: "nightly-summarizer",
    cluster: "gke-spoke-us-central1",
    gpus: { count: 0, type: "L4", capacity: "spot" },
    status: { phase: "Idle", message: "Scaled to zero" },
    usdPerHour: 0,
  },
];

const deployments = (): Deployment[] => [
  {
    name: "support-bot",
    model: "models/qwen3-8b-support",
    runtime: "vllm",
    tier: "interactive",
    pool: "l4-ondemand",
    cluster: "eks-spoke-us-east-1",
    cloud: "aws",
    replicas: { min: 1, max: 4, ready: 1 },
    slo: { ttftP95Ms: 800 },
    status: { phase: "Ready", message: "1 of 1 replicas ready" },
    metrics: { requestsPerSecond: 14, ttftP95Ms: 312, tokensPerSecond: 41.8 },
    usdPerHour: 0.8,
    endpoint: `${HOST}/support-assistant/support-bot/v1`,
  },
  {
    name: "nightly-summarizer",
    model: "models/llama-3.1-8b-instruct",
    runtime: "vllm",
    tier: "batch",
    pool: "l4-spot",
    cluster: "gke-spoke-us-central1",
    cloud: "gcp",
    replicas: { min: 0, max: 2, ready: 0 },
    slo: { ttftP95Ms: 2000 },
    status: { phase: "Ready", message: "Scaled to zero" },
    metrics: { requestsPerSecond: 0, ttftP95Ms: 0, tokensPerSecond: 0 },
    usdPerHour: 0,
    endpoint: `${HOST}/support-assistant/nightly-summarizer/v1`,
  },
];

export const zeroSpend = (monthBudgetUsd: number): SpendSummary => ({
  usdPerHour: 0,
  byCategory: [
    { category: "training", usdPerHour: 0 },
    { category: "inference", usdPerHour: 0 },
    { category: "workspaces", usdPerHour: 0 },
    { category: "idle", usdPerHour: 0 },
  ],
  todayUsd: 0,
  monthToDateUsd: 0,
  monthBudgetUsd,
  monthForecastUsd: 0,
});

export function seedHealthy(now = Date.now()): Store {
  const supportAssistant: ProjectState = {
    project: { name: "support-assistant", monthlyBudgetUsd: 1000 },
    workloads: workloads(),
    deployments: deployments(),
    spend: {
      usdPerHour: 4.12,
      byCategory: [
        { category: "training", usdPerHour: 1.9 },
        { category: "inference", usdPerHour: 1.28 },
        { category: "workspaces", usdPerHour: 0.62 },
        { category: "idle", usdPerHour: 0.32 },
      ],
      todayUsd: 61.4,
      monthToDateUsd: 412,
      monthBudgetUsd: 1000,
      monthForecastUsd: 880,
    },
  };
  const researchSandbox: ProjectState = {
    project: { name: "research-sandbox", monthlyBudgetUsd: 300 },
    workloads: [],
    deployments: [],
    spend: zeroSpend(300),
  };
  return {
    clusters: clusters(now),
    projects: new Map([
      [supportAssistant.project.name, supportAssistant],
      [researchSandbox.project.name, researchSandbox],
    ]),
  };
}

export const healthy: Scenario = { name: "healthy", seed: seedHealthy, latencyMs: 0 };
