# k6 Drift Gate Noise Study (DOCKER)

Sprint 11.1, US-AF-1111. Evidence for the PR drift gate thresholds.

## Method

- Workflow: `.github/workflows/k6-performance.yaml`, job "k6 Performance & Drift Gate", on PR #146.
- App: ephemeral BuggyBooks from `buggybooks-up` at `http://localhost:4000`, chaos reset before each scenario.
- Runner: `ubuntu-latest`, Linux X64, 4 CPUs.
- 5 runs of the same commit (`e076188`, no app or scenario change between runs): the first PR run plus 4 job re-runs on 2026-12-15 between 23:00 and 23:20 UTC. Job ids 152986101646, 152987426127, 152988846100, 152990291540, 152991620069.
- Each run prints its summary metrics in the "Print Calibration Data" step; the numbers below are copied from those logs.

## Results (p95, ms)

| Scenario | Metric | Runs 1 to 5 | Median | Worst vs median (%) | Worst vs median (ms) |
| :--- | :--- | :--- | ---: | ---: | ---: |
| smoke (5 VUs, 10s) | `http_req_duration` p95 | 3.20 / 2.66 / 3.06 / 1.87 / 2.69 | 2.69 | +19% | +0.51 |
| smoke (5 VUs, 10s) | `catalog_duration` p95 | 3.61 / 3.21 / 3.47 / 2.30 / 5.98 | 3.47 | +73% | +2.52 |
| smoke (5 VUs, 10s) | `search_duration` p95 | 3.21 / 2.62 / 2.95 / 1.87 / 2.50 | 2.62 | +22% | +0.59 |
| smoke (5 VUs, 10s) | `detail_duration` p95 | 2.81 / 2.40 / 2.45 / 1.39 / 2.03 | 2.40 | +17% | +0.41 |
| catalog (up to 50 VUs, 30s) | `http_req_duration` p95 | 1.82 / 1.73 / 2.05 / 1.24 / 1.08 | 1.73 | +19% | +0.33 |
| catalog (up to 50 VUs, 30s) | `catalog_duration` p95 | 1.85 / 1.78 / 2.08 / 1.27 / 1.07 | 1.78 | +17% | +0.30 |
| catalog (up to 50 VUs, 30s) | `search_duration` p95 | 1.78 / 1.67 / 2.01 / 1.22 / 1.10 | 1.67 | +21% | +0.34 |
| catalog (up to 50 VUs, 30s) | `detail_duration` p95 | 1.85 / 1.76 / 2.06 / 1.23 / 1.07 | 1.76 | +17% | +0.30 |

Throughput was steady: smoke about 36.8 req/s and catalog about 252 req/s in every run. No request failed.

## Findings

- On the Docker app every endpoint answers in 1 to 4 ms at p95. At that size, ordinary jitter on a shared runner moves p95 by up to **+2.52 ms (+73%)** with no code change.
- With the old percent-only gate (regression above +20%), 3 of the 5 unchanged runs would have failed against the median baseline (runs 1, 3 and 5: +23%, +22% and +72%, all under 2.6 ms).
- The largest absolute swing in any compared metric was 2.52 ms.

## Decision

- Keep the +20% relative gate, and also require the slowdown to be at least **5 ms** (`PERF_MIN_ABS_DELTA_MS=5`, about twice the worst observed swing). A real regression on these endpoints (for example a missing index or an N+1 query) adds far more than 5 ms.
- Deltas above +10% but under the 5 ms floor are shown as `NOISE` in the report, so they stay visible.
- Baselines `baseline-smoke.json` and `baseline-catalog.json` now hold the median of these 5 runs, with the runner metadata.

## Re-running the study

1. Push a commit that touches `k6-performance/**` (or re-run the job on an open PR) 5 times on unchanged code.
2. Copy the `CALIBRATION` lines from each run's "Print Calibration Data" step.
3. Take the median per metric for the baselines, and the worst swing per metric for the floor.
