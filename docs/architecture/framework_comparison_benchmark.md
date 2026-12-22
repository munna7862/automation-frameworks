# Cross-Framework Comparative Benchmark & Architectural Evaluation

**Document Version**: `2.0.0` (benchmark re-run Dec 22, 2026)  
**Target Application**: [BuggyBooks E-Commerce Platform](https://buggy-books-fe.onrender.com)  
**Evaluated Frameworks**: Playwright (`playwright-e2e`), Selenium WebDriver (`selenium-e2e`), WebdriverIO (`wdio-e2e`)  
**Browser Runtime**: Google Chrome (`channel: 'chrome'` or Chrome Headless W3C)  
**Execution Environment**: Ephemeral BuggyBooks in Docker (`DOCKER`) on GitHub-hosted `ubuntu-latest` runners (Sprint 10.3); the 2026-10 figures were taken on Render staging  

---

## 1. Executive Summary

As part of the BuggyBooks test automation platform evolution, a cross-framework comparative benchmark was conducted across the three primary web automation engines housed within the monorepo:
1. **Playwright** (TypeScript + `@playwright/test` + Chrome CDP)
2. **Selenium WebDriver** (TypeScript + `selenium-webdriver` + W3C WebDriver HTTP)
3. **WebdriverIO** (TypeScript + `@wdio/cli` + `@wdio/mocha-framework`)

The benchmark evaluated each framework across an identical core customer journey on BuggyBooks:
$$\text{User Login} \longrightarrow \text{Catalog Discovery \& Search} \longrightarrow \text{Cart Modification} \longrightarrow \text{Multi-Step Checkout} \longrightarrow \text{Shadow DOM Summary Audit}$$

This document records the empirical performance benchmarks, architectural characteristics, shadow DOM ergonomics, and operational trade-offs to guide ongoing framework strategy.

---

## 2. Empirical Benchmark Results

### 2.1 Like-for-like run (Sprint 10.3, Dec 22, 2026)

Each framework ran **only its parity set** (PAR-01 to PAR-12, the same 12 scenarios in all three; see `planning/Sprints/sprint_10_3_selenium_and_wdio_parity_expansion.md`) against the ephemeral Docker app, with **4 parallel workers each**, on the same runner type, **3 times**. The table shows the median of the three runs. Source: `.github/workflows/framework-benchmark.yml`, Actions run 50984198106 (9 of 9 jobs green); the summary comes from `scripts/benchmark-summary.js`.

| Metric | Playwright (`playwright-e2e`) | Selenium WebDriver (`selenium-e2e`) | WebdriverIO (`wdio-e2e`) |
| :--- | :---: | :---: | :---: |
| **Green runs** | 3 of 3 | 3 of 3 | 3 of 3 |
| **Parity tests run** | 12 | 12 | 12 |
| **Wall time (median)** | 31.2 s | **20.8 s** | 59.0 s |
| **Mean wall time per test** | 2.60 s | **1.73 s** | 4.92 s |
| **Start-up with no tests** (filter that matches nothing) | **1.0 s** | 3.9 s | 12.3 s |
| **Spec lines per scenario** (test bodies only) | 38 | **21** | **21** |
| **Parallelism** | 4 Playwright workers | Mocha `--parallel`, 4 jobs | `maxInstances: 4` |
| **Browser** | Google Chrome (`channel: 'chrome'`) | Google Chrome via ChromeDriver | Google Chrome via WebDriver |

How to read it:
- **Start-up** is the framework's own cost before the first test: TypeScript loading, runner and worker bootstrap. WebdriverIO's runner and per-worker session setup is the heaviest (about 12 s), Playwright's the lightest (about 1 s).
- **Wall time** also reflects how each suite sets up data. The Selenium and WebdriverIO parity specs seed users through `ApiSeeder` and then sign in once; several Playwright reference tests register through the UI and wrap every action in `test.step` with explicit verifications, which costs time and lines but gives a richer report. So the gap is partly test design, not engine speed.
- **Spec lines per scenario** count non-blank, non-comment lines of the parity test bodies only; page objects and helpers are excluded.
- The first benchmark run (Actions run 50981805594) caught a WebdriverIO PAR-12 failure in 1 of 3 runs (the payment retry looked for a button while the wizard was re-rendering). It was fixed in #179 before the run above.

Re-run it with **Actions → Framework Benchmark (parity set) → Run workflow** and copy the summary table here.

### 2.2 Earlier run (2026-10, Render staging, not like-for-like)

Kept for history. The suites differed (7, 5 and 5 tests covering different scenarios) and ran against Render staging with cold starts, so these numbers can't be compared with each other or with 2.1.

| Metric | Playwright | Selenium WebDriver | WebdriverIO |
| :--- | :--- | :--- | :--- |
| **Total Test Cases** | 7 tests | 5 tests | 5 tests |
| **Total Execution Duration** | 19.9s | 18.0s | 34.2s |
| **Mean Duration per Test** | ~2.84s | ~3.60s | ~6.84s |
| **Parallel Execution Mode** | Native worker processes | Sequential (Mocha runner) | `maxInstances: 5` |

---

## 3. Deep-Dive Architectural & Ergonomic Comparison

```
+---------------------------------------------------------------------------------------------------+
|                                 BUGGYBOOKS TEST AUTOMATION RUNTIME                                |
+---------------------------------------------------------------------------------------------------+
        |                                        |                                        |
        v                                        v                                        v
+-----------------------+              +-----------------------+              +-----------------------+
|      Playwright       |              |   Selenium WebDriver  |              |      WebdriverIO      |
+-----------------------+              +-----------------------+              +-----------------------+
| Architecture:         |              | Architecture:         |              | Architecture:         |
| Direct CDP/WebSocket  |              | W3C WebDriver HTTP    |              | WebDriver HTTP / BiDi |
| connection to Chrome  |              | REST via ChromeDriver |              | abstraction layer     |
+-----------------------+              +-----------------------+              +-----------------------+
| Shadow DOM:           |              | Shadow DOM:           |              | Shadow DOM:           |
| Transparent traversal |              | Explicit W3C root:    |              | Modern chained root:  |
| page.locator('box .t')|              | findElement().get...  |              | $('box').shadow$('.t')|
+-----------------------+              +-----------------------+              +-----------------------+
| State Governance:     |              | State Governance:     |              | State Governance:     |
| .auth/user.json       |              | In-memory session /   |              | Storage clearing in   |
| setup project cache   |              | UI re-authentication  |              | afterEach hooks       |
+-----------------------+              +-----------------------+              +-----------------------+
```

### 3.1 Protocol & Network Architecture
- **Playwright**: Uses a single persistent WebSocket connection to communicate with Google Chrome via the Chrome DevTools Protocol (CDP). Commands and DOM mutations are multiplexed over a single duplex socket, eliminating HTTP round-trip serialization overhead.
- **Selenium WebDriver**: Adheres to the strict W3C WebDriver JSON Wire / HTTP standard. Each interaction (`findElement`, `sendKeys`, `click`) generates a separate HTTP POST/GET request to `http://localhost:port` hosted by `chromedriver.exe`. This introduces measurable latency on high-frequency DOM queries.
- **WebdriverIO**: Wraps W3C WebDriver endpoints with an ergonomic Promise-based TypeScript API and optional BiDi protocol support. It handles request queuing cleanly, but runner startup carries package-level overhead.

### 3.2 Shadow DOM Traversal Ergonomics
BuggyBooks renders order calculation summaries within an autonomous native Web Component (`<order-summary-box>`):
- **Playwright (Best-in-Class Ergonomics)**: Pierces Shadow DOM trees transparently without special locator syntax:
  ```ts
  // Playwright pierces open shadow roots automatically
  await expect(page.locator('order-summary-box .total-amount')).toBeVisible();
  ```
- **WebdriverIO (Clean Native Syntax)**: Provides the explicit `shadow$` locator selector:
  ```ts
  const summaryBox = await $('order-summary-box');
  const totalAmount = await summaryBox.shadow$('.total-amount');
  await expect(totalAmount).toBeDisplayed();
  ```
- **Selenium WebDriver (Imperative Two-Step)**: Requires explicit acquisition of `ShadowRoot` via W3C API:
  ```ts
  const host = await driver.findElement(By.css('order-summary-box'));
  const shadowRoot = await host.getShadowRoot();
  const totalElem = await shadowRoot.findElement(By.css('.total-amount'));
  ```

### 3.3 Auto-Waiting & Dynamic React Hydration Stability
BuggyBooks features dynamic client-side React rendering and deliberate asynchronous latency (e.g. `inventoryDelayMs` and dynamic catalog loading):
- **Playwright**: Incorporates out-of-the-box actionability checks (visible, stable, enabled, editable) before performing any user gesture (`click`, `fill`). Zero manual sleeps (`page.waitForTimeout`) are required.
- **Selenium WebDriver**: Requires systematic implementation of explicit `WebDriverWait` with conditions (`until.elementIsVisible`, `until.stalenessOf`) in Page Objects. Without disciplined POM encapsulation, Selenium tests are susceptible to `StaleElementReferenceException` during re-renders.
- **WebdriverIO**: Implements intelligent polling in assertions (`expect(el).toBeDisplayed()`, `el.waitForDisplayed()`) that dynamically await element readiness up to `waitforTimeout` (10,000ms), providing high stability.

### 3.4 Authentication Caching & Test Isolation
- **Playwright**: Solves repetitive UI login via the dedicated `setup` project in `playwright.config.ts`. The `auth.setup.ts` spec logs in once and saves storage tokens to `.auth/user.json`. Subsequent UI specs reuse the session immediately, cutting test runtimes by ~30–40%.
- **Selenium / WebdriverIO**: Currently execute UI authentication per suite or spec file, or clean browser sessions via `afterEach` (`localStorage.clear()`, `deleteCookies()`).

---

## 4. Strengths, Weaknesses & Selection Matrix

| Criterion | Playwright | Selenium WebDriver | WebdriverIO |
| :--- | :--- | :--- | :--- |
| **Execution Velocity** (§2.1, parity set) | ⭐️⭐️⭐️⭐️ (fastest start-up, richer per-step reporting) | ⭐️⭐️⭐️⭐️⭐️ (fastest wall time) | ⭐️⭐️⭐️ (slowest start-up and wall time) |
| **Shadow DOM Piercing** | ⭐️⭐️⭐️⭐️⭐️ (Seamless) | ⭐️⭐️⭐️ (Verbose) | ⭐️⭐️⭐️⭐️ (Intuitive) |
| **Auto-Waiting Hygiene** | ⭐️⭐️⭐️⭐️⭐️ (Built-in) | ⭐️⭐️⭐️ (Explicit waits) | ⭐️⭐️⭐️⭐️ (Configurable) |
| **Ecosystem & Community** | ⭐️⭐️⭐️⭐️⭐️ (Dominant) | ⭐️⭐️⭐️⭐️⭐️ (Legacy Standard) | ⭐️⭐️⭐️⭐️ (Enterprise JS) |
| **Cross-Language Support** | TS, JS, Python, Java, .NET | All major languages | JavaScript / TypeScript |
| **Best Suited For** | Primary E2E + API test suites, CI PR quality gates, trace debugging | Legacy enterprise systems, strict W3C compliance testing | Full-stack JS/TS environments, hybrid Mobile/Appium integration |

---

## 5. Unified Monorepo Execution Commands

Engineers can trigger independent framework smoke suites or run the entire cross-framework smoke validation directly from the monorepo root:

```bash
# 1. Execute Playwright Smoke Suite (Chrome UI + API)
npm run test:playwright:smoke

# 2. Execute Selenium WebDriver Smoke Suite (Chrome Headless)
npm run test:selenium:smoke

# 3. Execute WebdriverIO Smoke Suite (Chrome Headless)
npm run test:wdio:smoke

# 4. Execute All Web Framework Smoke Suites in Sequence
npm run test:all:smoke
```

---

## 6. Architectural Decision & Future Roadmap

1. **Playwright** remains the **primary tier-1 automation engine** for BuggyBooks E2E and API regressions in CI/CD, driving PR Quality Gates with Allure reporting.
2. **WebdriverIO** serves as the **mobile & cross-platform bridge**, establishing foundational parity with BuggyBooks web components that will directly extend into Appium mobile testing in Phase 4.
3. **Selenium WebDriver** serves as the **industry standard baseline**, validating enterprise W3C compatibility and demonstrating framework-agnostic Page Object Model design patterns.
