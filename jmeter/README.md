# JMeter Performance Testing

Apache JMeter load and stress plans for the **BuggyBooks** API, built from shared fragments, driven entirely by properties and gated in CI by Taurus pass/fail criteria (Sprint 11.2).

---

## Layout

```
jmeter/
├── Tests/                              # Runnable plans (one Thread Group each, plus setUp/tearDown)
│   ├── BuggyBooks_Catalog_Load.jmx     # Anonymous list, search, detail
│   ├── BuggyBooks_Auth_Stress.jmx      # Register, sign in, read profile
│   ├── BuggyBooks_Ecommerce_Journey.jmx# Sign up once, browse, detail, add to cart, view cart, check out
│   └── BuggyBooks_Inventory_Stress.jmx # Inventory report under contention
├── Fragments/                          # Test Fragments pulled in by Include Controllers
│   ├── Fragment_Register.jmx           # POST /api/register (unique synthetic user → ${username})
│   ├── Fragment_Login.jmx              # POST /api/login → ${authToken}
│   ├── Fragment_BrowseCatalog.jmx      # GET /api/books, GET /api/books?search → random ${bookId}
│   ├── Fragment_ViewBook.jmx           # GET /api/books/${bookId}
│   ├── Fragment_AddToCart.jmx          # POST /api/cart (bearer token)
│   └── Fragment_PlaceOrder.jmx         # POST /api/checkout/process (bearer token, synthetic card)
├── taurus/                             # Taurus configs with pass/fail SLAs, one per plan
├── TestData/                           # catalog_search.csv (search terms)
└── Legacy/CRUDPerformanceTest.jmx      # Kept for history only; not in any workflow
```

The fragments are the only place a request is defined, so a fix to the login or checkout call lands in every plan at once. The bearer header lives inside `Fragment_AddToCart` and `Fragment_PlaceOrder` (and next to the profile and cart reads), not in a separate fragment: an Include Controller applies config elements only to its own children, so a stand-alone header fragment would never reach the samplers.

Only synthetic data is used: every user is registered by the plan itself with a generated name, and checkout uses the test card `1234567812345678`.

---

## Properties

Every knob is a JMeter property with a default, set with `-J<name>=<value>` (or `-G` for distributed workers):

| Property                          | Default                                         | Meaning                                                                                                                                     |
| :-------------------------------- | :---------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ |
| `host` / `port` / `protocol`      | `localhost` / `4000` / `http`                   | Target API (HTTP Request Defaults). Render: `buggy-books.onrender.com` / `443` / `https`.                                                   |
| `basePath`                        | `api`                                           | API prefix.                                                                                                                                 |
| `threads` / `rampup` / `duration` | `10` (journey and inventory `5`) / `10` / `120` | Duration-based Thread Group: seconds of load, loops forever until then.                                                                     |
| `thinkMs`                         | `500`                                           | Gaussian think time, ±30%.                                                                                                                  |
| `searchCsv`                       | `../TestData/catalog_search.csv`                | Search terms for the catalog plan (relative to `Tests/`).                                                                                   |
| `testBookId`                      | `1`                                             | Book that setUp stocks and the journey adds to the cart.                                                                                    |
| `sessionId`                       | `jmeter-perf`                                   | BuggyBooks test session (`x-test-session-id`) shared by every thread and the setUp group, so chaos, stock and users apply to the whole run. |
| `inventoryDelayMs`                | `0`                                             | Chaos latency that setUp sets on the API; used by the SLA breach drill.                                                                     |
| `includecontroller.prefix`        | _(unset)_                                       | Needed only when the plan runs from another folder (Taurus): set it to the absolute path of `jmeter/Tests/`.                                |

The setUp group switches chaos off (apart from `inventoryDelayMs`) and stocks the test book; the tearDown group calls `POST /api/test/reset`.

---

## Running locally

Start the Docker app first: `docker compose -f infra/docker-compose.test.yml up -d --wait`.

Plain JMeter (Java 17 and JMeter 5.6.3 on `PATH`):

```bash
jmeter -n -t jmeter/Tests/BuggyBooks_Ecommerce_Journey.jmx \
  -Jhost=localhost -Jport=4000 -Jprotocol=http -Jthreads=5 -Jduration=60 \
  -l jmeter/Results/journey.jtl -e -o jmeter/Results/journey-html
```

Taurus gate (from the repository root):

```bash
pip install bzt==1.17.4
bzt jmeter/taurus/catalog-load.yml \
  -o modules.jmeter.properties.includecontroller.prefix="$PWD/jmeter/Tests/" \
  -o modules.jmeter.properties.searchCsv="$PWD/jmeter/TestData/catalog_search.csv"
```

Taurus exits non-zero when a criterion fails and writes `jmeter/Reports/taurus-<plan>-junit.xml` and `-stats.csv`.

---

## SLAs (Taurus pass/fail)

| Plan      | Criteria                                                                      |
| :-------- | :---------------------------------------------------------------------------- |
| Catalog   | p95 of list, search and detail < 3000 ms; list average < 800 ms over any 30 s |
| Auth      | p95 of register, login and profile < 3000 ms                                  |
| Journey   | p95 of list, add to cart and checkout < 3000 ms                               |
| Inventory | p95 of the inventory report < 5000 ms                                         |
| All       | errors ≤ 2% overall; more than 20% for 30 s stops the run                     |

Catalog and inventory limits follow AGENTS.md §4. Criteria name the sampler labels (`GET /api/books`, `POST /api/checkout/process`, ...), so renaming a sampler means updating its Taurus file.

---

## CI (`.github/workflows/jmeter-performance.yaml`)

- **Pull requests** that touch `jmeter/` run all four plans under Taurus on the Docker app (3 threads, 20 s). `npm run test:jmx` also runs in the PR gate's static-quality job.
- **Manual runs** choose the plan (or `all`), `taurus` or plain `jmeter`, `docker` (default) or `render` (capped at 5 threads), threads and duration. The JMeter HTML dashboard is built either way and, for a single plan, published to the portal under `AutomationReports/JMeter/`.
- **SLA breach drill**: dispatch `inventory-stress` with `chaos_inventory_delay_ms=6000`. The inventory p95 criterion fails the job; tearDown and the chaos reset step put the API back.
- **Distributed demo**: dispatch with `distributed=true`.

---

## Live metrics in InfluxDB and Grafana

Every plan carries an **InfluxDB Backend Listener** that is disabled in the committed file, so runs without the observability stack never call InfluxDB. With the stack up (`npm run obs:up`), add `jmeter/taurus/with-influx.yml` to the Taurus command to switch it on; results appear on Grafana's **JMeter Overview** dashboard. Properties: `influxUrl`, `influxToken`, `influxApplication`, `influxTestTitle`. See [`infra/observability/README.md`](../infra/observability/README.md).

## JMX validation (`scripts/validate-jmx.ts`)

`npm run test:jmx` checks every plan and fragment (Legacy is skipped): the file parses, every HTTP sampler has a Response or JSON Path assertion, no sampler or HTTP Request Defaults hard-codes a host, and no heavy listener (View Results Tree, Aggregate Report, ...) is enabled.

---

## Distributed mode (`infra/jmeter-distributed/`)

One image (Temurin 17 JRE pinned by digest, JMeter 5.6.3 checked against its published SHA-512) runs a controller and two workers on the BuggyBooks compose network:

```bash
npm run perf:jmeter:distributed
```

The controller runs the catalog plan on both workers (`-R jmeter-worker-1,jmeter-worker-2`) and fails if any sample failed. RMI over SSL is off because the nodes only talk on the private compose network and publish no ports; don't reuse that setting elsewhere. It's a scale-out demonstration, not part of every CI run.
