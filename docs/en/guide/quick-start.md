# Quick Start

Two paths: the **one-command demo** (full stack plus one real billed call), or the **in-memory mode** (no Docker, see a billing result in 30 seconds).

## One-Command Demo

```bash
git clone https://github.com/gvos-io/gvos-core.git
cd gvos-core
bash scripts/demo-up.sh
```

The script, in order: checks Docker prerequisites → `docker compose -p gvos up -d --build` (gv-core + Kamailio + RTPengine + a demo SIP gateway + PostgreSQL + NATS) → waits for the health check → seeds demo credit for account `1000` → **SIPp places an authenticated call through the full billing path** → prints a summary.

### Addresses After Startup

| Service | Address |
|---|---|
| Admin UI (built-in single page) | `http://127.0.0.1:8080/ui` |
| Admin token | `dev-admin-token` (demo default; create a real key via `POST /v1/admin/keys`) |
| SIP endpoint | `udp/tcp 127.0.0.1:5060` |
| SIP over WSS | `wss://127.0.0.1:4444` (self-signed cert) |
| API health | `http://127.0.0.1:8080/healthz` |
| Demo account | user `1000` / password `demo1000` |

Teardown: `docker compose -p gvos down`.

### Next Steps

- Want the full admin interface → bring up [gvos-console](https://github.com/gvos-io/gvos-console)
- Want the API → [API](/en/guide/api.md); want SDKs → [SDK & Webhooks](/en/guide/sdk.md)

## In-Memory Mode (No Docker)

Start only the control plane and see a billing result in two curls:

```bash
go run ./cmd/gvos-core -listen :8080
curl -s -X POST -d '{"call_id":"c1","from_user":"1000","to_user":"8613800138000"}' :8080/v1/call/start
curl -s -X POST -d '{"call_id":"c1","duration":66}' :8080/v1/call/end
```

Response:

```json
{"CallID":"c1","BilledSecs":66,"Cost":0.055,"RatePrefix":"8613"}
```

## Full Test Suite

```bash
go test ./...
```

PG / NATS integration tests are environment-gated (see the header comment in `internal/store/pg_test.go`); without external dependencies the pure in-memory semantics run.

## Further Reading

- [gvos-core README](https://github.com/gvos-io/gvos-core) — CI badges and the full quick start
- [Deployment](/en/guide/deployment.md) — from single-host demo to production HA
