# Lighthouse: Overview, production build

Verdict: Overview is interactive in about 215 ms on the Lighthouse desktop profile, against a target of under 1.5 s.

## Command

```
corepack pnpm --filter @nebula/web perf     # RUNS=5 by default
```

It runs `vite build`, then starts the mock (`NEBULA_MOCK_SCENARIO=healthy`) and `vite preview`, and runs
`lighthouse http://localhost:4311/?project=support-assistant --preset=desktop --only-categories=performance`
five times with Playwright's Chromium (`CHROME_PATH`) and Lighthouse 13.8.0. The script is
`web/scripts/lighthouse.mjs`.

## Result (5 runs, 2026-12-14)

| Metric | Median | Range |
|---|---|---|
| TTI (`interactive`) | 215 ms | 210 to 223 ms |
| LCP | 215 ms | 210 to 223 ms |
| TBT | 0 ms | 0 to 0 ms |
| FCP | 215 ms | 210 to 223 ms |

## Benchmark checklist

- **Limiter.** The page is a chain of four network steps: HTML, then the entry script, then the Overview
  route chunk, then the three API calls. Lighthouse's simulated desktop throttling (40 ms RTT, 10 Mbps,
  no CPU slowdown) charges each step its round trips. Main-thread work is under 5 ms of blocking, which
  is why TBT is 0 and TTI equals LCP. Larger bundles would show up first as transfer time on this chain.
- **Is it the built app?** Yes. The script serves `dist/` through `vite preview`, and each run checks that
  the hashed `assets/index-*.js` was requested.
- **Did the work happen?** Each run checks five `/api/v1/` requests, all 200, no Lighthouse runtime error;
  the script fails otherwise. A separate Playwright check (5 loads, no throttling) found the LCP element is
  the spend text "$61.40 today ..." and the Running now table visible at 195 to 255 ms. So LCP is the
  real data, not a skeleton.
- **Repeatable.** Five runs spread 13 ms. An earlier three-run try had one TTI of 691 ms while the
  machine's load average was about 3.5 on 4 cores; the five-run set ran at about 2.9. TTI is the one
  metric that can pick up such noise, so the script reports the median and the range.
- **Limits.** Simulated throttling on localhost is a lenient profile. 215 ms says the bundle (149 kB
  gzip) and the loader's parallel requests are not a problem. It does not predict a mobile device on a
  slow network, which the spec does not require.
- **Tuning.** One side only; nothing is compared.

## Bundle size

`corepack pnpm size`: Overview initial JS 148.76 kB gzip, limit 180 kB.
