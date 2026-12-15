# User Guide: Automated E2E Testing with AI (Zero API Keys)

This guide provides a step-by-step walkthrough of how to use the newly implemented AI utilities in this repository to generate Page Objects, write E2E tests, and auto-heal failing tests using your IDE's built-in AI assistant (**Antigravity**) or free chat models (like VSCode Copilot or ChatGPT).

---

## Architecture Components

1. **DOM Scraper & ARIA snapshotter:** Extracts a simplified, token-efficient view of any web page.
2. **Snapshot CLI Utility:** Captures web pages in headless, authenticated, or interactive modes.
3. **AI Guidelines:** Custom rules in `docs/AI_POM_GUIDELINES.md` that align generated code with project conventions.
4. **Post-Failure Hook:** Captures page state at the exact moment of test failures for self-healing.

---

## Workflow 1: Creating a Page Object Model (POM)

Follow these steps to create a Page Object for a page (e.g. the checkout page):

### Step 1: Capture the Page Snapshot
Run the snapshot CLI utility to scrape the page's structure. Pick the command matching the target page type:

* **For Public/Static Pages:**
  ```bash
  npm run save-snapshot https://buggy-books-fe.onrender.com/checkout checkout
  ```
* **For Pages requiring Custom Delays (waiting for APIs/polling to settle):**
  ```bash
  npm run save-snapshot https://buggy-books-fe.onrender.com/checkout checkout -- --wait 3000
  ```
* **For Authenticated Views (SSO, Multi-Factor Login, or Infinite Scroll):**
  Use the **interactive mode** flag. It opens a visual browser window, lets you login or scroll manually, and waits for your confirmation:
  ```bash
  npm run save-snapshot https://buggy-books-fe.onrender.com/profile profile -- --interactive
  ```
  *Press `Enter` in your terminal when you are ready to capture the snapshot.*

### Step 2: Open Chat with Antigravity
Open the chat interface in your IDE and request POM generation:

> **Prompt Example:**
> *"Antigravity, please write a Page Object class for the checkout page using the local snapshot file `playwright-e2e/reports/snapshots/checkout.html`. Make sure it follows our project's coding standards in `docs/AI_POM_GUIDELINES.md`."*

### Step 3: Review and Save
Antigravity will read the cleaned HTML snapshot, identify all form inputs, buttons, and text fields, and output a completed TypeScript class:
* It will define private getters for element locators.
* It will wrap actions inside custom logging wrappers (`this.doClick`, `this.doEnterText`, etc.).
* Save the file under `playwright-e2e/src/pages/<page-name>.page.ts`.

---

## Workflow 2: Generating E2E Test Specs

Once your Page Objects are ready, you can have AI write the E2E tests for you:

### Step 1: Ask Antigravity to Write the Spec
Open the chat window and write your test requirements:

> **Prompt Example:**
> *"Write a Playwright test spec for completing a book purchase. Use `src/pages/checkout.page.ts` and `src/pages/catalog.page.ts` to perform the actions. Structure the steps using `test.step` and use our custom logging wrappers."*

### Step 2: Save the Spec
* Save the resulting code under `playwright-e2e/src/tests/ui/<FeatureName>/<TestName>.spec.ts`.
* Run the test locally to verify execution:
  ```bash
  $env:HEADLESS="true"; npx playwright test <TestName>.spec.ts --config=src/config/playwright.config.ts
  ```

---

## Workflow 3: Auto-Healing a Broken Test

If a test fails due to a selector change (e.g. an element ID or class name changed in a UI update), the test runner will automatically capture diagnostics.

### Step 1: Execute the Tests
When you run a test and it fails, the **Failure Hook** interceptor automatically outputs three diagnostics files:
1. `reports/snapshots/failure-context.json` (Failing selector, stack trace, target URL, and error message)
2. `reports/snapshots/failure-dom.html` (Pruned DOM snapshot at the moment of failure)
3. `reports/snapshots/failure-aria.yaml` (Accessibility tree snapshot at the moment of failure)

### Step 2: Ask Antigravity to Heal the Test
In the chat interface, paste the following instruction:

> **Prompt Example:**
> *"Antigravity, my test failed. Please check `reports/snapshots/failure-context.json` and `reports/snapshots/failure-dom.html` and heal the broken locators in the corresponding Page Object or test spec."*

### Step 3: Review and Run
* Antigravity will examine the error context, identify the broken selector, match it against the updated HTML DOM snapshot, edit the code files, and replace the selector.
* Run the test suite again to verify it is fully resolved!

---

## Workflow 4: AI Triage of Failed CI Runs (Sprint 12.2)

When a Playwright shard fails on **DOCKER** (ephemeral BuggyBooks with synthetic data), CI adds a **🤖 AI Triage** section to the job's step summary and uploads `triage.json` as the `ai-triage-<suite>-shard-<n>` artifact. For each failed test (up to 5 per shard) it gives a category, a confidence, a root-cause hypothesis, evidence and a suggested fix. It is informational only: the step is `continue-on-error`, and the job result comes from the tests alone.

### How it works

1. `scripts/ai/collect-failure-context.ts` reads `playwright-e2e/test-results/results.json` and writes one small bundle per failed test to `ai-context/`: the error and stack, the source around the failing line, the steps, the Sprint 12.1 signature and category, the ARIA snapshot the failure hook attached, and the last 10 API calls without headers.
2. `scripts/ai/triage.ts` sends each bundle with the versioned prompt in `.github/prompts/failure-triage.prompt.md` to the chosen provider, checks the answer against a schema and writes `triage.json`.

### Providers

| `AI_PROVIDER` | Where | Cost | Notes |
| :--- | :--- | :--- | :--- |
| `github-models` | CI | Free, rate-limited | Uses the job's `GITHUB_TOKEN` with `permissions: models: read`. Model from `AI_MODEL`, default `openai/gpt-4.1-mini`. |
| `ollama` | Your machine | Free | Local Ollama at `OLLAMA_URL` (default `http://localhost:11434`). Model from `AI_MODEL`, default `gemma4:e4b`. |
| `none` (default) | Anywhere | — | No model: a summary from the signature and category only. |

### Privacy rules

- Bundles never include storage state, cookies, request or response headers, `.env`, screenshots, videos or traces.
- Every string is redacted twice (Sprint 6.1 rules: bearer tokens, JWTs, password and token fields), and values of credential-like environment variables are masked, because Playwright step titles can quote typed text.
- Each bundle is cut to about 12k characters.
- CI triage runs only on DOCKER, never on STAGING, which uses real test-account secrets.
- If the model's answer is not valid, or it suggests a file outside `src/pages/**` or the failing spec, the fix is dropped and the heuristic summary is used.

### Run it locally

```bash
# 1. Run the tests; a failed run leaves playwright-e2e/test-results/results.json
cd playwright-e2e && npx playwright test --config=src/config/playwright.config.ts; cd ..

# 2. Collect the failure context
npx tsx scripts/ai/collect-failure-context.ts --results playwright-e2e/test-results/results.json

# 3a. Triage with no model
AI_PROVIDER=none npx tsx scripts/ai/triage.ts --context ai-context

# 3b. Or with a local model
ollama serve & ollama pull gemma4:e4b
AI_PROVIDER=ollama npx tsx scripts/ai/triage.ts --context ai-context
```

`triage.json` and `ai-context/` are git-ignored.

### Check that the model is reachable

GitHub Models must be enabled for the account and reachable from its runners. If triage shows `fallbackReason: github-models: GitHub Models answered with text/plain, not JSON ("OK")`, the runner got a plain answer instead of the service, and every result falls back to the heuristic. See the [triage evaluation](ai/triage_evaluation.md) for how this was found.

## Workflow 5: AI Healer in CI (Sprint 12.2)

The **AI Test Healer** workflow (`.github/workflows/healer.yml`) proposes a fix for one failing Playwright spec as a **draft PR for a person to review**. It never merges anything.

1. Open **Actions → AI Test Healer → Run workflow**, pick the branch, and give `spec_path` relative to `playwright-e2e` (for example `src/tests/ui/BookCatalog/Test_001_InitialCatalog.spec.ts`), optionally the failing `run_id`, and the provider.
2. It starts BuggyBooks on DOCKER and reruns the spec. If the spec passes, it stops with "nothing to heal". That is also what happens for an environment outage, because the healer's own stack is healthy.
3. Otherwise it collects the failure context and asks the model for a unified diff, using `.github/prompts/test-healer.prompt.md`. The diff may touch only the failing spec and existing page objects under `src/pages`, with no new, deleted or renamed files and at most 60 changed lines. Test data and config are never changed.
4. It applies the diff, runs lint and typecheck, then the spec 5 times with no retries. Only if all of that passes does it push a `healer/<spec>-<run>` branch and open a draft PR against the branch it ran on. Otherwise the attempt is uploaded as the `healer-attempt` artifact.

Opening the PR needs **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**. CI does not start on a PR opened by `GITHUB_TOKEN`, so push to the branch or re-run CI before merging.
