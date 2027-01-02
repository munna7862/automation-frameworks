# Changelog

All notable changes to the AutomationFrameworks monorepo will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.1](https://github.com/munna7862/automation-frameworks/compare/automation-frameworks-monorepo-v1.3.0...automation-frameworks-monorepo-v1.3.1) (2027-01-02)


### Bug Fixes

* place the order with Complete Payment, not Next Step ([#198](https://github.com/munna7862/automation-frameworks/issues/198)) ([a4cdbb1](https://github.com/munna7862/automation-frameworks/commit/a4cdbb1547a621476c6319bb862b39bac2dde823))

## [1.3.0](https://github.com/munna7862/automation-frameworks/compare/automation-frameworks-monorepo-v1.2.0...automation-frameworks-monorepo-v1.3.0) (2027-01-01)


### Features

* **playwright:** group test failures by cause with Triageline ([#195](https://github.com/munna7862/automation-frameworks/issues/195)) ([4ac3261](https://github.com/munna7862/automation-frameworks/commit/4ac32618d7cca625e89e24055463b038d8e64ab9))


### Bug Fixes

* **ci:** [Claude Duet] nightly perf check finds k6 data after a slow step ([#183](https://github.com/munna7862/automation-frameworks/issues/183)) ([92cd7b7](https://github.com/munna7862/automation-frameworks/commit/92cd7b76df4a9bc56bad62c346defc67aea0f88c))
* **ci:** [Claude Duet] retry the k6-operator download in the kind run ([#190](https://github.com/munna7862/automation-frameworks/issues/190)) ([1cf96ed](https://github.com/munna7862/automation-frameworks/commit/1cf96ed6d91dcab444552e3368be625223297429))
* **deps:** patch vulnerable transitive packages ([#193](https://github.com/munna7862/automation-frameworks/issues/193)) ([2d5b2b3](https://github.com/munna7862/automation-frameworks/commit/2d5b2b3bb1c5b5c94c0fbe781f0bd723ca6cd881))
* **wdio:** [Claude Duet] keep retrying payment after a stuck press ([#185](https://github.com/munna7862/automation-frameworks/issues/185)) ([b70de2d](https://github.com/munna7862/automation-frameworks/commit/b70de2d58e8e6a3c2478afb42436251ad6156ed3))

## [1.2.0](https://github.com/munna7862/automation-frameworks/compare/automation-frameworks-monorepo-v1.1.0...automation-frameworks-monorepo-v1.2.0) (2026-12-22)


### Features

* **ci:** [Claude Duet] 90-day results history retention with monthly aggregates (US-AF-1211) ([#128](https://github.com/munna7862/automation-frameworks/issues/128)) ([f19df3c](https://github.com/munna7862/automation-frameworks/commit/f19df3c61e6986dc8d5eb39222a754222c4e3940))
* **ci:** [Claude Duet] human-in-the-loop AI test healer workflow (US-AF-1223) ([#123](https://github.com/munna7862/automation-frameworks/issues/123)) ([9ba6787](https://github.com/munna7862/automation-frameworks/commit/9ba6787c51ea5e4bf236e5862329d176d7b04c1f))
* **ci:** [Claude Duet] Sprint 12.1 sticky PR results comment ([#118](https://github.com/munna7862/automation-frameworks/issues/118)) ([46b300a](https://github.com/munna7862/automation-frameworks/commit/46b300aede74e83c3e96087b883ae156c8846133))
* **governance:** [Claude Duet] parity matrix PAR-01 to PAR-12 across the three web frameworks ([#176](https://github.com/munna7862/automation-frameworks/issues/176)) ([973fe80](https://github.com/munna7862/automation-frameworks/commit/973fe808372f5e62a8c1a0ff100d0c2e20f73b35))
* **infra:** [Claude Duet] abort k6 stress runs early on error-rate failures ([#145](https://github.com/munna7862/automation-frameworks/issues/145)) ([bdb20ad](https://github.com/munna7862/automation-frameworks/commit/bdb20ad91ff57acff6af02ee71726a28f290b39b))
* **infra:** [Claude Duet] BuggyBooks Helm chart for kind with lint checks (US-AF-1231) ([#129](https://github.com/munna7862/automation-frameworks/issues/129)) ([656bc36](https://github.com/munna7862/automation-frameworks/commit/656bc365b76ac7185bb2181cb220d3a5466fcd74))
* **infra:** [Claude Duet] distributed catalog load on kind with k6-operator (US-AF-1233) ([#131](https://github.com/munna7862/automation-frameworks/issues/131)) ([77abf1d](https://github.com/munna7862/automation-frameworks/commit/77abf1de2cdb876c0e85767ccf77cf9e75e49e6b))
* **infra:** [Claude Duet] export the k6 web dashboard on every run ([#150](https://github.com/munna7862/automation-frameworks/issues/150)) ([7753b76](https://github.com/munna7862/automation-frameworks/commit/7753b76ed1211238c6bd3d1a24c7b1866486a2f1))
* **infra:** [Claude Duet] local observability stack and nightly perf snapshot ([#169](https://github.com/munna7862/automation-frameworks/issues/169)) ([df61f52](https://github.com/munna7862/automation-frameworks/commit/df61f5241e19f98b77856cda9e84ed399a9a8844))
* **infra:** [Claude Duet] nightly k6 hybrid of API load and Chrome shoppers ([#165](https://github.com/munna7862/automation-frameworks/issues/165)) ([a931766](https://github.com/munna7862/automation-frameworks/commit/a9317664cac200841071c163111bf5d5682c4b80))
* **infra:** [Claude Duet] open-model mixed workload k6 scenario ([#148](https://github.com/munna7862/automation-frameworks/issues/148)) ([356323a](https://github.com/munna7862/automation-frameworks/commit/356323a2cb3066f970fe574b528feadfad9be59d))
* **infra:** [Claude Duet] per-endpoint k6 tags and thresholds for smoke and catalog ([#144](https://github.com/munna7862/automation-frameworks/issues/144)) ([de823b3](https://github.com/munna7862/automation-frameworks/commit/de823b3d496efb768b872d62d86bcf8417da52aa))
* **infra:** [Claude Duet] per-endpoint k6 thresholds and sprint plan ticks ([#172](https://github.com/munna7862/automation-frameworks/issues/172)) ([af20b4c](https://github.com/munna7862/automation-frameworks/commit/af20b4ca0a130ef24881aadfbd28ec7a34293bca))
* **infra:** [Claude Duet] Playwright 4-shard Indexed Job on kind with merged report (US-AF-1232) ([#130](https://github.com/munna7862/automation-frameworks/issues/130)) ([0a3b757](https://github.com/munna7862/automation-frameworks/commit/0a3b757381d684c9d2c23def7a34494cacc6f3f7))
* **infra:** [Claude Duet] real 60-minute k6 endurance soak with heap sampler ([#149](https://github.com/munna7862/automation-frameworks/issues/149)) ([0e803b9](https://github.com/munna7862/automation-frameworks/commit/0e803b9b002d2e61cf1fe049620c004545ee885a))
* **infra:** [Claude Duet] server CPU and event-loop lag on the observability dashboards ([#175](https://github.com/munna7862/automation-frameworks/issues/175)) ([1194553](https://github.com/munna7862/automation-frameworks/commit/1194553ef773be34555bbc41cbcd3e27b2609a55))
* **jmeter:** [Claude Duet] fragment-based JMeter plans with Taurus SLA gate ([#166](https://github.com/munna7862/automation-frameworks/issues/166)) ([23a5e32](https://github.com/munna7862/automation-frameworks/commit/23a5e326bef6f74ecf19ae7df24544ec102b2005))
* **playwright:** [Claude Duet] Chrome viewport matrix for catalog layout ([#108](https://github.com/munna7862/automation-frameworks/issues/108)) ([5344ead](https://github.com/munna7862/automation-frameworks/commit/5344eadabb1d8e270a2dbfe567a2e7ba073bd2d6))
* **playwright:** [Claude Duet] Core Web Vitals budgets with a CDP-backed collector ([#106](https://github.com/munna7862/automation-frameworks/issues/106)) ([aef5ffb](https://github.com/munna7862/automation-frameworks/commit/aef5ffbe1229743e849111b942e617d7263822b3))
* **playwright:** [Claude Duet] keyboard-only checkout journey and trap check ([#113](https://github.com/munna7862/automation-frameworks/issues/113)) ([99c16ef](https://github.com/munna7862/automation-frameworks/commit/99c16ef0d851ddafeaed7b48a0c7530e1e160d77))
* **playwright:** [Claude Duet] WCAG 2.2 AA scans for every page and key state ([#105](https://github.com/munna7862/automation-frameworks/issues/105)) ([450f5c2](https://github.com/munna7862/automation-frameworks/commit/450f5c2b81d15e2e23c93d4779be59a93a10b3b5))
* **selenium:** [Claude Duet] Sprint 10.3 Selenium parity, parallel Mocha and Grid ([#173](https://github.com/munna7862/automation-frameworks/issues/173)) ([bba71cb](https://github.com/munna7862/automation-frameworks/commit/bba71cb2563b4bdcf8228618045a2a662f8e5664))
* **utils:** [Claude Duet] collect a redacted failure context per failed test (US-AF-1221) ([#120](https://github.com/munna7862/automation-frameworks/issues/120)) ([c625ef3](https://github.com/munna7862/automation-frameworks/commit/c625ef3ea4166c307029331597b1b5a890f3d15e))
* **utils:** [Claude Duet] pluggable AI triage summariser with a versioned prompt (US-AF-1222) ([#121](https://github.com/munna7862/automation-frameworks/issues/121)) ([3281348](https://github.com/munna7862/automation-frameworks/commit/3281348051b83055329e8701b9f00527c967d5f3))
* **utils:** [Claude Duet] Sprint 12.1 analytics KPIs and portal analytics page ([#116](https://github.com/munna7862/automation-frameworks/issues/116)) ([aea576a](https://github.com/munna7862/automation-frameworks/commit/aea576a1e325cebf672f5d5bac465e7e947f3073))
* **utils:** [Claude Duet] Sprint 12.1 results normaliser and failure classification ([#114](https://github.com/munna7862/automation-frameworks/issues/114)) ([8e47dcb](https://github.com/munna7862/automation-frameworks/commit/8e47dcbb061fd44f94d78f9639dd0ffc57921f99))
* **wdio:** [Claude Duet] Sprint 10.3 WDIO parity, Allure steps and 4 instances ([#174](https://github.com/munna7862/automation-frameworks/issues/174)) ([03dadba](https://github.com/munna7862/automation-frameworks/commit/03dadbafb85269d06da7ca487dd38162a4cb754f))


### Bug Fixes

* **ci:** [Claude Duet] keep each nightly suite's artifacts and results separate ([#117](https://github.com/munna7862/automation-frameworks/issues/117)) ([f5670cb](https://github.com/munna7862/automation-frameworks/commit/f5670cb8b0b36f86e8e033e6f481d421cd855379))
* **ci:** [Claude Duet] keep the big Allure report from losing gh-pages push races ([#119](https://github.com/munna7862/automation-frameworks/issues/119)) ([adaf874](https://github.com/munna7862/automation-frameworks/commit/adaf8743d518e076bcb44401ba0741ee97a9ed98))
* **ci:** [Claude Duet] PR results comment works when smoke and burn-in were skipped ([#127](https://github.com/munna7862/automation-frameworks/issues/127)) ([96a5290](https://github.com/munna7862/automation-frameworks/commit/96a5290656302e0d91969b217afee69956ecd240))
* **ci:** publish gh-pages reports with a rebuild-and-retry loop ([#97](https://github.com/munna7862/automation-frameworks/issues/97)) ([5105ee3](https://github.com/munna7862/automation-frameworks/commit/5105ee32395001da250e5dfa9b56507d0008d9de))
* **ci:** run WDIO on ubuntu-24.04 and stop nightly report deploys cancelling each other ([#94](https://github.com/munna7862/automation-frameworks/issues/94)) ([e91a2a9](https://github.com/munna7862/automation-frameworks/commit/e91a2a902c57b31f4f0c0546d879ef4e353cd289))
* **deps:** [Claude Duet] align @types/node with the Node 24 runtime ([#104](https://github.com/munna7862/automation-frameworks/issues/104)) ([6fbd8ff](https://github.com/munna7862/automation-frameworks/commit/6fbd8ffeff682dd479563d9c397d4ad78c2e4ab4))
* **deps:** [Claude Duet] upgrade zod to v4 and migrate env schema ([#100](https://github.com/munna7862/automation-frameworks/issues/100)) ([0c1ef00](https://github.com/munna7862/automation-frameworks/commit/0c1ef005939f66f0ba403f02560e8554ef67342e))
* **infra:** [Claude Duet] keep k6 creeping-regression history per environment ([#147](https://github.com/munna7862/automation-frameworks/issues/147)) ([c6d4620](https://github.com/munna7862/automation-frameworks/commit/c6d462043bf7ae0218055455bdfeafe2af5da6b7))
* **infra:** [Claude Duet] make the k6 auto-download work on Linux ([#155](https://github.com/munna7862/automation-frameworks/issues/155)) ([41ffbae](https://github.com/munna7862/automation-frameworks/commit/41ffbae22a8b7bf99574693fe8e276e26b123f94))
* **infra:** [Claude Duet] point baseline recalibration at k6-performance/baselines ([#153](https://github.com/munna7862/automation-frameworks/issues/153)) ([2366779](https://github.com/munna7862/automation-frameworks/commit/23667798634838f7d3042248c76de41eecda051f))
* **infra:** [Claude Duet] send bearer token in k6 e-commerce journey ([#152](https://github.com/munna7862/automation-frameworks/issues/152)) ([eddfcc5](https://github.com/munna7862/automation-frameworks/commit/eddfcc59c18af9c7b249220286b5778aea10f138))
* **jmeter:** [Claude Duet] share one BuggyBooks test session across a JMeter run ([#171](https://github.com/munna7862/automation-frameworks/issues/171)) ([d2655ef](https://github.com/munna7862/automation-frameworks/commit/d2655ef96c272e1585e9b1168c2d503a4f84ba9a))
* **playwright:** [Claude Duet] make UI_REF_02 accept the redirect that wins the race with the click ([#125](https://github.com/munna7862/automation-frameworks/issues/125)) ([8ece56a](https://github.com/munna7862/automation-frameworks/commit/8ece56a838ee86ad7e035533c3e3f117606a2c07))
* **playwright:** [Claude Duet] make WS_EVENT_02 purchase toast deterministic ([#103](https://github.com/munna7862/automation-frameworks/issues/103)) ([a10abaf](https://github.com/munna7862/automation-frameworks/commit/a10abaf37c50c2bdbf168157869effefa64a1095))
* **playwright:** [Claude Duet] platform-independent visual baselines with masks ([#112](https://github.com/munna7862/automation-frameworks/issues/112)) ([eae0983](https://github.com/munna7862/automation-frameworks/commit/eae098379e4de52bed4fe77f4016be712c64bb6f))
* **selenium:** [Claude Duet] keep Allure results in parallel Mocha mode ([#180](https://github.com/munna7862/automation-frameworks/issues/180)) ([f16bcce](https://github.com/munna7862/automation-frameworks/commit/f16bcce2d8ce49e32584a7b31161512757302741))
* **utils:** [Claude Duet] make Allure failure categories agree with the analytics ([#138](https://github.com/munna7862/automation-frameworks/issues/138)) ([def030c](https://github.com/munna7862/automation-frameworks/commit/def030cb92bef4d6c48f9a3ec50527b46337d56c))
* **wdio:** [Claude Duet] upgrade WebdriverIO to v10 and run it on ubuntu-latest ([#102](https://github.com/munna7862/automation-frameworks/issues/102)) ([89afe70](https://github.com/munna7862/automation-frameworks/commit/89afe707cfa281d9af61fc0ca407060dea06db45))
* **wdio:** [Claude Duet] wait for the wizard to settle before a payment retry ([#179](https://github.com/munna7862/automation-frameworks/issues/179)) ([ff04192](https://github.com/munna7862/automation-frameworks/commit/ff04192145a96663d3fe23486ae9f3cc124c202f))

## [1.1.0](https://github.com/munna7862/automation-frameworks/compare/automation-frameworks-monorepo-v1.0.0...automation-frameworks-monorepo-v1.1.0) (2026-10-31)


### Features

* add AI-driven UI testing documentation, DOM cleaning utility, and initial scaffold for test generation ([32b67c8](https://github.com/munna7862/automation-frameworks/commit/32b67c8d22343afcb140704c3dfa8d6b2db60f8c))
* **ai-memory:** add root AGENTS.md and repo-learnings-and-patterns skill for team-wide persistent memory ([#11](https://github.com/munna7862/automation-frameworks/issues/11)) ([26d7a57](https://github.com/munna7862/automation-frameworks/commit/26d7a572afbcba8395fd7ed72ace99109e17ffc3))
* **allure:** establish multi-framework Allure aggregation and namespaced gh-pages deployment (#US-AF-511, #US-AF-512) ([#26](https://github.com/munna7862/automation-frameworks/issues/26)) ([cc7ea97](https://github.com/munna7862/automation-frameworks/commit/cc7ea9750c79821bf16e50e8a57d59a3b2de7250))
* **checkout:** enhance checkout page with improved input locators and add shipping address handling ([e10a9cb](https://github.com/munna7862/automation-frameworks/commit/e10a9cbb72899b3ffb4cac4ec9cee201591e56f5))
* **ci:** implement unified pull request quality gate workflow (Sprint 2.3) ([#19](https://github.com/munna7862/automation-frameworks/issues/19)) ([360d24e](https://github.com/munna7862/automation-frameworks/commit/360d24e746ebf967e914ed17109fcb0ce8b2ae6f))
* **ci:** reusable workflows, composite actions, and nightly regression (Sprint 6.2) (#US-AF-621, #US-AF-622, #US-AF-623, #US-AF-624) ([#31](https://github.com/munna7862/automation-frameworks/issues/31)) ([92b392d](https://github.com/munna7862/automation-frameworks/commit/92b392dadd15caa8da8bfcf936c3b707bb6f8655))
* **ci:** Sprint 1.1 Workflow Cleanup & Extensionless File Purge ([#14](https://github.com/munna7862/automation-frameworks/issues/14)) ([d220fbc](https://github.com/munna7862/automation-frameworks/commit/d220fbc0f17eb67e27f84692f179945a7698c6bc))
* **config:** Sprint 1.2 standardized env templates and chrome visual baseline calibration ([#15](https://github.com/munna7862/automation-frameworks/issues/15)) ([05e0597](https://github.com/munna7862/automation-frameworks/commit/05e0597469f9cf836e589593d9f977a5dd39aa87))
* **docs:** author intentional bugs and chaos testing manual (sprint 2.1) ([#17](https://github.com/munna7862/automation-frameworks/issues/17)) ([1a47f7d](https://github.com/munna7862/automation-frameworks/commit/1a47f7d1be355f6def82f36df37c88e2d67edb74))
* **governance:** automated monorepo health auditing & closed-loop governance (Sprint 5.3) (#US-AF-531, #US-AF-532) ([#28](https://github.com/munna7862/automation-frameworks/issues/28)) ([1de55ad](https://github.com/munna7862/automation-frameworks/commit/1de55ad2dcead5c83f7a426f3011494141fca72a))
* **governance:** repository governance and contributor experience (Sprint 6.4) ([#39](https://github.com/munna7862/automation-frameworks/issues/39)) ([a83a980](https://github.com/munna7862/automation-frameworks/commit/a83a980061b1b9deb07cbc07af78d38e2c328f8b))
* implement AI-assisted testing framework with diagnostic failure hooks, snapshot CLI, and documentation ([1c2624d](https://github.com/munna7862/automation-frameworks/commit/1c2624d6f5244553661496c8cb7613fa68938e71))
* **infra:** dev container, task runner, and local developer experience (Sprint 7.3) ([#43](https://github.com/munna7862/automation-frameworks/issues/43)) ([12abad5](https://github.com/munna7862/automation-frameworks/commit/12abad5d99fa7965d7c9762cbbc960521e351861))
* **infra:** ephemeral BuggyBooks environment in CI (Sprint 7.1) ([#41](https://github.com/munna7862/automation-frameworks/issues/41)) ([8e95ccd](https://github.com/munna7862/automation-frameworks/commit/8e95ccd62ad1fbc7a3f101ab3ceeb4c885526f10))
* initialize playwright-utils package with base page, common utility, and logger modules ([b744113](https://github.com/munna7862/automation-frameworks/commit/b7441138c1016ec5b1abed14a71addc5872a634d))
* initialize reusable playwright-utils npm package with documentation ([c3e28d2](https://github.com/munna7862/automation-frameworks/commit/c3e28d24432cb253e145662afaad06a320854d93))
* **jmeter:** add BuggyBooks performance test suites, datasets, CI workflow, and catalog documentation ([#9](https://github.com/munna7862/automation-frameworks/issues/9)) ([1c9dca8](https://github.com/munna7862/automation-frameworks/commit/1c9dca81c639c18c6c1792339b31088a3410e684))
* **mobile:** Appium Android/iOS smoke & chaos E2E verification (Sprint 4.2) ([#24](https://github.com/munna7862/automation-frameworks/issues/24)) ([b4d913d](https://github.com/munna7862/automation-frameworks/commit/b4d913d40dfc40eeb222203888cc73ce873f5d0d))
* **mobile:** Mobile CI Pipeline & Emulator Execution Workflows (Sprint 4.3) ([#25](https://github.com/munna7862/automation-frameworks/issues/25)) ([bdc5d0b](https://github.com/munna7862/automation-frameworks/commit/bdc5d0b5798526f31c67bc6dfd95f153e2fd60a7))
* **mobile:** Sprint 4.1 Mobile Automation Monorepo Import & Scaffolding ([#23](https://github.com/munna7862/automation-frameworks/issues/23)) ([a62006f](https://github.com/munna7862/automation-frameworks/commit/a62006f37f6950f3043d31ade68ba6314dba050c))
* **monorepo:** Sprint 1.3 - Monorepo workspaces & utility package unification (#US-AF-131, #US-AF-132) ([#16](https://github.com/munna7862/automation-frameworks/issues/16)) ([563ea13](https://github.com/munna7862/automation-frameworks/commit/563ea13362f4061c3298f17ebf35f2879f76c34f))
* **parity:** Sprint 3.3 Cross-Framework Parity Assertions & Traceability Matrix Sync ([#22](https://github.com/munna7862/automation-frameworks/issues/22)) ([927ee9c](https://github.com/munna7862/automation-frameworks/commit/927ee9c0c82d0028607172cc54a79404f9ee6b52))
* **perf:** implement dual-engine performance strategy and k6 migration (#US-AF-221, #US-AF-222) ([#18](https://github.com/munna7862/automation-frameworks/issues/18)) ([197600d](https://github.com/munna7862/automation-frameworks/commit/197600d6e4f6cda74598e9281ba50f6f9340a3d3))
* **planning:** add master plan, 5 phase roadmaps, 15 sprint specs, and 6 virtual sprint team skills ([#12](https://github.com/munna7862/automation-frameworks/issues/12)) ([baf8642](https://github.com/munna7862/automation-frameworks/commit/baf864280a7137a5d242df6cc43dbfc9e175da5e))
* **planning:** enhance roadmap navigation, cross-platform link portability, and codify persistent repo learnings ([#13](https://github.com/munna7862/automation-frameworks/issues/13)) ([951ef98](https://github.com/munna7862/automation-frameworks/commit/951ef9864f42e145f79e9d2c57fc6be624ae0697))
* **playwright-e2e:** migrate complete Playwright E2E framework, workflows, and SDET skills from buggy-books ([#8](https://github.com/munna7862/automation-frameworks/issues/8)) ([642e152](https://github.com/munna7862/automation-frameworks/commit/642e152638d78231bb124ff7f6cf27cedcbd7228))
* **playwright:** complete sprint 8.2 api coverage gaps and negative test matrix ([#45](https://github.com/munna7862/automation-frameworks/issues/45)) ([265b1f7](https://github.com/munna7862/automation-frameworks/commit/265b1f73c4648633ff53fe83d7e49eb16547ee5f))
* **playwright:** OpenAPI 3.1, Schemathesis Fuzzing & Pact Contracts (Sprint 8.3) ([#46](https://github.com/munna7862/automation-frameworks/issues/46)) ([b7baeb6](https://github.com/munna7862/automation-frameworks/commit/b7baeb68053ee80b33649f805e4a44120bc352aa))
* **playwright:** typed api client layer and schema validation (Sprint 8.1) ([#44](https://github.com/munna7862/automation-frameworks/issues/44)) ([8c03fc8](https://github.com/munna7862/automation-frameworks/commit/8c03fc8795daafa9af6c8b501910f0894a5fba63))
* **playwright:** UI Determinism, Hard Wait Elimination, and Lint Enforcement (Sprint 10.1) ([#50](https://github.com/munna7862/automation-frameworks/issues/50)) ([6ec39c5](https://github.com/munna7862/automation-frameworks/commit/6ec39c5a2bccc8a3f053b21547d61aa32181e27f))
* **portal:** GitHub Pages Portal Landing Page & Executive KPI Badging (Sprint 5.2) (#US-AF-521, #US-AF-522) ([#27](https://github.com/munna7862/automation-frameworks/issues/27)) ([90edb2b](https://github.com/munna7862/automation-frameworks/commit/90edb2b07ddc0c09ddfce3e27863ff51d4653c6f))
* **security:** AppSec Security Test Suite & OWASP Mapping (Sprint 9.2) ([#49](https://github.com/munna7862/automation-frameworks/issues/49)) ([ecdf597](https://github.com/munna7862/automation-frameworks/commit/ecdf5974257242ec6b4037e6ceaff883b3180fb0))
* **security:** implement DAST pipeline with OWASP ZAP (Sprint 9.1) ([#48](https://github.com/munna7862/automation-frameworks/issues/48)) ([379af39](https://github.com/munna7862/automation-frameworks/commit/379af393c74cee96d3902c9da2d48364b74edef0))
* **security:** supply-chain and repository security controls (Sprint 6.3) ([#32](https://github.com/munna7862/automation-frameworks/issues/32)) ([fd57622](https://github.com/munna7862/automation-frameworks/commit/fd57622d16408245b69a27e3043e4faf91c615a1))
* **selenium:** Sprint 3.1 BuggyBooks Selenium Page Objects & Auth/Catalog Smoke ([#20](https://github.com/munna7862/automation-frameworks/issues/20)) ([5e67c08](https://github.com/munna7862/automation-frameworks/commit/5e67c08c1c3ce118d18d7f1a4c4a980efdaff693))
* **test-data:** shared test data engineering, seeders, and typed configuration (Sprint 7.2) ([#42](https://github.com/munna7862/automation-frameworks/issues/42)) ([84938dc](https://github.com/munna7862/automation-frameworks/commit/84938dcd467c5c4bfce40ceab3799ac895fa2601))
* **wdio:** Sprint 3.2 BuggyBooks WDIO Page Objects & Cart/Checkout Flows ([#21](https://github.com/munna7862/automation-frameworks/issues/21)) ([b07c460](https://github.com/munna7862/automation-frameworks/commit/b07c460630ccdf199a3f97baef357fc7dc1a4e1f))


### Bug Fixes

* **catalog:** update eleBooksCount locator to use CSS class selector ([d54ee67](https://github.com/munna7862/automation-frameworks/commit/d54ee67bc6f76affa3cc555af233a8f7b22da3eb))
* **ci:** add concurrency controls to CI workflows missing them ([#75](https://github.com/munna7862/automation-frameworks/issues/75)) ([23ef076](https://github.com/munna7862/automation-frameworks/commit/23ef076514ed3aa5692af2a9eed98afc0b96ea48))
* **ci:** exclude release-please CHANGELOGs from Prettier check ([#82](https://github.com/munna7862/automation-frameworks/issues/82)) ([0b082f6](https://github.com/munna7862/automation-frameworks/commit/0b082f602e287ff39c68cc05cf4154589b9fa637))
* **ci:** quarantine Mobile Appium nightly run, no app ever existed ([#77](https://github.com/munna7862/automation-frameworks/issues/77)) ([9416db1](https://github.com/munna7862/automation-frameworks/commit/9416db1cebe127e6bf1d432d8369b16b6bb150cc))
* **ci:** skip commitlint for Dependabot commits ([#58](https://github.com/munna7862/automation-frameworks/issues/58)) ([5b54a1c](https://github.com/munna7862/automation-frameworks/commit/5b54a1c6e823c2b35977832a5f7bcc9c2399a7aa))
* **ci:** stop shard self-cancellation and repair false-failing nightly tests ([#81](https://github.com/munna7862/automation-frameworks/issues/81)) ([58bbaf6](https://github.com/munna7862/automation-frameworks/commit/58bbaf69ea3e002a25ad8e3c19f036ee858dd67e))
* **ci:** trustworthy pipelines, secret redaction, and outcome gating (Sprint 6.1) ([#30](https://github.com/munna7862/automation-frameworks/issues/30)) ([33e22c3](https://github.com/munna7862/automation-frameworks/commit/33e22c32dec5c6fee1629c374d4365f8e0625480))
* **deps:** remove invalid brace-expansion root override to resolve appium crash ([#73](https://github.com/munna7862/automation-frameworks/issues/73)) ([a8941c3](https://github.com/munna7862/automation-frameworks/commit/a8941c37e8420ccc4dc2315067337fa8a83bbdb7))
* **e2e:** fix import compile errors and checkout confirmation failures ([#7](https://github.com/munna7862/automation-frameworks/issues/7)) ([ba46210](https://github.com/munna7862/automation-frameworks/commit/ba4621056af080c2747e315dbbe3b915883931c9))
* **playwright:** isolate execution to chrome browser UI and API suites only ([#10](https://github.com/munna7862/automation-frameworks/issues/10)) ([ac02fd4](https://github.com/munna7862/automation-frameworks/commit/ac02fd463a8666634ea195182810a956fb6b4db5))
* **security:** anchor ZAP SARIF findings to repo files for code scanning ([#69](https://github.com/munna7862/automation-frameworks/issues/69)) ([cfa1a0e](https://github.com/munna7862/automation-frameworks/commit/cfa1a0e2db3ddb399de021434804939cee1eda49))
* **security:** filter ignored rules in zap-to-sarif converter ([#71](https://github.com/munna7862/automation-frameworks/issues/71)) ([9306a0f](https://github.com/munna7862/automation-frameworks/commit/9306a0fde372c51e33cf7e2bb0906a65970cb979))
* **security:** ignore non-actionable ZAP API scan findings ([#74](https://github.com/munna7862/automation-frameworks/issues/74)) ([f0b0cac](https://github.com/munna7862/automation-frameworks/commit/f0b0cac1e11048f4603e23700f8c8866ef0ace19))
* **security:** remediate dependabot, template injection, and SAST races ([#64](https://github.com/munna7862/automation-frameworks/issues/64)) ([d954fbf](https://github.com/munna7862/automation-frameworks/commit/d954fbfe115727f85b53b7b389a14b5d5a62f6a5))
* **security:** remediate undici cves, zizmor lints, and osv policies ([#70](https://github.com/munna7862/automation-frameworks/issues/70)) ([63e4f43](https://github.com/munna7862/automation-frameworks/commit/63e4f439e6f7249adb9520b2759dc75b70443321))
* **security:** run ZAP API active scan against local Docker instead of Render staging ([#72](https://github.com/munna7862/automation-frameworks/issues/72)) ([13c875d](https://github.com/munna7862/automation-frameworks/commit/13c875dcf7593a991aa3ef14375f1a6c864ed3e4))
* **tests:** update card numbers in test data for consistency with checkout implementation ([e10a9cb](https://github.com/munna7862/automation-frameworks/commit/e10a9cbb72899b3ffb4cac4ec9cee201591e56f5))
* **wdio:** read checkout summary before the Next click places the order ([#83](https://github.com/munna7862/automation-frameworks/issues/83)) ([3b3274d](https://github.com/munna7862/automation-frameworks/commit/3b3274d9b85aba1bd08eea1e71ace5059082aee3))

## [1.0.0] - 2026-10-05

### Added

- Monorepo foundations across Playwright, Selenium, WebdriverIO, Appium, JMeter, and k6.
- Comprehensive CI/CD integrity, reusable workflows, and security scanning (Phase 6).
