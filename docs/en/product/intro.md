# Product Family

gvos is a family of products built around one telecom-operations kernel: **gvos-core** is the billing and control brain, **gvos-console** is the operator and tenant interface, and the SDKs and companion tools round out integration and migration. All components cooperate over a NATS event bus, API-first.

![gvos product family](/images/product-family-en.svg)

## The Family

| Component | Language/Form | Role |
|---|---|---|
| **gvos-core** | Go single binary | Control-plane kernel: accounts/billing/risk/packages/CDR pipeline, admin & tenant APIs, event-bus producer |
| **gvos-console** | Vue 3 + Go BFF | Web console: ops console `/ops` and tenant portal `/portal`, realtime SSE dashboard |
| **gvos-asr** | Go | DashScope ASR bridge: outbound WebSocket call-media streaming + live transcription |
| **gvos-migrate** | Go | Migration tool: four-stage pipeline (extract/validate/plan/load) importing accounts/rates from legacy-system CSV |
| **gvos-loadgen** | Go | Load generator: simulated call start/end driving capacity verification |
| **SDK** | Go / Python | Tenant-plane API clients with Bearer API-key auth |

Open-source signaling/media components (Kamailio 6.0 + RTPengine) are orchestrated by `deploy/` — not part of the product family, but part of the delivered stack.

## Capability Matrix

| Domain | Capability |
|---|---|
| **Billing engine** | Longest-prefix match (100k rates, 133ns/lookup), time-of-day windows (holidays/nights), 60+6 / 6+6 / 1+1 / N+M increments, first-step/incremental price |
| **Account system** | Tenant → multi-level agent → account tree; **Mode A leaf charging** (only the calling leaf is reserved/settled; parents get concurrency/CPS caps only); postpaid accounts |
| **Real-time risk control** | Frequency / daily-cost / region-admission rules (block/alert), block/allow lists (prefix index 220ns/lookup), balance-exhaustion forced teardown |
| **Signaling edge** | Kamailio 6.0 + nats module: auth htable cache, IP admission, async bill-lock RPC, retransmission absorption, gateway-threshold failover |
| **Media plane** | RTPengine userspace forwarding (30k port pool), recording pipeline (pcap→MP3→OSS); published large-scale concurrency figures are mostly **no-real-media / no-recording-load** — see [Benchmarks](/en/product/benchmarks) |
| **Event bus** | NATS JetStream 3-node R3: CDR stream, audit stream, teardown queue, webhook dispatch, multi-replica config broadcast |
| **Tenant self-service** | `/v1/tenant/*`: me / accounts / cdrs / stats / packages / webhooks — API keys hard-filtered by tenant_id (escape tests covered) |
| **Webhook contract** | v1 versioned envelope, Stripe-style HMAC signature, at-least-once + idempotency key, SSRF gate (https + public-internet enforced) |
| **Observability** | Prometheus `/metrics` + Grafana preset dashboards + alert rules (billing stall / zombie / bus failure) |
| **Package engine** | Daily/monthly free allowances, discounts, minimum spend, per-cycle counting |
| **AI voice** | Call media stream outbound WebSocket + DashScope ASR bridge (live transcription) |
| **Migration tool** | `gvos-migrate` four-stage pipeline importing accounts/rates from legacy CSV |

## Why gvos

Traditional telecom-operations systems bundle signaling, media, and billing into one "integrated big box": scaling means bigger machines, billing semantics are a black box, and there is no way to reconcile when things go wrong. gvos takes the opposite path:

- **Self-built control plane (Go)**: billing, routing decisions, tenant/agent chains, risk control — all code-transparent, test-first
- **Event-driven**: the billing answer never waits on a database — failed writes go to a retry queue instead of being lost
- **Multi-replica instant sync**: config changes broadcast over the bus, applied with zero restarts; restored from the `settings` table after restart
- **Reconciliation-first**: CDR-vs-ledger per-cent reconciliation is a continuously verified invariant

## Further Reading

- [gvos-core repo](https://github.com/gvos-io/gvos-core) — README and the full docs tree
- [gvos-console repo](https://github.com/gvos-io/gvos-console) — PRD, functional spec, tech design
- [Benchmarks](/en/product/benchmarks.md)
