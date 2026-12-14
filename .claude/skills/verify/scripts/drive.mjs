#!/usr/bin/env node
// Drives the console in Chromium through the M1 journeys and saves screenshots plus evidence.json.
// Usage: node scripts/drive.mjs [overview|deployments|playground ...]   (default: all)
// Needs scripts/up.sh healthy to be running. Exit code 1 when any journey fails.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const { chromium, expect } = createRequire(path.join(root, "web/package.json"))("@playwright/test");

const BASE = `http://localhost:${process.env.VERIFY_WEB_PORT ?? 5410}`;
const scenario = readFileSync(path.join(root, ".verify-run/scenario"), "utf8").trim();
assert.equal(scenario, "healthy", `The journeys assert the healthy seed; the running scenario is ${scenario}.`);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const out = path.join(root, ".verify-evidence", stamp);
mkdirSync(out, { recursive: true });
const evidence = { startedAt: new Date().toISOString(), scenario, journeys: {} };

const journeys = {
  async overview(page) {
    await page.goto(`${BASE}/?project=support-assistant`);
    const spend = page.getByRole("region", { name: "Spend" });
    await expect(spend.getByText("$4.12", { exact: true })).toBeVisible();
    await expect(spend).toContainText("$61.40 today");
    await expect(spend).toContainText("$412 of $1,000 this month, on track to finish at $880");
    for (const line of ["Training $1.90/h", "Inference $1.28/h", "Workspaces $0.62/h", "Idle GPUs $0.32/h"]) {
      await expect(spend.getByRole("listitem").filter({ hasText: line })).toBeVisible();
    }
    const map = page.getByRole("img", { name: /Hub gke-hub-us-central1, with 2 spokes/ });
    await expect(map.getByText("8 of 12 GPUs busy · $2.67/h")).toBeVisible();
    await expect(map.getByText("3 of 8 GPUs busy · $1.45/h")).toBeVisible();
    const running = page.getByRole("table", { name: "Running now" });
    await expect(running.getByRole("row").filter({ hasNot: page.getByRole("columnheader") })).toHaveCount(4);
    await expect(running.getByRole("row").nth(1)).toContainText("qwen-support-lora");
    await page.screenshot({ path: path.join(out, "overview.png"), fullPage: true });
    return { spend: "$4.12/h", today: "$61.40", month: "$412 of $1,000", clusters: 3, runningRows: 4 };
  },

  async deployments(page) {
    await page.goto(`${BASE}/deployments?project=support-assistant`);
    const table = page.getByRole("region", { name: "Deployments list" }).getByRole("table");
    await expect(page.getByRole("status")).toHaveText("2 deployments");
    const bot = table.getByRole("row", { name: /support-bot/ });
    await expect(bot).toContainText("1 of 1–4");
    await expect(bot).toContainText("Ready");
    await expect(bot).toContainText("$0.80/h");
    await expect(table.getByRole("row", { name: /nightly-summarizer/ })).toContainText("Scaled to zero");
    await table.getByRole("button", { name: "Name" }).click();
    await expect(page).toHaveURL(/sort=/);
    await page.screenshot({ path: path.join(out, "deployments.png"), fullPage: true });
    return { rows: 2, sortInUrl: new URL(page.url()).search };
  },

  async playground(page) {
    await page.goto(`${BASE}/deployments/support-bot?project=support-assistant&tab=playground`);
    const response = page.waitForResponse((r) => r.url().includes("/chat") && r.request().method() === "POST");
    await page.getByLabel("Prompt").fill("Say hello to the console.");
    await page.getByRole("button", { name: "Send" }).click();
    const reply = page.getByTestId("reply");
    // Sample the reply while it streams: it must grow over several samples, not appear at once.
    const lengths = [];
    for (let i = 0; i < 40; i++) {
      lengths.push((await reply.textContent())?.length ?? 0);
      if (await page.getByText("Reply finished").count()) break;
      await page.waitForTimeout(100);
    }
    const growth = lengths.filter((n, i) => i > 0 && n > lengths[i - 1]).length;
    assert.ok(growth >= 3, `reply grew on only ${growth} samples: ${lengths}`);
    await expect(page.getByRole("status").filter({ hasText: "Reply finished" })).toBeVisible();
    await expect(page.getByText("Time to first token")).toBeVisible();
    await expect(page.getByText(/tokens\/s$/)).toBeVisible();
    const res = await response;
    assert.equal(res.status(), 200);
    assert.match(res.headers()["content-type"], /text\/event-stream/);
    await page.screenshot({ path: path.join(out, "playground.png"), fullPage: true });
    return { status: res.status(), contentType: res.headers()["content-type"], growthSamples: growth, finalChars: lengths.at(-1) };
  },
};

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : Object.keys(journeys);
const browser = await chromium.launch();
let failed = 0;
for (const name of names) {
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  try {
    if (!journeys[name]) throw new Error(`No journey ${name}. Known: ${Object.keys(journeys)}`);
    const observed = await journeys[name](page);
    assert.deepEqual(errors, [], "The page logged errors");
    evidence.journeys[name] = { pass: true, observed };
    console.log(`PASS ${name} ${JSON.stringify(observed)}`);
  } catch (error) {
    failed++;
    evidence.journeys[name] = { pass: false, error: String(error.message ?? error).split("\n")[0] };
    console.log(`FAIL ${name}: ${evidence.journeys[name].error}`);
    await page.screenshot({ path: path.join(out, `${name}-failed.png`) }).catch(() => {});
  }
  await page.close();
}
await browser.close();
writeFileSync(path.join(out, "evidence.json"), JSON.stringify(evidence, null, 2));
console.log(`Evidence: ${out}`);
process.exit(failed ? 1 : 0);
