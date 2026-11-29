# Console — gvos-console

gvos-console is the management & operations platform (web console) for gvos: a Vue 3 + Arco Design frontend, a Go `net/http` single-process BFF, and its own PostgreSQL.

![gvos-console architecture boundary](/images/console-boundary-en.svg)

## Two Interfaces

### Ops console `/ops` — for the deployer's operations staff

20+ functional modules covering the full daily-operations workflow:

| Module | Scope |
|---|---|
| Dashboard | Global overview |
| Accounts | Account management, top-up, account detail |
| Rates / Rate editor | Rate maintenance |
| Gateways / LCR | Gateway management and cost routing |
| CDR query | Call-detail-record search |
| Recording | Recording management |
| Risk rules / Blocklist / IP allowlist | The risk-control trio |
| Registrations | Registration mirror |
| Reports | Operational reports |
| Webhooks | Webhook management |
| AXB privacy numbers | Privacy-number business |
| Tasks / Alerts | Async tasks and alert center |
| Realtime | Read-only NATS subscription → SSE live dashboard |
| API Keys / Operators & roles / Audit | Permissions and compliance |

### Tenant portal `/portal` — for sub-agents and enterprise customers

Overview, sub-accounts, CDRs, self-service webhooks — with **strict tenant isolation**: the router structurally confines tenants to `/portal`, and API keys are hard-filtered by tenant_id (escape tests covered).

## Architectural Boundary

gvos-console deliberately stays "thin":

- **Consumes only** gvos-core's HTTP API and read-only NATS subscriptions
- **Never duplicates** billing semantics — every money computation defers to core
- **Never touches** core's database — its own PostgreSQL holds operators/permissions/audit

This means core billing changes never force console changes, and the console evolves independently (white-label and i18n are built in: switch 中文/English from the top-right; brand name overridable via `window.__GVOS_BRAND__`).

## Quick Start

```bash
# BFF (requires PG and gvos-core reachable)
cd api && cp ../deploy/.env.example .env   # fill GVOS_CORE_* and CONSOLE_DB_DSN
export $(cat .env | xargs) && go run ./cmd/console-api

# Frontend
cd web && npm install && npm run dev       # http://localhost:5173
```

First-boot `admin` password: set via `CONSOLE_BOOTSTRAP_PASSWORD`, or randomly generated and printed to the log exactly once.

## Further Reading

- [gvos-console repo](https://github.com/gvos-io/gvos-console) — PRD, functional spec, data model, sequence diagrams
- [Product Family](/en/product/intro.md)
