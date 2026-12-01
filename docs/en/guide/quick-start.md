# Quick Start

Two paths: the **one-command demo** (full stack plus one real billed call), or the **in-memory mode** (no Docker, see a billing result in 30 seconds).

## One-Command Demo

```bash
git clone https://github.com/gvos-io/gvos-core.git
cd gvos-core
bash scripts/demo-up.sh
```

The script, in order: checks Docker prerequisites → `docker compose -p gvos up -d --build` → **polls `/healthz` until healthy** → applies migrations → seeds demo credit for account `1000` → **SIPp places an authenticated call through the full billing path** (smoke call 1/1) → prints a `/v1/stats` summary. Any failed step aborts — no half-up stack.

### Addresses After Startup

| Service | Address |
|---|---|
| Admin token | `dev-admin-token` (demo default; create a real key via `POST /v1/admin/keys`) |
| SIP endpoint | `udp/tcp 127.0.0.1:5060` |
| SIP over WSS | `wss://127.0.0.1:4444` (self-signed cert) |
| API health | `http://127.0.0.1:28080/healthz` |
| Call stats | `http://127.0.0.1:28080/v1/stats` |
| Demo account | user `1000` / password `demo1000` |

> The human interface lives in [gvos-console](https://github.com/gvos-io/gvos-console) (ops console + tenant portal) — since 2026-11-28 core embeds no pages at all (ADR-0006).

The demo stack runs 12 services: gv-core, postgres, redis, nats-1/2/3 (JetStream R3), kamailio, rtpengine, rustfs, recording, demo-gw. Recording object storage is RustFS (S3-compatible); enable with `--profile recording`. Teardown: `docker compose -p gvos down`.

### Verify the billing loop

```bash
# CDR and charge of the smoke call just placed
curl -s -H "Authorization: Bearer dev-admin-token" \
  http://127.0.0.1:28080/v1/stats
```

### Next Steps

- Want the full admin interface → bring up [gvos-console](https://github.com/gvos-io/gvos-console) (BFF + frontend, one command each)
- Want the API → [API](/en/guide/api.md); want SDKs → [SDK & Webhooks](/en/guide/sdk.md)
- Going to production → [Deployment](/en/guide/deployment.md) (single host / two-host HA / K8s) · [Network planning](/en/guide/network-planning.md)
- AI / rooms / IVR → [Voice agent options](/en/guide/voice-agents.md)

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
- [Network planning](/en/guide/network-planning.md) · [Pipecat](/en/guide/pipecat.md) · [LiveKit](/en/guide/livekit.md) · [FreeSWITCH](/en/guide/freeswitch.md)
