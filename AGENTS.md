# AutomationFrameworks — Agent Knowledge & Engineering Guidelines

This document serves as the **always-on memory and operational baseline** for all AI models and human engineers working on the `AutomationFrameworks` monorepo. It codifies hard-learned lessons, architectural boundaries, and non-negotiable rules to prevent redundant discovery, avoid breaking changes, and conserve tokens.

---

## 🧭 Repository Overview & Tech Stacks

`AutomationFrameworks` is a multi-framework test automation monorepo for the **BuggyBooks** application:

- **`playwright-e2e/`**: Primary E2E and API automation framework (Playwright, TypeScript, Allure, Monocart).
- **`jmeter/`**: Performance and load testing test plans, CSV datasets, and HTML reporting (Apache JMeter 5.6+).
- **`selenium-e2e/`**: TypeScript + Mocha + Chai + Selenium WebDriver.
- **`wdio-e2e/`**: TypeScript + Mocha + WebdriverIO.
- **`.github/workflows/`**: Production CI/CD pipelines (Render warm-up, Allure deployment to GitHub Pages).

---

## ⚡ Core Rules & Non-Negotiables (Must Follow)

### 1. Browser Execution Policy: ONLY Google Chrome UI and API

- **Rule**: **Do NOT introduce multiple browsers** (no Firefox, WebKit, Mobile Safari, Mobile Chrome, or duplicate Chromium).
- **Playwright Projects**: `playwright-e2e/src/config/playwright.config.ts` must contain **only 3 projects**:
  1. `setup`: Runs `src/tests/auth.setup.ts` using `channel: 'chrome'` to cache storage state (`.auth/user.json`).
  2. `api`: Runs `src/tests/api/` (pure HTTP via Playwright `request` context, no browser launched).
  3. `chrome`: Runs `src/tests/ui/` in Google Chrome (`channel: 'chrome'`), dependent on `setup`.
- **Viewports**: Viewport variation inside the `chrome` project is allowed (`test.use({ viewport })` in a `describe`, as in `src/tests/ui/Responsive/`); new device or browser projects are not.
- **Expected Test Count**: **230 tests** as of 2026-10-31 (167 API + 62 Chrome UI + 1 auth setup; check with `npx playwright test --list`). The UI count appearing more than once (e.g. 62 UI tests duplicated per extra browser project) means redundant multi-browser projects have leaked back into the config.
- **Setup Project Trap**: `auth.setup.ts` **must** declare `use: { channel: 'chrome' }`. If omitted, Playwright defaults to bundled `chromium_headless_shell` (which is not installed in CI), causing `setup` to crash and all 62 UI tests to skip!

### 2. Render Staging Cold-Start Latency & Pre-Flight Probe

- **Environments**:
  - Ephemeral CI/PR (`ENV=DOCKER`): `http://localhost:5173` (Frontend) & `http://localhost:4000` (Backend API). Managed via `infra/docker-compose.test.yml`, `.github/actions/buggybooks-up`, and `buggybooks-down`.
  - Shared Staging (`ENV=STAGING`): `https://buggy-books-fe.onrender.com` (Frontend) & `https://buggy-books.onrender.com` (Backend API).
- **Environment Execution Policy**: PR Quality Gate runs exclusively against `ENV=DOCKER` with hermetic GHCR images, eliminating cold-starts and shared staging concurrency locks. Staging runs are reserved for scheduled nightly regression checks (`@staging-contract`).
- **Render Idle Sleep Quirk**: Free-tier Render instances spin down after ~15 minutes of inactivity. First HTTP response takes 30–60 seconds.
- **Mandatory Pre-Flight Ping for STAGING**: The warm-up probe is **required for STAGING runs only**; PR runs use `ENV=DOCKER`:
  ```bash
  curl -s -o /dev/null https://buggy-books.onrender.com/api/books || true
  curl -s -o /dev/null https://buggy-books-fe.onrender.com/ || true
  npx wait-on -t 90000 https://buggy-books.onrender.com/api/books
  npx wait-on -t 90000 https://buggy-books-fe.onrender.com/
  ```
  _Skipping this on STAGING will cause initial test requests to time out and produce false-positive flakiness._

### 3. Intentional Chaos Containment & State Reset

- **Authoritative Manual**: Comprehensive specifications for all 8 intentional anti-patterns, failure signatures, and Playwright/Selenium/WDIO remediation recipes are documented in [**`docs/intentional_bugs.md`**](docs/intentional_bugs.md).
- **Chaos Endpoints**:
  - Toggle Chaos: `POST /api/test/config` (e.g. `checkoutFailureRate`, `inventoryDelayMs`, `visualChaos`, `rateLimitMaxRequests`)
  - Reset Application State: `POST /api/test/reset`
- **Critical Gotcha**: Chaos settings mutate the **shared staging server** globally.
- **Strict Rule**: Any test altering chaos parameters (e.g. `Test_001_ChaosAndTestingApi.spec.ts`) **must** reset parameters in `test.afterEach`:
  ```ts
  test.afterEach(async ({ request }) => {
    await request.post('/api/test/config', {
      data: { checkoutFailureRate: 0, inventoryDelayMs: 0, visualChaos: false }
    });
    await request.post('/api/test/reset');
  });
  ```
  _Failing to reset leaves `checkoutFailureRate: 1.0` active, causing concurrent or subsequent tests (like `API_LOG_04` in `Test_001_LoggingAndCorrelationApi.spec.ts`) to fail with 500 errors._

### 4. Apache JMeter Performance Architecture

- **Location**: `jmeter/Tests/` (plans), `jmeter/Fragments/` (shared Test Fragments pulled in by Include Controllers), `jmeter/taurus/` (pass/fail configs) and `jmeter/TestData/`.
- **Suites** (all property-driven: `host`, `port`, `protocol`, `threads`, `rampup`, `duration`, `thinkMs`; default target is the Docker API on `localhost:4000`):
  - `BuggyBooks_Catalog_Load.jmx` (`TC-PERF-JM-001`): catalog list, search (`GET /api/books?search=`), book detail (< 3000ms SLA).
  - `BuggyBooks_Auth_Stress.jmx` (`TC-PERF-JM-002`): register a generated synthetic user, `POST /api/login` with a `$.token` extractor, `GET /api/profile` with the bearer token.
  - `BuggyBooks_Ecommerce_Journey.jmx` (`TC-PERF-JM-003`): sign up once per thread, browse, view a book, add to cart, view cart, `POST /api/checkout/process`.
  - `BuggyBooks_Inventory_Stress.jmx` (`TC-PERF-JM-004`): contention on `/api/inventory/report` (< 5000ms SLA).
- **CI Workflow**: `.github/workflows/jmeter-performance.yaml` runs the plans under Taurus (pass/fail SLAs, JUnit in the Step Summary) or plain JMeter, on Docker by default (Render capped at 5 threads), and keeps the native HTML dashboard for the portal. PRs touching `jmeter/` run all four plans briefly; `npm run test:jmx` validates every JMX in the PR gate. See [`jmeter/README.md`](jmeter/README.md).

### 5. Documentation & Dual-Catalog Strict Parity

- **Rule**: Whenever automated tests are added, modified, or quarantined, **both** catalog files must be updated in 100% lockstep:
  1. `docs/test_cases_catalog.md`
  2. `playwright-e2e/test_cases_catalog.md`
- **Format**: Table entry with `ID` (`TC-...`, `API-...`, `UI-...`), `Title`, `Description`, `Priority`, `Target Coverage`, `Tags`, and `Covered` status (spec path, runner command, assertion thresholds).
- **Automated Gate**: Monorepo health is mechanically verified via `npm run test:verify-catalog` (`scripts/verify-catalog-sync.ts`), which is enforced as a required check in `.github/workflows/pr-gate.yml`. Any drift blocks PR merge.
- **Quarantine Governance**: See [`docs/quarantine_lifecycle_guide.md`](docs/quarantine_lifecycle_guide.md) for the 14-day aging limit and closed-loop weekly 10x audit pipeline (`.github/workflows/quarantine-audit.yml`).

### 6. Git Hygiene & PR Conventions

- **Secrets & Storage State**: `.auth/` and `reports/` must remain in `.gitignore`. Never commit session files.
- **Commit Style**: Use conventional commit messages:
  - `feat(scope): ...`
  - `fix(scope): ...`
  - `docs(scope): ...`
- **PR Description**: Every pull request must contain structured sections:
  - `## 📌 Summary of Changes`
  - `## 🧪 Verification` (with actual command output and test counts)
- **Trustworthy Pipelines & Gated Test Execution**: Test steps must be gated; never rely on `continue-on-error` alone. Workflows running tests under `continue-on-error: true` (to ensure Allure/Monocart reporting steps execute) must assign `id: tests` to the test execution step and terminate with an explicit gate: `if: always() && steps.tests.outcome == 'failure' run: exit 1`. Un-gated execution steps produce false-positive green badges over failing test runs.
- **Staging Concurrency Lock**: Any workflow or test job that mutates shared staging state (`/api/test/config`, `/api/test/reset`, user registration, or stock manipulation) must declare `concurrency: { group: buggybooks-staging-state, cancel-in-progress: false }` to prevent concurrent jobs from corrupting shared staging state.

### 7. Virtual Sprint Team & Agent Personas

The monorepo operates with 8 specialized virtual agent personas to drive execution sprint-by-sprint:

1. [**`role-scrum-master`**](.agents/skills/role-scrum-master/SKILL.md): Sprint ceremony facilitation, velocity accounting (63 SP), DoR/DoD enforcement, blocker removal, and retrospective insights.
2. [**`role-sdet-architect`**](.agents/skills/role-sdet-architect/SKILL.md): Overall test strategy, dual-catalog sync, monorepo workspaces, sprint reviews, and Quality Gates.
3. [**`role-playwright-automation`**](.agents/skills/role-playwright-automation/SKILL.md): Google Chrome UI + API specs, POMs, self-healing, visual regression, and `@automationframeworks/playwright-utils`.
4. [**`role-selenium-specialist`**](.agents/skills/role-selenium-specialist/SKILL.md): Selenium WebDriver TypeScript, BuggyBooks POMs, ChromeDriver headless, and Shadow DOM piercing.
5. [**`role-mobile-appium-specialist`**](.agents/skills/role-mobile-appium-specialist/SKILL.md): Appium 3.x + WebdriverIO, Android/iOS Screen Objects, touch gestures, and mobile chaos testing.
6. [**`role-performance-engineer`**](.agents/skills/role-performance-engineer/SKILL.md): Dual-engine performance: Apache JMeter 5.6+ stress plans and k6 baseline regression drift gates.
7. [**`role-devops-engineer`**](.agents/skills/role-devops-engineer/SKILL.md): GitHub Actions CI/CD workflows, PR Quality Gate (`pr-gate.yml`), Render warm-up probes, Allure GitHub Pages deployment, and GitHub CLI PR release lifecycle.
8. [**`role-security-engineer`**](.agents/skills/role-security-engineer/SKILL.md): DAST pipeline orchestration (OWASP ZAP baseline + API scan), AppSec test suite authoring, OWASP Top 10 mapping, scope guard enforcement, and security vulnerability triage.

### 8. Cross-Platform Markdown Link Portability

- **Rule**: **Never commit absolute Windows file paths** (e.g. `file:///c:/Workspace/...`) in any documentation, plans, or skill files.
- **Enforcement**: All internal links between planning docs, READMEs, skills, and catalogs must use standard relative markdown links (`../Phases/...`, `docs/...`). This ensures cross-platform rendering across GitHub web viewers, Linux CI runners, and teammate IDEs.

### 9. 5-Phase, 15-Sprint Delivery Architecture (63 Story Points)

- **Roadmap Location**: [`planning/README.md`](planning/README.md) and [`planning/Master/master_plan.md`](planning/Master/master_plan.md).
- **Structure**: 5 Phases (Foundations 10 SP, Multi-Framework 12 SP, Resilience & Mobile 14 SP, Governance 14 SP, Enterprise Maturity 13 SP) decomposed into 15 granular Sprints.
- **Execution Standards**: Every sprint has clear DoD (Definition of Done), persona assignments, verification scripts, and breadcrumb navigation.
- **Roadmap v2 (Phases 6–12, 21 Sprints, 95 SP)**: [`planning/Master/enhancement_roadmap_v2.md`](planning/Master/enhancement_roadmap_v2.md) — Phases 1–5 are complete. New sprints (`sprint_6_1` … `sprint_12_3`) each include a **Code Review Checklist** used as the external review gate before the PO merges. PO decisions: no paid cloud (free/OSS alternatives only), BuggyBooks images may be published to GHCR, Google Chrome preferred for every browser-based tool.

### 10. Sprint Execution Protocol, Persona Handover Sequence & `task.md`

Whenever a sprint is kicked off (e.g. by the human user saying "Execute Sprint X.Y"):

1. **Scrum Master Kick-off (`role-scrum-master`)**:
   - Creates/switches to feature branch `feat/sprint-X.Y-...`.
   - Initializes root `task.md` from `task.template.md` with user stories, task breakdowns, and persona assignments.
   - Verifies **Definition of Ready (DoR)**: Staging probe (`wait-on`), test accounts, catalog mappings.
2. **SDET Architect Strategy (`role-sdet-architect`)**:
   - Designs POM interfaces, test scenario contracts, assertion thresholds (< 3000ms SLAs, drift $\le$ 20%).
   - Updates **both catalogs** (`docs/test_cases_catalog.md` and `playwright-e2e/test_cases_catalog.md`) in 100% lockstep parity.
3. **Specialist Automation Implementation**:
   - Playwright QA Lead / Selenium Specialist / Mobile Specialist / Performance Engineer implements Page Objects, test specs, and execution scripts.
   - Enforces single-browser policy (Chrome only), zero blind timeouts, and teardown state reset (`POST /api/test/reset`).
4. **SDET Architect Technical Review Gate**:
   - Conducts Code Acceptance Review on authored test code, POM encapsulation, and assertion hygiene.
   - Logs review comments in `task.md`; automation specialist addresses any feedback.
5. **Scrum Master Definition of Done (DoD) Gate**:
   - Audits 4-point DoD: (1) `lint`/`typecheck` exit 0, (2) 100% deterministic green passes, (3) dual-catalog zero diff, (4) docs updated.
   - Signs off gate in `task.md` and hands over to DevOps.
6. **DevOps Release Protocol (`role-devops-engineer`)**:
   - Updates GitHub Actions workflows and Pages concurrency locks if required.
   - Commits with conventional syntax, pushes branch, and opens PR via `gh pr create`.
   - Watches CI checks (`gh pr checks --watch`); once all green, hands PR over to Human PO for final merge.

---

## 📖 Deep-Dive Reference

For detailed recipes, code examples, troubleshooting steps, and architectural walkthroughs, consult the dedicated agent skill:
👉 [**`.agents/skills/repo-learnings-and-patterns/SKILL.md`**](.agents/skills/repo-learnings-and-patterns/SKILL.md)
