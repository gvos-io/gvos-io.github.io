# Architecture Overview

gvos's first design decision is the **control-plane / data-plane split**: signaling and media run on battle-tested open-source components (no protocol-stack reinvention), while billing/routing/tenants/risk/CDR are fully self-built — precisely the 80% of the traditional integrated box that is hardest to verify and replace.

## Four Core Principles

1. **Control plane separate from data plane** — self-built Go control plane (`internal/`, 16 packages) + open-source data plane (`deploy/` orchestrating Kamailio/RTPengine)
2. **API-first** — the admin UI is just another REST API consumer; OpenAPI 3.1 generated from code
3. **Stateless signaling, horizontally scalable media** — Kamailio has zero PG dependency; config/blocklist sync via NATS mirror (60s replay reconciliation); in direct-media mode, signaling-plane failure does not affect in-progress calls
4. **Zero billing loss** — CDR and ledger persist independently on dual paths, `uq_cdr_call` idempotent writes, continuous reconciliation

## Component Topology

![gvos component topology](/images/architecture-overview-en.svg)

Four planes, top to bottom: **management** (gvos-console + REST API) → **control plane** (gv-core ×N running the account/rates/risk/packages/CDR pipeline, with gvos-asr and gvos-migrate as companions) → **data plane** (Kamailio ×N signaling + RTPengine ×M media) → **storage** (PostgreSQL authority + NATS event bus + Redis runtime authority + object storage + observability stack).

## Technology Choices

| Area | Choice | Rejected alternative & why |
|---|---|---|
| Signaling | **Kamailio 6.1** | OpenSIPS — no native nats module; a deciding factor |
| Media | **RTPengine** | kernel-mode forwarding + recording fork, 30k port pool |
| Control plane | **Go, zero framework** (stdlib ServeMux) | memory safety + goroutines; zero framework = upgrade path unencumbered |
| Bus | **NATS JetStream** | Kafka — high ops cost; a bridge is added only when a customer mandates it |
| Runtime authority | **Redis** (Lua atomic ops) | balance/hold/concurrency/CPS need sub-millisecond reads; PG can't |
| Ledger authority | **PostgreSQL 16, monthly partitions** | per-cent CDR/ledger reconciliation needs relational constraints |

## Repository Shape

Go 1.21+, vendored dependencies; three deployment forms: docker-compose (single host) → compose-ha (two hosts) → Helm (K8s).

In production, keep **control/signaling orchestratable and media treated as a network element**: under hybrid K8s, media stays external or on `hostNetwork` by default — see [Production cluster architecture](/en/guide/cluster-architecture).

## Further Reading

- [Full architecture design](https://github.com/gvos-io/gvos-core/blob/main/docs/02-architecture.md) — state authority matrix and data-flow detail
- [State Authority & Multi-Replica](/en/architecture/state.md)
- [Production cluster architecture](/en/guide/cluster-architecture.md) · [Network planning](/en/guide/network-planning.md) · [Voice agent options](/en/guide/voice-agents.md)
