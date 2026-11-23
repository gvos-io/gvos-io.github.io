# Architecture Overview

gvos's first design decision is the **control-plane / data-plane split**: signaling and media run on battle-tested open-source components (no protocol-stack reinvention), while billing/routing/tenants/risk/CDR are fully self-built — precisely the 80% of the traditional integrated box that is hardest to verify and replace.

## Four Core Principles

1. **Control plane separate from data plane** — self-built Go control plane (`internal/`, 16 packages) + open-source data plane (`deploy/` orchestrating Kamailio/RTPengine)
2. **API-first** — the admin UI is just another REST API consumer; OpenAPI 3.1 generated from code
3. **Stateless signaling, horizontally scalable media** — Kamailio has zero PG dependency; config/blocklist sync via NATS mirror (60s replay reconciliation); in direct-media mode, signaling-plane failure does not affect in-progress calls
4. **Zero billing loss** — CDR and ledger persist independently on dual paths, `uq_cdr_call` idempotent writes, continuous reconciliation

## Component Topology

```
┌────────────── Management plane (self-built) ──┐
│  gvos-console (ops console / tenant portal)   │
│  REST API (gvos-core :8080)                   │
└──────────────────────┬────────────────────────┘
┌────────────── Control plane (self-built Go) ──┐
│ account tree/rates/risk/packages/CDR pipeline │
│ gvos-asr (ASR bridge) · gvos-migrate          │
└──────┬────────────────────────────┬──────────┘
       │ NATS event bus gvos.>      │ HTTP / NATS RPC
┌──────▼────────────────────────────▼──────────┐
│ Data plane (open source): Kamailio ×N         │
│ (signaling/auth/routing) · RTPengine ×M       │
│ (media forwarding/recording fork; direct mode)│
└────────────────────────────┬──────────────────┘
┌────────────────────────────▼──────────────────┐
│ PostgreSQL (config/ledger/CDR authority,       │
│ monthly partitions) · NATS (JetStream bus)    │
│ Redis (runtime authority) · object storage    │
│ (recording archive) · Prometheus + Grafana    │
└───────────────────────────────────────────────┘
```

## Technology Choices

- **Kamailio**: 25 years of history and a **native nats module** — OpenSIPS has none; this was a deciding factor
- **RTPengine**: kernel-mode forwarding + recording fork
- **Go control plane**: memory safety + the goroutine model, zero framework (stdlib ServeMux)
- **NATS JetStream** (over Kafka): much lower ops cost; a bridge is added only when a customer mandates Kafka integration

## Repository Shape

Go 1.21+, vendored dependencies; three deployment forms: docker-compose (single host) → compose-ha (two hosts) → Helm (K8s).

## Further Reading

- [Full architecture design](https://github.com/gvos-io/gvos-core/blob/main/docs/02-architecture.md) — state authority matrix and data-flow detail
- [State Authority & Multi-Replica](/en/architecture/state.md)
