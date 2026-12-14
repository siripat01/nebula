import type { Deployment } from "../gen";
import type { ClusterRecord, Ledger, OwnedWorkload, ProjectState, Store } from "../store";
import type { Scenario } from "./types";

const HOST = "https://api.nebula.example.com";

function clusters(now: number): ClusterRecord[] {
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
  return [
    {
      name: "gke-hub-us-central1",
      cloud: "gcp",
      region: "us-central1",
      role: "hub",
      gpus: { total: 0, type: "L4" },
      queue: { waiting: 0 },
      connected: true,
      lastSeen: ago(0),
    },
    {
      name: "gke-spoke-us-central1",
      cloud: "gcp",
      region: "us-central1",
      role: "spoke",
      gpus: { total: 12, type: "L4" },
      queue: { waiting: 1, reason: "waiting for a spot L4" },
      connected: true,
      lastSeen: ago(0),
    },
    {
      name: "eks-spoke-us-east-1",
      cloud: "aws",
      region: "us-east-1",
      role: "spoke",
      gpus: { total: 8, type: "L4" },
      queue: { waiting: 0 },
      connected: true,
      lastSeen: ago(2),
    },
  ];
}

/** Prices are set so the cluster and spend figures the console is specified against come out. */
const workloads = (): OwnedWorkload[] => [
  {
    kind: "TrainingRun",
    name: "qwen-support-lora",
    cluster: "gke-spoke-us-central1",
    gpus: { count: 2, type: "L4", capacity: "spot" },
    status: { phase: "Running", message: "Step 1,840 of 3,000" },
    usdPerHour: 1.25,
  },
  {
    kind: "TrainingRun",
    name: "eval-sweep-3",
    cluster: "eks-spoke-us-east-1",
    gpus: { count: 2, type: "L4", capacity: "spot" },
    status: { phase: "Running", message: "Running" },
    usdPerHour: 0.65,
  },
  {
    kind: "Workspace",
    name: "nok-notebook",
    cluster: "gke-spoke-us-central1",
    gpus: { count: 1, type: "L4", capacity: "on-demand" },
    status: { phase: "Idle", message: "Idle 38 min, stops in 22" },
    usdPerHour: 0.62,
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

export const NO_HISTORY: Ledger = { todayUsd: 0, monthToDateUsd: 0, monthForecastUsd: 0 };

export function seedHealthy(now = Date.now()): Store {
  const supportAssistant: ProjectState = {
    project: { name: "support-assistant", monthlyBudgetUsd: 1000 },
    workloads: workloads(),
    deployments: deployments(),
    held: [
      { cluster: "gke-spoke-us-central1", category: "inference", gpus: 3, usdPerHour: 0.48 },
      { cluster: "gke-spoke-us-central1", category: "idle", gpus: 2, usdPerHour: 0.32 },
    ],
    ledger: { todayUsd: 61.4, monthToDateUsd: 412, monthForecastUsd: 880 },
  };
  const researchSandbox: ProjectState = {
    project: { name: "research-sandbox", monthlyBudgetUsd: 300 },
    workloads: [],
    deployments: [],
    held: [],
    ledger: NO_HISTORY,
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
