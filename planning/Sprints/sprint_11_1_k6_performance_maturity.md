# Sprint 11.1: k6 Performance Maturity

**Navigation**: [⬅️ Previous: Sprint 10.3](sprint_10_3_selenium_and_wdio_parity_expansion.md) | [🗺️ Planning Hub](../README.md) | [Phase 11](../Phases/phase_11_performance_engineering_and_observability.md) | [Next: Sprint 11.2 ➡️](sprint_11_2_jmeter_engineering_and_taurus_gating.md)

**Sprint Identifier**: `SPRINT-11.1-K6-PERFORMANCE-MATURITY`
**Phase Mapping**: [Phase 11](../Phases/phase_11_performance_engineering_and_observability.md)
**Estimated Velocity**: 5 Story Points
**Sprint Status**: Done (Dec 22)
**Branch**: `feat/sprint-11.1-k6-maturity`
**Depends On**: Sprint 7.1 (DOCKER), Sprint 7.2 (perf datasets)
**Sprint Goal**: Move k6 load to the disposable env with stable baselines, add open-model and real endurance scenarios, per-endpoint thresholds, and a Google Chrome browser + protocol hybrid scenario.

---

## 1. Context & Evidence

- `k6-performance/config/options.js` → `soak: 5s → 30s @15 VUs → 5s`; every topology uses `stages` (closed model).
- `.github/workflows/k6-performance.yaml` runs on PRs (path-filtered) against `https://buggy-books.onrender.com` and compares with `baselines/*.json` at ±20%.
- Scenarios: smoke, catalog, auth, checkout, inventory, journey, soak, breakpoint.

---

## 2. Persona Roles & Ownership Matrix

| Persona | Responsibilities |
| :--- | :--- |
| **Performance Engineer** | Scenarios, thresholds, baselines, hybrid browser test |
| **DevOps Engineer** | Workflow changes (DOCKER, weekly soak) |
| **SDET Architect** | Review of SLAs and the noise policy |

---

## 3. Sprint Backlog & User Stories

### US-AF-1111: DOCKER-based drift gate & recalibration (1.5 SP)
- [x] `k6-performance.yaml`: start `buggybooks-up`, set `BASE_URL=http://localhost:4000`, run the smoke + catalog drift gate. Render runs become a separate `workflow_dispatch`-only informational job (≤ 5 VUs).
- [x] Recalibrate `baselines/*.json` on DOCKER: `npm run perf:recalibrate` across **3 runs** on `ubuntu-latest`, storing the median and the runner metadata (`runner.os`, CPU count) in the baseline file.
- [x] Noise study: run the gate 5× on unchanged `main`; record the max observed drift in `docs/performance/drift_noise_study.md`. Adjust the threshold only with evidence. Done: smoke and catalog baselines are the median of 5 runs (not 3), and the gate adds a 5 ms floor; see the study.

### US-AF-1112: Open-model scenarios & per-endpoint thresholds (1.5 SP)
- [x] New topologies in `config/options.js` (`throughput`, `rampingRps`):
  ```js
  throughput: { scenarios: { browse: { executor: 'constant-arrival-rate', rate: 50, timeUnit: '1s',
                 duration: '2m', preAllocatedVUs: 50, maxVUs: 200, exec: 'browse' } } },
  rampingRps: { scenarios: { ramp: { executor: 'ramping-arrival-rate', startRate: 10, timeUnit: '1s',
                 stages: [{ target: 50, duration: '1m' }, { target: 100, duration: '2m' }, { target: 0, duration: '30s' }],
                 preAllocatedVUs: 50, maxVUs: 300 } } },
  ```
- [x] Tag requests (`tags: { name: 'GET /books' }`) and use per-endpoint thresholds:
  `'http_req_duration{name:GET /books}': ['p(95)<300']`, `'http_req_duration{name:POST /checkout/process}': ['p(95)<800']`, `checks: ['rate>0.99']`, `dropped_iterations: ['count<10']` (open model saturation signal).
- [x] `abortOnFail` + `delayAbortEval` on the stress and breakpoint thresholds. Breakpoint already had them; the stress scenarios abort on their error-rate or crash thresholds after 10s.
- [x] Mixed-workload scenario `scenarios/mixed-workload.js` (70% browse, 20% cart, 10% checkout) with multiple `exec` functions. It runs in the PR k6 job at 10 it/s for 20s.

### US-AF-1113: Real endurance soak (1 SP)
- [x] Rename the current 40s `soak` topology to `soakSmoke`; new `soak` = 10 min ramp → **60 min** steady @ 20 VUs (configurable `SOAK_DURATION`) → 5 min down.
- [x] Every 60s a `setInterval`-style scenario (`constant-vus: 1`, `exec: 'sampleMetrics'`) reads `GET /api/metrics` and emits custom `Trend` metrics (heap used, RSS, active handles — whatever the diagnostics payload exposes); the soak verdict includes "heap growth < X% from the first to the last 10 min".
- [x] `.github/workflows/k6-soak-weekly.yml` — `schedule: '0 4 * * 0'` (Sunday 04:00 UTC), DOCKER, `timeout-minutes: 100`.

### US-AF-1114: Browser + protocol hybrid with Google Chrome (0.5 SP)
- [x] `scenarios/hybrid-browser-load.js`: scenario A = protocol `ramping-vus` to 30 VUs on the API; scenario B = `k6/browser` with 2 VUs navigating catalog → detail → add to cart, measuring `browser_web_vital_lcp`/`cls` thresholds under load. Done in #165: LCP p75 < 2.5 s and CLS p75 < 0.1, plus a checks threshold per scenario; the browser VUs log in through the navbar and save a screenshot on failure.
- [x] `options.scenarios.ui.options.browser.type = 'chromium'` **plus** env `K6_BROWSER_EXECUTABLE_PATH=/usr/bin/google-chrome` (CI installs Chrome via the `setup-monorepo` action; the dev container has it).
- [x] Add a `perf:hybrid` npm script; Done in #165: `k6-nightly.yml` runs it at 02:30 UTC; a PR that touches the scenario or that workflow runs a short rehearsal (10 VUs, 40 s) so a broken scenario is caught before the night. run it in the nightly perf job (not the PR).

### US-AF-1115: Housekeeping (0.5 SP)
- [x] Enable the k6 web dashboard export (`K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=reports/k6-dashboard-<scenario>.html`) in `scripts/run-k6.js`; publish to the portal under `AutomationReports/k6/`. Done: the weekly soak publishes its dashboard to `AutomationReports/k6/soak/`; PR runs keep theirs in the k6 artifact.
- [x] Unit tests (`node --test`) for `utils/summary-handler.js` and `utils/html-reporter.js` key functions (alongside the existing `history-tracker.test.js`). The PR gate runs them.

---

## 4. Verification Commands

```bash
docker compose -f infra/docker-compose.test.yml up -d --wait
cd k6-performance
BASE_URL=http://localhost:4000 npm run perf:smoke
BASE_URL=http://localhost:4000 TOPOLOGY=throughput node scripts/run-k6.js scenarios/catalog-load.js
BASE_URL=http://localhost:4000 SOAK_DURATION=5m npm run perf:soak      # short local rehearsal
K6_BROWSER_EXECUTABLE_PATH="$(which google-chrome)" BASE_URL=http://localhost:4000 npm run perf:hybrid
npm test
npm run perf:drift-check
```

---

## 5. Code Review Checklist

- [x] No load scenario defaults to the Render URL (`grep -rn onrender k6-performance/scenarios` is empty; Render only via an explicit env var). Checked Dec 16: the grep is empty; `config/options.js` defaults to DOCKER and uses Render only with `TARGET_ENV=STAGING`/`INTEROP`.
- [x] Thresholds are tagged per endpoint; `checks` threshold present. Checked Dec 22: smoke, catalog, mixed, hybrid, journey and soak have per-endpoint p95 thresholds and a `checks` rate (journey and soak added in #172). Stress and breakpoint scenarios keep crash and error-rate tripwires instead, since they push the app past its limits on purpose.
- [x] Open-model scenarios set `preAllocatedVUs`/`maxVUs` sensibly and assert `dropped_iterations`. Checked Dec 16: `mixed-workload.js` and the `throughput`/`rampingRps` topologies all do (#148).
- [x] Soak metric sampling doesn't add meaningful load (1 VU, 60s cadence).
- [x] The browser scenario uses the Google Chrome executable path. `K6_BROWSER_EXECUTABLE_PATH=/usr/bin/google-chrome` in `k6-nightly.yml`.
- [x] Baselines record runner metadata; the recalibration method is documented. Both baselines carry `runner` and `calibration` blocks; the method is in `docs/performance/drift_noise_study.md` (how to recalibrate).

---

## 6. Definition of Done

- [x] PR drift gate on DOCKER, 5 consecutive green runs on unchanged `main`. Dec 22: 5 dispatches on unchanged `main` (Actions runs 50968923003, 50968931170, 50968939467, 50968947660, 50968955901), all green.
- [x] Weekly soak workflow merged and one 60-min run completed with a report. Workflow merged in #149; full run on `main` Dec 16 (Actions run 49683718198): 75 min, 160,138 iterations, all thresholds green, steady-phase heap growth about -15% to +6% (limit 30%), `report-soak.html` uploaded.
- [x] Hybrid scenario runs in nightly perf. Dispatch on `main` passed Dec 22 (Actions run 50974668878); the first scheduled run is Dec 23 at 02:30 UTC.
- [x] Catalog entries `TC-PERF-K6-*` updated in both catalogs. `TC-PERF-K6-004` (hybrid) added to both catalogs in #172.

---

## 7. Deliverables Summary

| Artifact | Description |
| :--- | :--- |
| `k6-performance/config/options.js` | Open-model topologies, real soak |
| `k6-performance/scenarios/{mixed-workload,hybrid-browser-load}.js` | New scenarios |
| `k6-performance/baselines/*.json` | DOCKER-recalibrated baselines |
| `.github/workflows/k6-performance.yaml`, `k6-soak-weekly.yml` | DOCKER gate, weekly soak |
| `docs/performance/drift_noise_study.md` | Evidence for thresholds |
