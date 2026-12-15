# Kubernetes (kind + Helm)

Sprint 12.3 runs BuggyBooks and the test suites inside a Kubernetes cluster at no cost, using
[kind](https://kind.sigs.k8s.io/) on a GitHub-hosted runner. This folder holds the cluster config
and the Helm chart; the shard Job, the k6-operator TestRun and the `k8s-e2e.yml` workflow come in
the next stories.

| Path                 | What it is                                                                              |
| :------------------- | :-------------------------------------------------------------------------------------- |
| `kind-config.yaml`   | One control-plane node                                                                  |
| `charts/buggybooks/` | Backend and frontend Deployments and Services, the backend ConfigMap and the JWT Secret |

## Try it locally

```bash
kind create cluster --name buggybooks --config infra/k8s/kind-config.yaml
helm upgrade --install buggybooks infra/k8s/charts/buggybooks --wait
kubectl get pods
kubectl port-forward svc/buggybooks-backend 4000:4000   # then open http://localhost:4000/api/health
kind delete cluster --name buggybooks
```

## Values worth knowing

- **Service names** are `<release>-backend` and `<release>-frontend`. Install the release as
  `buggybooks` and pods in the cluster reach the app at `http://buggybooks-backend:4000` and
  `http://buggybooks-frontend`.
- **Frontend image tag** defaults to `k8s`. The frontend bakes its API URL at build time, so the
  in-cluster tag has to be built with `VITE_API_URL=http://buggybooks-backend:4000/api`. That
  build belongs to the BuggyBooks repository's publish workflow. Until it exists, use
  `--set frontend.image.tag=ci-localhost` and port-forward the backend to `localhost:4000`.
- **JWT secret**: by default the chart creates a Secret with a synthetic value meant only for
  local kind clusters. In CI pass a value from a GitHub secret with
  `--set-string jwt.secret=...`, or point `jwt.existingSecret` at a Secret you created. The chart
  refuses to render with neither.
- **Resources** are small (100m CPU, 128Mi requests) so both pods fit on a free runner.

## Checks

`.github/workflows/k8s-lint.yml` runs on every PR that touches `infra/k8s/**`: `helm lint --strict`,
`helm template | kubeconform -strict`, and checks for the service names, health probes and Secret
handling.
