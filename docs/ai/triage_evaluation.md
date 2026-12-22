# AI Triage & Healer Evaluation (US-AF-1224)

**Date**: 2026-12-15 · **Main at**: `9ba6787` · **Sprint**: [12.2](../../planning/Sprints/sprint_12_2_ai_assisted_triage_and_self_healing_loop.md)

## Summary

- **Rule-based triage** (`AI_PROVIDER=none`) put **4 of the 5 seeds that failed** in the right category. It got the stale test data wrong: an `expect(received)` mismatch always reads as a product defect to the rules.
- **GitHub Models could not be measured.** From this repository's Actions runners, every request to `models.github.ai` (inference and catalog alike) answered `HTTP 200`, `text/plain`, body `OK`, and `models.inference.ai.azure.com` did not resolve. Triage and the healer fell back as designed: no crash, the heuristic result kept, the reason recorded in `fallbackReason`.
- **Healer**: it reproduced the 4 code-level failures and correctly found **nothing to heal** for the API outage (the spec passes on a healthy stack). With no model reachable it proposed no patch, so **no draft PR was opened** and the "Allow GitHub Actions to create and approve pull requests" setting is still untested.
- **The removed wait did not fail** in 3 runs on the local DOCKER stack. A missing wait is a latent flake there; the PR gate's 5x burn-in is the tool that catches it, not a single triage run.

## Method

Seeds lived on the throwaway branch `claude/eval-seeded-failures` (never merged; set for deletion on Dec 22, 2026, last commit `786ec823217b9135fff0934f7403b2d7acbb7a6b`), as one patch per seed under `eval/seeds/`. Its workflow runs one matrix job per seed on a clean checkout with **only that seed applied**, so a seed in a shared page object cannot break another seed's spec (the first round, with all seeds applied together, showed exactly that: the search-input seed broke the a11y spec too). Each job runs the spec with `--retries=0`, collects the failure context, and triages with both `none` and `github-models`.

The healer (`healer.yml`) was dispatched once per spec on the same branch with `provider=github-models`.

## Results

| Seed | Spec | Truth | Failed? | Rule-based category | Right? | Healer |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| S1 locator break (profile info) | `Profile/Test_006` | test-defect | 1 test | test-defect (locator) | ✅ | Reproduced; no patch (model unreachable) |
| S2 locator break (search input) | `BookCatalog/Test_002` | test-defect | 2 tests | test-defect (locator) | ✅ | Reproduced; no patch (model unreachable) |
| S3 removed wait (pagination) | `BookCatalog/Test_001` | test-defect | No | n/a | n/a | Passed, nothing to heal |
| S4 stale test data (price) | `Checkout/Test_001` | test-defect | 1 test | product-defect | ❌ | Reproduced; no patch (model unreachable) |
| S5 API outage (wrong port) | `api/BookCatalog/Test_001` | environment | 12 tests | environment | ✅ | Passed on a healthy stack, nothing to heal ✅ |
| S6 product bug (contrast) | `A11y/Test_013` | product-defect | 2 tests | product-defect | ✅ | Reproduced; no patch (model unreachable) |

- **Category accuracy (rule-based)**: 4/5 seeds, 10/11 collected failure contexts (S5 captured 5 of its 12 failures, the collector's cap).
- **Category accuracy (GitHub Models)**: not measured, 0 model answers.
- **Healer success rate**: 0/4 patches; the cause is the network, not the guardrails. S5 shows the reproduce-first step working: an environment problem never reaches the model.

S6 is a real BuggyBooks defect (the catalog author line's contrast), made to fail by taking it off `src/config/a11y-known-defects.json`. The plan's "intentional bug" category is reserved for tests marked `intentional-bug` or `test.fail()`, which never fail a run, so a real product defect was the more useful seed.

## What this means

1. Before relying on model triage in CI, someone has to confirm that GitHub Models is enabled for the account and reachable from its runners. The probe that showed the `OK` answer is the `eval-models-probe` workflow in this branch's history; any `curl` to `https://models.github.ai/catalog/models` with `models: read` shows the same.
2. Since then, triage names this case plainly ("answered with text/plain, not JSON ("OK"). The runner may not be able to reach the service.") instead of a JSON parse error.
3. The rule-based fallback is useful on its own for locators, timeouts, outages and real assertion failures. Stale test data is where it is weakest, which is exactly where the model is meant to add value.

## How to repeat it

Recreate the seed branch first if it is gone: `git push origin 786ec823217b9135fff0934f7403b2d7acbb7a6b:refs/heads/claude/eval-seeded-failures` from a clone that still has the commit. GitHub Models was retired on July 30, 2026, so only `provider=none` (rule-based) or `ollama` can run now.

```bash
git switch claude/eval-seeded-failures   # throwaway; do not merge
gh workflow run eval-seeded-failures.yml --ref claude/eval-seeded-failures
# Healer, one spec at a time:
gh workflow run healer.yml --ref claude/eval-seeded-failures \
  -f spec_path=src/tests/ui/Profile/Test_006_ProfileSummaryAndOrderHistory.spec.ts -f provider=github-models
```

With a local model instead: apply one seed (`git apply eval/seeds/<seed>.patch`), run the spec, then follow "Run it locally" in the [AI Testing User Guide](../AI_TESTING_USER_GUIDE.md#workflow-4-ai-triage-of-failed-ci-runs-sprint-122) with `AI_PROVIDER=ollama`.
