# Cloud-Native Test Execution on Kubernetes (kind)

**Navigation**: [🗺️ Master Planning Hub](../../planning/README.md) | [🔁 CI Pipeline Map](ci_pipeline_map.md) | [📊 Reporting Architecture](reporting_architecture.md) | [Sprint 12.3 Plan](../../planning/Sprints/sprint_12_3_free_cloud_native_execution_platform.md)

---

## 1. Why this exists

The project has no cloud subscription, but Kubernetes is where test platforms run in most companies. Sprint 12.3 shows the same patterns at no cost: a real Kubernetes cluster ([kind](https://kind.sigs.k8s.io/)) inside a free GitHub-hosted runner, BuggyBooks deployed by Helm, the Playwright regression as a horizontally scaled Kubernetes Job, and distributed load from k6-operator. Everything here moves to a managed cluster (AKS, EKS or GKE) with the changes listed in section 5.

The Docker Compose path (`ENV=DOCKER`) stays the main CI path. The cluster run is weekly and on demand, because it takes a whole runner for about 10 minutes.

## 2. What runs where

```mermaid
graph TD
    subgraph Runner[GitHub-hosted runner, ubuntu-latest, 4 vCPU]
        WF[k8s-e2e.yml]
        Results[/tmp/k8s-results/]
        Merge[playwright merge-reports]
        subgraph Kind[kind node container: one Kubernetes node]
            subgraph Default[namespace default]
                R0[buggybooks-0<br/>backend + frontend]
                R1[buggybooks-1]
                R2[buggybooks-2]
                R3[buggybooks-3]
                RL[buggybooks<br/>backend only, for load]
                J0[shard pod 1<br/>port-proxy sidecar + Playwright]
                J1[shard pod 2]
                J2[shard pod 3]
                J3[shard pod 4]
                K6[3 k6 runner pods]
            end
            subgraph Op[namespace k6-operator-system]
                Ctl[k6-operator controller]
            end
        end
    end

    WF -->|helm upgrade --install x5| Default
    WF -->|kind load docker-image| J0
    J0 -->|localhost:4000 / :5173| R0
    J1 --> R1
    J2 --> R2
    J3 --> R3
    Ctl -->|creates| K6
    K6 -->|catalog-load.js| RL
    J0 -->|hostPath /results| Results
    Results --> Merge
```

| Step | What happens | Where it lives |
| :--- | :--- | :--- |
| Cluster | One-node kind cluster; the runner's `/tmp/k8s-results` is mounted on the node as `/results` | `infra/k8s/kind-config.yaml` |
| App | One Helm release per shard (`buggybooks-0` to `-3`) plus `buggybooks` for load, from the GHCR images | `infra/k8s/charts/buggybooks` |
| Test image | Playwright base image, Google Chrome, the repo and its dependencies; built on the runner and loaded into kind, never pushed | `infra/images/test-runner/Dockerfile` |
| UI and API tests | Indexed Job, 4 completions run in parallel; pod `i` runs shard `i + 1` of 4 | `infra/k8s/jobs/playwright-shards.yaml` |
| Reports | Each pod writes its blob report to `/results/shard-N`; the runner merges them into one HTML report and a Step Summary | `.github/workflows/k8s-e2e.yml` |
| Load | k6-operator `TestRun` splits `catalog-load.js` across 3 runner pods | `infra/k8s/k6/testrun-catalog.yaml` |
| Checks on every PR that touches `infra/k8s/**` | `helm lint --strict`, `helm template` and the manifests through `kubeconform -strict` | `.github/workflows/k8s-lint.yml` |

## 3. Design decisions

- **One release per shard.** The DOCKER nightly gives each shard its own containers so carts, orders and chaos settings never leak between shards. The cluster keeps that rule with four small releases instead of one shared backend.
- **A port-proxy sidecar instead of new URLs.** The suite's DOCKER mode expects the app on `localhost:5173` and the API on `localhost:4000`, and the published `ci-localhost` frontend calls the API at `localhost:4000` from the browser. A native sidecar (`initContainers` with `restartPolicy: Always`) in each shard pod forwards both ports to that shard's release. The tests run unchanged, and no new frontend image is needed. The sidecar is 50 lines of plain Node in the test image, so there is no extra image to trust.
- **Results through a mount, not `kubectl cp`.** Pods that have finished can't be copied from. kind's `extraMounts` makes a runner folder visible on the node, and pods write to it through a `hostPath`.
- **The test container always exits 0** and records the real exit code. A failing shard would otherwise end the Job early and lose the other shards' reports. The workflow fails afterwards if a shard left no result or the merged report has unexpected failures.
- **k6 scripts as a `k6 archive`.** The archive packs the scenario with the `config/` and `utils/` files it imports into one tar that fits in a ConfigMap, so the scenarios need no bundler and no changes.
- **k6 thresholds are reported, not enforced, in the cluster.** Three runners, 50 VUs and a cluster on one shared 4-CPU runner measure the runner, not BuggyBooks. The drift gate in `k6-performance.yaml` stays the performance gate; this run proves that distributed execution works.
- **Everything pinned.** Actions by commit SHA, Helm by version, kubeconform and the k6-operator bundle by SHA-256, the k6 runner image by version. Each release's JWT secret is random per run and never stored.

## 4. Resources

| Pod | CPU request | Memory request / limit | Count |
| :--- | ---: | ---: | ---: |
| BuggyBooks backend | 100m | 128Mi / 256Mi | 5 |
| BuggyBooks frontend | 100m | 128Mi / 128Mi | 4 |
| Playwright shard (2 workers) | 500m | 1Gi / 3Gi | 4 |
| Port-proxy sidecar | 50m | 64Mi / 128Mi | 4 |
| k6 runner | 200m | 128Mi / 512Mi | 3 |

During the shard stage the requests add up to about 3.1 CPU on a 4-vCPU runner (the kind control plane takes the rest). That is why each shard runs 2 workers, and why the k6 stage (another 0.6 CPU) starts only after the shards finish.

## 5. Moving to a managed cluster

| Here (kind) | On AKS, EKS or GKE |
| :--- | :--- |
| `kind load docker-image af-test-runner:local` | Push the test-runner image to GHCR or the cloud registry and set `imagePullPolicy: IfNotPresent` |
| `hostPath` on a kind mount | A `ReadWriteMany` volume (Azure Files, EFS, Filestore) or an upload step to object storage at the end of each pod |
| Random JWT secret per run | A secret from the cloud key vault through the Secrets Store CSI driver, referenced with `jwt.existingSecret` |
| One node, 4 vCPU | A node pool sized for the shard count; raise `completions` and `parallelism` together |
| `kubectl` with kind's kubeconfig | OIDC from GitHub Actions to the cloud (no long-lived keys) |
| k6 thresholds as warnings | Dedicated load nodes, thresholds enforced, results to Prometheus or Grafana Cloud k6 |

The Helm chart, the Job and the TestRun stay the same.

## 6. Running it

- In CI: **Actions → Cloud-Native E2E (kind) → Run workflow**, or wait for Saturday's 05:00 UTC run. PRs that change the test image, the Job, the TestRun, the kind config or the workflow run it too.
- Locally: see [`infra/k8s/README.md`](../../infra/k8s/README.md).
