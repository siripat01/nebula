// Lighthouse (desktop preset) against `vite preview` of the production build, with the healthy mock.
// Usage: pnpm perf            (builds, then 5 runs)   RUNS=5 pnpm perf   (more runs)
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { chromium } from "@playwright/test";

const MOCK_PORT = 4310;
const WEB_PORT = 4311;
const RUNS = Number(process.env.RUNS ?? 5);
const URL_UNDER_TEST = `http://localhost:${WEB_PORT}/?project=support-assistant`;
const chrome = chromium.executablePath();

const children = [];
const start = (command, args, env) => {
  const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: "ignore" });
  children.push(child);
  return child;
};
const stopAll = () => {
  for (const child of children) child.kill("SIGTERM");
};
process.on("exit", stopAll);

async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${url} did not come up`);
}

start("pnpm", ["exec", "tsx", "../api/mock/src/index.ts"], {
  PORT: String(MOCK_PORT),
  NEBULA_MOCK_SCENARIO: "healthy",
});
start("pnpm", ["exec", "vite", "preview", "--port", String(WEB_PORT), "--strictPort"], {
  NEBULA_API_URL: `http://localhost:${MOCK_PORT}`,
});
await waitFor(`http://localhost:${MOCK_PORT}/api/v1/projects`);
await waitFor(URL_UNDER_TEST);

const dir = mkdtempSync(path.join(tmpdir(), "nebula-lh-"));
const rows = [];
for (let run = 1; run <= RUNS; run++) {
  const out = path.join(dir, `run-${run}.json`);
  execFileSync(
    "pnpm",
    [
      "exec",
      "lighthouse",
      URL_UNDER_TEST,
      "--preset=desktop",
      "--only-categories=performance",
      "--output=json",
      `--output-path=${out}`,
      "--chrome-flags=--headless=new --no-sandbox",
      "--quiet",
    ],
    { env: { ...process.env, CHROME_PATH: chrome }, stdio: "inherit" },
  );
  const lhr = JSON.parse(readFileSync(out, "utf8"));
  const value = (id) => lhr.audits[id].numericValue;
  const requests = lhr.audits["network-requests"].details.items;
  const api = requests.filter((r) => new URL(r.url).pathname.startsWith("/api/v1/"));
  const row = {
    run,
    tti: value("interactive"),
    lcp: value("largest-contentful-paint"),
    tbt: value("total-blocking-time"),
    fcp: value("first-contentful-paint"),
    apiOk: api.filter((r) => r.statusCode === 200).length,
    apiBad: api.filter((r) => r.statusCode !== 200).length,
    runtimeError: lhr.runtimeError?.code ?? null,
    builtBundle: requests.some((r) => /\/assets\/index-[\w-]+\.js$/.test(r.url)),
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}

const stat = (key) => {
  const sorted = rows.map((r) => r[key]).sort((a, b) => a - b);
  return { median: sorted[Math.floor(sorted.length / 2)], min: sorted[0], max: sorted.at(-1) };
};
for (const [label, key] of [
  ["TTI", "tti"],
  ["LCP", "lcp"],
  ["TBT", "tbt"],
  ["FCP", "fcp"],
]) {
  const { median, min, max } = stat(key);
  console.log(
    `${label}: median ${median.toFixed(0)} ms, range ${min.toFixed(0)} to ${max.toFixed(0)} ms`,
  );
}
const bad = rows.filter((r) => r.apiBad > 0 || r.apiOk === 0 || r.runtimeError || !r.builtBundle);
if (bad.length) {
  console.error("Some runs did not measure the working built app:", bad);
  process.exitCode = 1;
}
stopAll();
