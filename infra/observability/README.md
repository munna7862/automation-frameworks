# Observability Stack (Sprint 11.3)

A free, self-hosted stack that puts k6 runs, JMeter runs and BuggyBooks server metrics on one timeline. Local use and the nightly CI snapshot only; nothing here is hosted.

| Service       | Port (127.0.0.1) | Image                                      | Role                                                                          |
| :------------ | :--------------- | :----------------------------------------- | :---------------------------------------------------------------------------- |
| Prometheus    | 9090             | `prom/prometheus:v3.17.0`                  | Remote-write receiver for k6; scrapes the backend through json-exporter       |
| json-exporter | 7979             | `prometheuscommunity/json-exporter:v0.8.0` | Turns `GET /api/metrics` and `GET /api/health` (JSON) into Prometheus metrics |
| InfluxDB v2   | 8086             | `influxdb:2.10.3`                          | JMeter Backend Listener target (org `buggybooks`, bucket `jmeter`)            |
| Grafana       | 3000             | `grafana/grafana:13.4.0`                   | Three dashboards provisioned from files; anonymous read-only viewer           |

Every port is bound to `127.0.0.1`, which is why Grafana's anonymous viewer is acceptable. Credentials (`GRAFANA_USER`, `GRAFANA_PASSWORD`, `INFLUX_USER`, `INFLUX_PASSWORD`, `INFLUX_TOKEN`) come from the environment, with local-only defaults; nothing secret is committed.

## Run it

```bash
docker compose -f infra/docker-compose.test.yml up -d --wait   # BuggyBooks on :4000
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

- **k6 Load Overview** (`bb-k6-load`): VUs, requests/s, p95 and failure rate per endpoint, dropped iterations, and a **correlation row**: k6 p95 for `GET /api/books` next to the backend's heap on one timeline.
- **JMeter Overview** (`bb-jmeter`): samples, errors, p95 and average per transaction (Flux queries on the `jmeter` measurement).
- **BuggyBooks Server** (`bb-server`): scrape status, uptime, heap used and total, RSS, external memory, plus request rate, p95 and error rate per route as measured by k6.

## Which backend metrics path is active

The **json-exporter fallback** is active. BuggyBooks lives in a separate repository, and adding `prom-client` there (the preferred path) is a change to that app, not to this test repo. `GET /api/metrics` reports uptime and Node.js memory, and a second json-exporter module (`buggybooks_health`) reads process CPU, event-loop lag and active handles from `GET /api/health`. The server dashboard therefore has CPU, heap, RSS and event-loop lag, but no server-side latency per route. Request rate and latency per route come from k6 instead, and the correlation row pairs client latency with server heap and event-loop lag. When `prom-client` lands in BuggyBooks with `GET /api/metrics/prometheus`, add a scrape job for it and switch the correlation panel to the server histogram.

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
