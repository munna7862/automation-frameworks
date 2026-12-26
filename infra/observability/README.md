# Observability Stack (Sprint 11.3)

A free, self-hosted stack that puts k6 runs, JMeter runs and BuggyBooks server metrics on one timeline. Local use and the nightly CI snapshot only; nothing here is hosted.

| Service       | Port (127.0.0.1) | Image                                      | Role                                                                          |
| :------------ | :--------------- | :----------------------------------------- | :---------------------------------------------------------------------------- |
| Prometheus    | 9090             | `prom/prometheus:v3.17.0`                  | Remote-write receiver for k6; scrapes server histograms and json-exporter     |
| json-exporter | 7979             | `prometheuscommunity/json-exporter:v0.8.0` | Turns `GET /api/metrics` and `GET /api/health` (JSON) into Prometheus metrics |
| InfluxDB v2   | 8086             | `influxdb:2.10.3`                          | JMeter Backend Listener target (org `buggybooks`, bucket `jmeter`)            |
| Grafana       | 3000             | `grafana/grafana:13.4.0`                   | Three dashboards provisioned from files; anonymous read-only viewer           |

Every port is bound to `127.0.0.1`, which is why Grafana's anonymous viewer is acceptable. Credentials (`GRAFANA_USER`, `GRAFANA_PASSWORD`, `INFLUX_USER`, `INFLUX_PASSWORD`, `INFLUX_TOKEN`) come from the environment, with local-only defaults; nothing secret is committed.

## Run it

```bash
BB_METRICS=1 BUGGYBOOKS_TAG=sha-c76c02c docker compose -f infra/docker-compose.test.yml up -d --wait
npm run obs:up                                                  # this stack
npm run perf:smoke:obs                                          # k6 smoke with remote-write, testid=local-smoke
# open http://localhost:3000 → BuggyBooks Performance → k6 Load Overview
npm run obs:down
```

Any k6 scenario can push its metrics:

```bash
cd k6-performance
K6_PROMETHEUS_RW_SERVER_URL=http://localhost:9090/api/v1/write K6_PROMETHEUS_RW_TREND_STATS='p(95),p(99),avg' \
  node scripts/run-k6.js scenarios/catalog-load.js --out experimental-prometheus-rw --tag testid=my-run
```

Pick the run on the dashboard with the **Test run** (`testid`) and **Scenario** variables.

JMeter sends to InfluxDB through a Backend Listener that is **disabled** in the committed plans, so a run without this stack never tries to reach it. Taurus switches it on with an extra config file:

```bash
bzt jmeter/taurus/catalog-load.yml jmeter/taurus/with-influx.yml \
  -o modules.jmeter.properties.includecontroller.prefix="$PWD/jmeter/Tests/"
```

## Dashboards (`grafana/dashboards/`, fixed uids)

- **k6 Load Overview** (`bb-k6-load`): VUs, requests/s, p95 and failure rate per endpoint, dropped iterations, and a **correlation row**: k6 and server p95 for `GET /api/books` alongside heap and event-loop lag.
- **JMeter Overview** (`bb-jmeter`): samples, errors, p95 and average per transaction (Flux queries on the `jmeter` measurement).
- **BuggyBooks Server** (`bb-server`): scrape status, uptime, heap used and total, RSS, external memory, plus request rate, p95 and error rate per route from the backend histogram.

## Which backend metrics path is active

[BuggyBooks #117](https://github.com/munna7862/buggy-books/pull/117) adds an opt-in listener. Only the observability run enables it. Prometheus joins the test network (`infra_default`, override with `BUGGYBOOKS_NETWORK`) and scrapes `backend:9464/api/metrics/prometheus`. Keep this port unpublished and use a disposable backend. Stop the observability stack before the test stack. The json-exporter jobs still read memory and uptime from `/api/metrics` and CPU, handles and event-loop lag from `/api/health`.

The server panels use 30-second histogram rates. The error fraction covers completed 4xx and 5xx responses. For correlation, set the time picker to the catalog run. Run and scenario filters apply only to k6. Server p95 includes all GETs to the route, including searches that k6 labels separately. The histogram estimate and k6 trend use different windows and populations. Do not subtract their percentiles to estimate network time.

To verify a catalog run, record Unix seconds with `date +%s` immediately before and after the catalog command above. From the repository root run `node infra/observability/check-correlation.mjs my-run START END` with those numbers. Use a unique testid per run. The check reads the provisioned Grafana targets and queries Prometheus at five-second intervals inside that fixed window. It requires at least two timestamps with positive client p95, server p95 and heap, even when checked much later.

## Nightly snapshot (`.github/workflows/observability.yml`)

Every night at 03:00 UTC the workflow starts BuggyBooks and this stack, runs the k6 catalog load and the mixed workload with remote-write (`testid=nightly-<run id>`), checks that Prometheus holds k6 and backend series and that all three dashboards are provisioned, and archives a **Prometheus TSDB snapshot** as the `observability-snapshot` artifact. It then appends the runs to the published history and refreshes the trend page at `AutomationReports/perf/` on the portal.

The snapshot replaces rendered PNG panels: the Grafana image renderer adds a large headless-browser container to every run, while a snapshot keeps every series and can be explored in full. To replay one:

```bash
mkdir -p /tmp/replay && tar -xzf prometheus-tsdb-<testid>.tar.gz -C /tmp/replay
docker run --rm -p 127.0.0.1:9091:9090 -v /tmp/replay/tsdb-snapshot:/prometheus prom/prometheus:v3.17.0 \
  --config.file=/etc/prometheus/prometheus.yml --storage.tsdb.path=/prometheus
```

A manual run can add the breakpoint ramp (`breakpoint=true`); its numbers feed `docs/performance/slo_and_capacity_model.md`.

## Tracing

Distributed tracing (Jaeger + OpenTelemetry in BuggyBooks) is a stretch goal in the sprint and needs a change to the app, so it isn't part of this stack.

## Optional local tracing (US-AF-1135)

This standalone Compose project pairs [BuggyBooks #118](https://github.com/munna7862/buggy-books/pull/118)
(`sha-62090a2`) with Jaeger 2.23.0. It runs only when selected. The normal performance stack and
test scenarios do not send traces. Use Docker Compose v2, Node 22+ and k6 1.4.2 on PATH.

```bash
docker compose -f infra/observability/tracing/compose.yaml --profile tracing up -d
npm run obs:trace
# Open the printed Jaeger link while this project is running.
docker compose -f infra/observability/tracing/compose.yaml --profile tracing down
```

The backend (14000) and Jaeger UI (16686) are bound to loopback. OTLP (4318) stays on
the dedicated Compose bridge. The collector keeps at most 100 traces in memory. Use synthetic
traffic only. The isolated backend uses a disposable test signing value.

The probe generates a random trace ID and parent ID, sends one sampled catalog GET
through k6 without redirects and polls Jaeger for that exact trace. It checks service,
operation, parent, status and the allowed attributes. Query, baggage and tracestate
markers must be absent. The printed duration is server handler time. k6 sends the
parent context without exporting a client span, so Jaeger can warn that clock skew
cannot be adjusted. This covers the k6 path. Playwright is unchanged.

The optional tracing workflow runs on changes to the tracing profile or its own
workflow and on manual dispatch. Hosted links are runner-local and expire on teardown.
