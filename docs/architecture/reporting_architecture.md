# Multi-Framework Allure Result Aggregation & Reporting Architecture

## 1. Executive Overview & Strategic Motivation

The **BuggyBooks** automated testing ecosystem encompasses multiple industry-standard test automation frameworks across diverse execution domains:
- **`playwright-e2e/`**: Primary E2E and pure HTTP API automation framework (Playwright, TypeScript).
- **`selenium-e2e/`**: W3C-compliant browser automation (Selenium WebDriver, TypeScript, Mocha, Chai).
- **`wdio-e2e/`**: Modern web automation with Shadow DOM piercing (WebdriverIO, TypeScript, Mocha).
- **`mobile-automation/`**: Android (`UiAutomator2`) & iOS (`XCUITest`) mobile automation (Appium 3.x, WebdriverIO).
- **`jmeter/`**: Enterprise load and stress testing test plans (Apache JMeter 5.6+).
- **`k6-performance/`**: Developer performance benchmarking and PR drift regression gates.

Prior to Sprint 5.1, each framework generated its own reporting artifacts in inconsistent locations (`reports/allure-results`, `allure-results/`, `jmeter/Reports/`), and CI deployments clobbered each other or deposited unrendered reports in temporary artifact zip files.

**Sprint 5.1** formalizes a unified, namespaced Allure reporting architecture that:
1. **Standardizes Results Directories**: Enforces `<workspace>/allure-results/` across all web and mobile frameworks.
2. **Generates Standardized Metadata**: Populates `environment.properties` with uniform browser, driver, OS, and staging environment details.
3. **Preserves Historical Trends**: Seamlessly injects historical trend files (`history/`) from previous CI deployments to maintain unbroken pass-rate and duration charts.
4. **Partitions Namespaces on GitHub Pages**: Deploys all reports under dedicated paths (`AutomationReports/<Framework>/`) using `peaceiris/actions-gh-pages@v3` with `keep_files: true`, preventing cross-framework data loss.
5. **Prevents Deployment Race Conditions**: Serializes deploys per report namespace (`pages-deploy-allure-<namespace>` in `_reusable-e2e.yml`, `pages-deploy-allure` for Mobile and JMeter) and publishes through `scripts/publish-gh-pages.sh`, which rebuilds each commit on the newest `gh-pages` tip and retries until it lands.

---

## 2. Global Directory Hierarchy & Namespacing Architecture

### A. Local Framework Output Hierarchy
Every framework writes raw JSON/XML test result artifacts to its root `allure-results/` directory:

```text
c:\Workspace\AutomationFrameworks/
├── playwright-e2e/
│   ├── allure-results/              # Raw Playwright test results & environment.properties
│   └── allure-report/               # Generated standalone HTML report (ephemeral)
├── selenium-e2e/
│   ├── allure-results/              # Raw Mocha Allure results & environment.properties
│   └── allure-report/               # Generated standalone HTML report (ephemeral)
├── wdio-e2e/
│   ├── allure-results/              # Raw WDIO Allure results & environment.properties
│   └── allure-report/               # Generated standalone HTML report (ephemeral)
├── mobile-automation/
│   ├── allure-results/              # Raw Mobile Appium Allure results & environment.properties
│   └── allure-report/               # Generated standalone HTML report (ephemeral)
├── jmeter/
│   └── Reports/                     # Apache JMeter HTML dashboards
└── scripts/
    └── generate-allure-environment.js  # Centralized environment metadata generator
```

### B. Remote GitHub Pages Publishing Namespaces
All framework dashboards publish to isolated subdirectories on the `gh-pages` branch, hosted at the canonical GitHub Pages domain:

```text
https://<owner>.github.io/<repo>/
└── AutomationReports/
    ├── Playwright/                  # Playwright Chrome UI & API Allure Dashboard
    │   ├── index.html
    │   ├── data/
    │   ├── history/                 # Preserved historical run trends
    │   └── widgets/
    ├── JMeter/                      # Apache JMeter HTML Dashboard
    │   ├── index.html
    │   ├── content/
    │   └── statistics.json
    ├── Selenium/                    # Selenium WebDriver Allure Dashboard
    │   ├── index.html
    │   ├── history/
    │   └── ...
    ├── WDIO/                        # WebdriverIO Allure Dashboard
    │   ├── index.html
    │   ├── history/
    │   └── ...
    ├── Mobile/                      # Appium Mobile Allure Dashboard
    │   ├── index.html
    │   ├── history/
    │   └── ...
    ├── k6/                          # k6 Performance Benchmarking Reports
    │   └── soak/                    # Weekly soak web dashboard (Sprint 11.1)
    └── perf/                        # Perf trend page + perf-history.json (Sprint 11.3)
```

---

## 3. Environment Metadata Standardization (`environment.properties`)

Allure displays an **Environment** widget on the overview dashboard summarizing runtime conditions. To maintain absolute consistency across all test suites, metadata is captured in standard Java properties format (`key=value`):

### A. Core Property Schema

| Property Key | Description | Example Value |
| :--- | :--- | :--- |
| `Framework` | Automation engine and test runner | `Playwright`, `Selenium WebDriver (TypeScript + Mocha)` |
| `Framework.Version` | Primary framework version | `^1.58.0`, `^4.43.0`, `^9.0.0` |
| `Test.Environment` | Target deployment environment | `STAGING`, `INTEROP`, `LOCAL` |
| `Base.URL` | Frontend application under test | `https://buggy-books-fe.onrender.com/` |
| `API.Base.URL` | Backend REST API host | `https://buggy-books.onrender.com` |
| `Browser.Target` | Target browser engine / channel | `Google Chrome (channel: chrome)` |
| `Headless.Mode` | Headless execution flag | `true` |
| `Operating.System` | Runner OS platform and architecture | `linux (x64)`, `win32 (x64)`, `darwin (arm64)` |
| `Node.Version` | Runtime Node.js version | `v24.13.0`, `v20.17.0` |
| `CI.Runner` | CI workflow run ID and trigger ref | `GitHub Actions (Run #42, Ref: refs/heads/main)` |
| `Timestamp` | ISO 8601 generation timestamp | `2026-10-02T04:33:37.320Z` |

### B. Automated Generator Utility
The monorepo provides a dedicated Node.js generator script at [`scripts/generate-allure-environment.js`](../../scripts/generate-allure-environment.js) that can be invoked across all platforms:

```bash
# Generate metadata for all frameworks
npm run generate-allure:env

# Generate metadata for a specific framework
node scripts/generate-allure-environment.js --framework=playwright
node scripts/generate-allure-environment.js --framework=selenium
node scripts/generate-allure-environment.js --framework=wdio
node scripts/generate-allure-environment.js --framework=mobile
```

### C. Runtime In-Framework Hooks
In addition to the standalone CLI generator, each framework automatically generates or enriches environment metadata at runtime:
1. **Playwright**: Configured via `environmentInfo` inside `allure-playwright` in [`playwright-e2e/src/config/playwright.config.ts`](../../playwright-e2e/src/config/playwright.config.ts).
2. **Selenium**: Created automatically during browser initialization in `BaseTest.setup()` in [`selenium-e2e/src/core/base/base.test.ts`](../../selenium-e2e/src/core/base/base.test.ts).
3. **WebdriverIO**: Configured via `onPrepare` hook in [`wdio-e2e/src/config/wdio.conf.ts`](../../wdio-e2e/src/config/wdio.conf.ts).
4. **Mobile (Appium)**: Configured via `onPrepare` hook in [`mobile-automation/src/config/wdio.shared.conf.ts`](../../mobile-automation/src/config/wdio.shared.conf.ts).

---

## 4. Historical Trend Retention Architecture (`history/`)

### The Ephemeral CI Dilemma
GitHub Actions runners are ephemeral containers that destroy all local filesystem data upon job completion. Without an explicit trend-injection step, every Allure generation starts with run count `#1`, erasing previous build trends, duration fluctuations, and flakiness metrics.

### The 4-Step Closed-Loop History Mechanism
To preserve historical trends across builds without third-party external storage, CI workflows execute an automated history injection loop:

```mermaid
sequenceDiagram
    autonumber
    participant Runner as GitHub Actions Runner
    participant GHPages as gh-pages Branch
    participant Allure as Allure CLI Compiler
    participant Web as GitHub Pages Web

    Runner->>GHPages: 1. Checkout gh-pages (path: gh-pages-branch)
    Runner->>Runner: 2. Copy AutomationReports/<Framework>/history/* to allure-results/history/
    Runner->>Allure: 3. Compile: allure generate allure-results --clean -o allure-report
    Note over Allure: Allure merges historical trend files<br/>and writes updated history/ to report
    Runner->>GHPages: 4. Deploy: peaceiris/actions-gh-pages@v3 (keep_files: true)
    GHPages->>Web: 5. Live report updated with continuous trend graphs
```

### CI Implementation Pattern
```bash
# Step A: Restore previous history from gh-pages
if [ -d "gh-pages-branch/AutomationReports/${FRAMEWORK}/history" ]; then
  echo "Found existing Allure history. Injecting into results..."
  mkdir -p ${FRAMEWORK}-allure-results/history
  cp -r gh-pages-branch/AutomationReports/${FRAMEWORK}/history/* ${FRAMEWORK}-allure-results/history/
else
  echo "No previous history found. Starting fresh trend baseline."
fi

# Step B: Compile report with merged history
allure generate ${FRAMEWORK}-allure-results --clean -o ${FRAMEWORK}-allure-report

# Step C: Deploy to namespaced directory with keep_files: true
uses: peaceiris/actions-gh-pages@v3
with:
  github_token: ${{ secrets.GITHUB_TOKEN }}
  publish_branch: gh-pages
  publish_dir: ${FRAMEWORK}-allure-report
  destination_dir: AutomationReports/${FRAMEWORK}
  keep_files: true
```

---

## 5. CI/CD Workflow Governance & Concurrency Control

### A. Workflow Inventory

| Workflow File | Target Framework | Destination Namespace | History Preserved | Concurrency Group |
| :--- | :--- | :--- | :---: | :--- |
| [`.github/workflows/playwright-ci.yml`](../../.github/workflows/playwright-ci.yml) | Playwright (Chrome UI + API) | `AutomationReports/Playwright` | Yes | `pages-deploy-allure-<namespace>` + push retry |
| [`.github/workflows/selenium-ci.yml`](../../.github/workflows/selenium-ci.yml) | Selenium WebDriver | `AutomationReports/Selenium` | Yes | `pages-deploy-allure-<namespace>` + push retry |
| [`.github/workflows/wdio-ci.yml`](../../.github/workflows/wdio-ci.yml) | WebdriverIO E2E | `AutomationReports/WDIO` | Yes | `pages-deploy-allure-<namespace>` + push retry |
| [`.github/workflows/mobile-ci.yml`](../../.github/workflows/mobile-ci.yml) | Appium 3.x Mobile | `AutomationReports/Mobile` | Yes | `pages-deploy-allure` |
| [`.github/workflows/jmeter-performance.yaml`](../../.github/workflows/jmeter-performance.yaml) | Apache JMeter 5.6+ | `AutomationReports/JMeter` | N/A (Static HTML) | `pages-deploy-allure` |
| [`.github/workflows/k6-soak-weekly.yml`](../../.github/workflows/k6-soak-weekly.yml) | k6 endurance soak | `AutomationReports/k6/soak` | N/A (latest run) | `k6-soak-<ref>` |
| [`.github/workflows/observability.yml`](../../.github/workflows/observability.yml) | k6 nightly + Prometheus/Grafana snapshot | `AutomationReports/perf` | Yes (`perf-history.json`, last 30 runs) | `observability-<ref>` |

### B. Concurrency Mutex Locks & Staging Isolation
Two distinct concurrency groups protect repository infrastructure from race conditions:

1. **GitHub Pages Deployment Mutex (`pages-deploy-allure`)**:
   Because multiple workflows or framework jobs can trigger concurrently on `main` or via `workflow_dispatch`, deploying directly to Git references without synchronization can produce `non-fast-forward` ref collision errors.
   All publishing workflows declare:
   ```yaml
   concurrency:
     group: pages-deploy-allure
     cancel-in-progress: false
   ```
   - `group: pages-deploy-allure`: Ensures all report deployment jobs share a single mutex queue.
   - `cancel-in-progress: false`: Ensures pending deployments wait their turn rather than canceling previous builds, guaranteeing that every completed run publishes its results.
   - **Reusable E2E pipeline exception**: GitHub keeps only one running and one pending job per concurrency group and cancels any older pending job. The nightly suite fans out 5 deploys at once, so one shared group cancelled 2–3 of them every night and the whole run ended `cancelled`. `_reusable-e2e.yml` therefore uses one group per namespace (`pages-deploy-allure-${{ inputs.allure-namespace }}`) and publishes through `scripts/publish-gh-pages.sh`. A rejected push re-clones the newest `gh-pages` tip (shallow), copies the files in again and retries (up to 10 times), so `non-fast-forward` races between namespaces resolve in seconds. Three spaced `peaceiris/actions-gh-pages` attempts were not enough: on 2026-12-12 the staging deploy lost all three races.

2. **Staging Environment Mutex (`buggybooks-staging-state`)**:
   Established in Sprint 6.1. All CI test jobs that interact with or mutate shared staging state (via `/api/test/config`, `/api/test/reset`, user registration, or inventory manipulation) declare:
   ```yaml
   concurrency:
     group: buggybooks-staging-state
     cancel-in-progress: false
   ```
   - Workflows protected: `_reusable-e2e.yml` test jobs when `target-env` is `STAGING` (DOCKER runs get a per-run, per-shard group instead), `mobile-ci.yml`, and `quarantine-audit.yml`. The PR gate runs against hermetic `ENV=DOCKER` containers and no longer needs the lock.
   - `cancel-in-progress: false`: Enqueues concurrent PRs and workflow runs sequentially, completely eliminating shared database race conditions and false-positive test failures caused by competing chaos states.

### C. Automated GitHub Step Summaries (`scripts/summarize-test-results.js`)
All test workflows incorporate an honest, auto-detecting test summarizer:
- **Inputs**: Auto-detects Playwright `results.json` or Allure `widgets/summary.json`.
- **Output**: Formats a Markdown summary table (Total, Passed, Failed, Flaky, Skipped, Duration) appended to `$GITHUB_STEP_SUMMARY`, along with the top 10 failing test titles when failures occur.
- **Fail-Safe**: Always exits with code 0 so reporting pipelines never halt unexpectedly, while explicit job gates (`steps.tests.outcome == 'failure'`) enforce build failures.

### D. Results History & Failure Categories (Sprint 12.1)
Every reusable-workflow run is also saved as data, so trends and flakiness can be measured across runs and frameworks.
- **Normaliser** (`scripts/analytics/normalize-results.ts`): turns Playwright JSON, Allure results (Playwright, Selenium, WDIO, Mobile) and k6 summaries into one `NormalizedRun` file (`schemaVersion: 1`). Each test gets its catalog ID, a status (`passed`, `failed`, `flaky` for failed-then-passed, `skipped`), retries, duration, a stable error signature, and a failure category.
- **Failure categories** (`scripts/analytics/classify.ts`): `environment` (connection refused or reset, 502/503/504, `net::ERR_`), `intentional-bug` (tests annotated as a known BuggyBooks bug), `test-defect` (strict mode, locator timeouts, screenshot diffs, closed targets, stale or missing Selenium elements) and `product-defect` (assertion failures and anything else). The same rules are written to `scripts/analytics/allure-categories.json`, which `scripts/generate-allure-environment.js` copies into every `allure-results/categories.json`, so the Allure "Categories" tab and the analytics agree. `npm run test:analytics` keeps the file in sync and runs the unit tests in the PR gate.
- **Collection**: the `merge-reports` job normalises the consolidated Allure results and uploads them as the `normalized-results-<namespace>` artifact. Every artifact the reusable workflow makes carries the suite namespace, because the nightly calls it five times in one run and a shared name would mix the suites' results. When the suite publishes to Pages, `deploy-report` adds them to `gh-pages` under `results-history/YYYY/MM/<run_id>-<attempt>-<namespace>.json`, and runs on `main` also refresh `results-history/latest/main-<namespace>.json` (the baseline for PR comparisons). Files are only added, through `scripts/publish-gh-pages.sh`, so the Allure folders are never touched.
- **Retention** (`scripts/analytics/retention.ts`): every Sunday `results-retention.yml` keeps 90 days of raw files and rolls older ones into `results-history/aggregates/YYYY-MM.json`, one file per month with a line per run, per-test counts and the 50 most frequent error signatures. The new aggregates and the removal of the raw files go to `gh-pages` in one commit, through `scripts/publish-gh-pages.sh` with `PUBLISH_REMOVE_LIST`, which accepts only plain paths inside `results-history`. Each aggregate lists the runs it already holds, so a repeated or half-finished run never counts a run twice. Run it by hand with `dry_run` to see what it would roll up. `latest/` is never touched, and the KPIs skip `aggregates/`.
- **KPIs** (`scripts/analytics/compute-kpis.ts`): after the history is published, `deploy-report` computes `docs/portal/analytics-data.json` from `gh-pages/results-history` plus the run's own records, over the last 30 days, and the portal deploy publishes it with `analytics.html` (linked as **Test Analytics** from the portal). Definitions:
  - **Pass rate** (per framework, per day): passed plus flaky, divided by all tests that ran (skipped tests don't count).
  - **Flakiness index** (per test): runs where the test was `flaky` divided by runs where it ran. A test that fails every time is a defect, not a flake, so it scores 0.
  - **Quarantine candidates**: flakiness index above 10% over at least 3 runs, and not already tagged `@quarantine`. The weekly `quarantine-audit.yml` lists them in its summary.
  - **MTTR** (main only): for each nightly workflow, hours from the first red run to the next green one. A run is red when any framework had a failed test that isn't a known intentional bug. An incident that is still open shows as "still red" and stays out of the mean.
  - **Slowest tests** and **most frequent failures**: average duration (k6 thresholds excluded) and error-signature counts, top 10 each.
  - **Quarantine age**: every `@quarantine` title in `playwright-e2e/src`, dated by `git blame`, against the 14-day policy.
  - The page draws its chart as inline SVG instead of loading Chart.js, so the portal runs no third-party script. `npm run test:portal` checks the page against `scripts/analytics/fixtures/analytics-data.sample.json` in the PR gate.
- **PR results comment** (`scripts/analytics/pr-comment.ts`): the PR gate's `results-comment` job normalises the smoke and burn-in `results.json`, compares them with `results-history/latest/main-Playwright.json` from Pages, and keeps one comment per PR (first line `<!-- test-results -->`) up to date: job outcomes, a results table per job, failures that are **new** compared with the main nightly (failures that also fail on main are only counted), flaky tests, and a link to the run. It uses `gh api` with `pull-requests: write` on that job only, instead of a third-party comment action, and it skips forks and Dependabot, whose tokens can't comment.
- **Accessibility and Web Vitals artifacts** (Playwright): every `a11y.scan()` attaches the full axe result as `a11y-<name>` (JSON) to the test, so Allure shows each violation's rule, impact, selectors and help URL, and writes the scan to `playwright-e2e/reports/a11y/scans/`. `npm run a11y:summary` merges those into `reports/a11y/a11y-summary.json` (violations per page and per rule), which `compute-kpis.ts --a11y` takes for the portal. Each `vitals.measure()` attaches `web-vitals-<name>` (Markdown table of every run and the median) to the test; budgets live in `playwright-e2e/src/config/perf-budgets.json`. Lighthouse reports from `lighthouse-ci.yml` go to `gh-pages` under `AutomationReports/Lighthouse/<run id>/`.

### E. Performance Observability (Sprint 11.3)

- **Stack**: `infra/observability/` runs Prometheus (k6 remote-write receiver), json-exporter (BuggyBooks `GET /api/metrics`), InfluxDB v2 (JMeter Backend Listener) and Grafana with three file-provisioned dashboards (`bb-k6-load`, `bb-jmeter`, `bb-server`). `npm run obs:up` / `obs:down`; details in [its README](../../infra/observability/README.md).
- **Nightly**: `observability.yml` pushes the k6 catalog and mixed runs to Prometheus, checks every dashboard has data, archives a Prometheus TSDB snapshot as an artifact (chosen over rendered PNGs: no renderer container, every series kept), and appends the runs to `AutomationReports/perf/perf-history.json`, which the trend page (`docs/portal/perf-trends.html`, inline SVG like the analytics page) draws.
- **SLOs**: targets, where each is enforced (k6 thresholds, drift gate, Taurus, Web Vitals budgets) and the capacity model are in [`slo_and_capacity_model.md`](../performance/slo_and_capacity_model.md).

---

## 6. Local Development & Verification Guide

Developers and SDETs can generate and inspect reports locally using standard npm commands:

### A. Playwright
```bash
# 1. Run Playwright tests
npm run test:smoke --workspace=playwright-e2e

# 2. Compile and open Allure report
npm run report --workspace=playwright-e2e
```

### B. Selenium WebDriver
```bash
# 1. Run Selenium smoke suite
npm run test:smoke --workspace=selenium-e2e

# 2. Compile and open Allure report
npm run report --workspace=selenium-e2e
```

### C. WebdriverIO
```bash
# 1. Run WDIO smoke suite
npm run test:smoke --workspace=wdio-e2e

# 2. Compile and open Allure report
npm run report --workspace=wdio-e2e
```

### D. Mobile (Appium)
```bash
# 1. Run Mobile smoke specs (requires Android emulator or connected device)
npm run test:mobile:smoke

# 2. Compile Allure report
npm run report:allure --workspace=mobile-automation
```

---

## 7. Next Steps & Phase 5 Integration

With the standardized Allure result aggregation architecture in place:
1. **[Sprint 5.2: GitHub Pages Portal Landing Page & Executive KPI Badging](../../planning/Sprints/sprint_5_2_github_pages_portal_landing_page_and_kpi_badging.md)**: Authors `docs/portal/index.html` at the root of GitHub Pages, providing executive cards, real-time KPI badging, and seamless links to all 5 namespaced sub-reports.
2. **[Sprint 5.3: Automated Monorepo Health Auditing & Closed-Loop Governance](../../planning/Sprints/sprint_5_3_automated_monorepo_health_auditing_and_closed_loop_governance.md)**: Enforces automated dual-catalog byte parity validation in CI and establishes automated weekly quarantine flakiness audits.
