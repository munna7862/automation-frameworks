# SLOs and Capacity Model (Sprint 11.3, US-AF-1135)

**Navigation**: [Drift noise study](drift_noise_study.md) | [Observability stack](../../infra/observability/README.md) | [Reporting architecture](../architecture/reporting_architecture.md)

This page states what "fast enough" means for the BuggyBooks API and UI, where each target is enforced, how much headroom the ephemeral Docker app has, and how to triage a performance failure. All numbers are for the DOCKER target on a standard GitHub `ubuntu-latest` runner (4 vCPU); Render staging is informational only.

---

## 1. Service level objectives

| Endpoint / surface | SLO (p95) | Error budget | Measured today (DOCKER) |
| :--- | :--- | :--- | :--- |
| `GET /api/books` (catalog) | 300 ms under mixed load, 800 ms in the 50-VU catalog gate | < 1% failed | p95 1.7 ms at 50 VUs (`baseline-catalog.json`, median of 5 runs) |
| `GET /api/books?search`, `GET /api/books/{id}` | same as catalog | < 1% | same order as catalog |
| `POST /api/cart`, `DELETE /api/cart/{id}`, `GET /api/cart` | 500 ms | < 2% | mixed workload green at 10 it/s (#148) |
| `POST /api/checkout/process` | 800 ms | < 2% | mixed workload green at 10 it/s |
| `GET /api/inventory/report` | 5000 ms (deliberately slow endpoint) | < 2% | Taurus inventory plan green (#166) |
| Endurance (20 VUs, 60 min) | p95 < 300 ms, heap growth < 30% first vs last 10 min | < 1% | passed Dec 16: 160,138 iterations, steady heap growth −15% to +6% |
| UI Core Web Vitals | LCP < 2500 ms, CLS < 0.1, INP < 200 ms (Google "good") | — | Playwright budgets (Sprint 10.2) and k6 browser under 30 API VUs (#165) |

The API SLOs are tighter than the app needs on purpose: Docker latencies are 1 to 4 ms, so a limit of a few hundred milliseconds only trips on a real regression or a chaos switch left on.

---

## 2. Where each SLO is enforced

| Tool | Where | What it gates |
| :--- | :--- | :--- |
| **k6 thresholds** | `k6-performance/scenarios/*.js` via `endpointThresholds()` in `config/options.js` (`http_req_duration{name:...}`) | Per-endpoint p95, `checks > 99%`, `http_req_failed`, and `dropped_iterations` for open-model runs. A crossed threshold makes k6 exit 99. |
| **k6 drift gate** | `scripts/report-perf-summary.js` against `baselines/*.json` | A PR regresses if p95 grows by more than 20% **and** at least 5 ms (`PERF_MIN_ABS_DELTA_MS`); see the noise study. Creeping regressions are flagged on a 5-run rolling average. |
| **Taurus pass/fail** | `jmeter/taurus/*.yml` | JMeter p95 per sampler label (catalog 3000 ms, inventory 5000 ms per AGENTS.md §4) and a 2% error budget; a breach fails the CI job. |
| **Web Vitals budgets** | `playwright-e2e/src/config/perf-budgets.json`; `browser_web_vital_lcp` / `_cls` thresholds in `hybrid-browser-load.js` | Playwright UI budgets on every run; k6 browser vitals under API load nightly. |
| **Soak verdict** | `soak-load.js` + `utils/soak-stats.js` | Steady-phase heap growth < 30% (weekly). |

Rule of thumb when adding an endpoint: give it a k6 `name` tag and an `endpointThresholds` entry, mirror it in the Taurus file of any JMeter plan that calls it, and add its row here.

---

## 3. Capacity and headroom

What the runs so far show:

- **50 VUs closed model** (catalog gate): p95 under 2 ms, no errors.
- **10 iterations/s open model** (70% browse, 20% cart, 10% checkout): no dropped iterations, thresholds green.
- **20 VUs for 60 minutes**: thresholds green, no memory growth.
- **30 API VUs + 2 Chrome shoppers** (hybrid): API thresholds and Web Vitals checked nightly.

The breakpoint ramp (`scenarios/breakpoint-test.js`) steps from 10% to 100% of `MAX_VUS` and aborts itself when p95 passes 1 s or errors pass 5%. Run it from the **Observability Snapshot** workflow (`breakpoint=true`, default 200 VUs); its step summary gives the peak VUs reached, requests/s, p95 and error rate, and Prometheus holds the full curve under `testid=<run>-breakpoint`. Record each result here:

| Date | Peak VUs | Requests/s | p95 | Errors | Aborted? | Run |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-22 | 200 (limit not reached) | about 1,250 (137,844 requests in 110 s) | 2.99 ms | 0.00% | No | Actions run 50976721678 |

Headroom is the breakpoint throughput divided by the highest load we gate on (the 50-VU catalog run). Keep it above 2×; below that, a noisy runner can push the gate into the knee of the curve.

Dec 22 reading: the ramp reached its 200-VU ceiling without tripping either abort (event-loop lag p95 21 ms, process CPU about 39% on the runner), so the app's knee is above 200 VUs, more than 4× the 50-VU gate load. To find the actual knee, run it again with a higher `breakpoint_max_vus`.

---

## 4. Performance bug triage

When a perf gate fails, decide where the time went before touching thresholds:

1. **Is it the runner?** Re-run the job once. If the drift is within the noise study's band (+2.5 ms on Docker), it's noise; the 5 ms floor should already absorb it. Never raise a threshold after one red run.
2. **Is it the client?** Look at `dropped_iterations` (k6 ran out of VUs), `http_req_connecting` and `http_req_blocked` (connection churn), and k6's own CPU. A client bottleneck shows up as flat server memory and rising client-side waiting time.
3. **Is it the server?** Open **k6 Load Overview** → correlation row: if catalog p95 rises with backend heap, or the **BuggyBooks Server** dashboard shows heap or RSS climbing, it's the app. Check that no chaos switch is on (`GET /api/test/config`) before filing a bug.
4. **Is it the network?** Only relevant on Render: compare `http_req_waiting` (server time) with `http_req_duration`. Cold starts show as one slow first request after idle.
5. **File it** with the run link, the `testid`, the dashboard screenshot or TSDB snapshot from the nightly artifact, and the endpoint's row from section 1.

---

## 5. Limits of the current data

`GET /api/metrics` exposes only uptime and Node.js memory, so there is no server-side latency per route, CPU or event-loop lag in Prometheus. Server timing comes from the client side (k6), paired with server memory. Adding `prom-client` to BuggyBooks would close that gap; see the observability README.
