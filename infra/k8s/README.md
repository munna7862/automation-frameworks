# Kubernetes (kind + Helm)

Sprint 12.3 runs BuggyBooks and the test suites inside a Kubernetes cluster at no cost, using
[kind](https://kind.sigs.k8s.io/) on a GitHub-hosted runner. This folder holds the cluster config,
the Helm chart, the Playwright shard Job and the k6-operator TestRun.

| Path                          | What it is                                                                                |
| :---------------------------- | :---------------------------------------------------------------------------------------- |
| `kind-config.yaml`            | One control-plane node                                                                    |
| `charts/buggybooks/`          | Backend and frontend Deployments and Services, the backend ConfigMap and the JWT Secret   |
| `jobs/playwright-shards.yaml` | The Playwright regression as a 4-pod Indexed Job                                          |
| `../images/test-runner/`      | The test-runner image (Playwright base image, Google Chrome, the repo) and its port proxy |

## Try it locally

```bash
mkdir -p /tmp/k8s-results
kind create cluster --name buggybooks --config infra/k8s/kind-config.yaml
helm upgrade --install buggybooks infra/k8s/charts/buggybooks --wait
kubectl get pods
kubectl port-forward svc/buggybooks-backend 4000:4000   # then open http://localhost:4000/api/health
kind delete cluster --name buggybooks
```

## Playwright shards in the cluster

`.github/workflows/k8s-e2e.yml` (weekly, on demand, and on PRs that change these files) does the
whole run:

1. Creates the kind cluster with `/tmp/k8s-results` on the runner mounted as `/results` on the node.
2. Installs one release per shard, `buggybooks-0` to `buggybooks-3`, so shards never share state.
3. Builds `af-test-runner:local` and loads it into kind (no registry push).
4. Applies `jobs/playwright-shards.yaml`. Each pod runs shard `JOB_COMPLETION_INDEX + 1` of 4.
   A sidecar forwards the pod's `localhost:4000` and `localhost:5173` to its own release, so the
   suite runs unchanged in DOCKER mode and the published `ci-localhost` frontend works as it is.
5. Merges the four blob reports into one HTML report (artifact `k8s-e2e-report`) and writes a
   Step Summary with per-shard exit codes and pass, fail, flaky and skipped counts. The job fails
   if a shard left no result or the merged report has unexpected failures, and dumps pods,
   events and logs when anything fails.

6. Installs k6-operator (pinned release bundle, checksum verified) and a separate `buggybooks`
   release, packs `k6-performance/scenarios/catalog-load.js` with its imports into one
   `k6 archive`, stores it in the ConfigMap `k6-catalog-load`, and applies the TestRun. Three
   runner pods share the scenario's 50 VUs. The step fails if the TestRun doesn't reach
   `finished`; a crossed threshold (runner exit code 99) is a warning, because a shared 4-CPU
   runner is no benchmark.

Locally, after the steps under "Try it locally" with four releases:

```bash
docker build -t af-test-runner:local -f infra/images/test-runner/Dockerfile .
kind load docker-image af-test-runner:local --name buggybooks
kubectl apply -f infra/k8s/jobs/playwright-shards.yaml
```

## Values worth knowing

- **Service names** are `<release>-backend` and `<release>-frontend`. Install the release as
  `buggybooks` and pods in the cluster reach the app at `http://buggybooks-backend:4000` and
  `http://buggybooks-frontend`.
- **Frontend image tag** defaults to `k8s`. The frontend bakes its API URL at build time, so the
  in-cluster tag has to be built with `VITE_API_URL=http://buggybooks-backend:4000/api`. That
  build belongs to the BuggyBooks repository's publish workflow. Until it exists, use
  `--set frontend.image.tag=ci-localhost` and port-forward the backend to `localhost:4000`. The
  shard Job doesn't need the `k8s` tag at all, because its sidecar makes `localhost:4000` the
  shard's own backend.
- **JWT secret**: by default the chart creates a Secret with a synthetic value meant only for
  local kind clusters. In CI pass a value from a GitHub secret with
  `--set-string jwt.secret=...`, or point `jwt.existingSecret` at a Secret you created. The chart
  refuses to render with neither.
- **Resources** are small (100m CPU, 128Mi requests) so both pods fit on a free runner.

## Checks

`.github/workflows/k8s-lint.yml` runs on every PR that touches `infra/k8s/**`: `helm lint --strict`,
`helm template | kubeconform -strict`, and checks for the service names, health probes and Secret
handling.
