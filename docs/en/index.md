---
layout: home

hero:
  name: gvos
  text: Cloud-Native Telecom Operations Platform
  tagline: Softswitch orchestration · real-time precise billing · NATS event bus · built-in risk control. A Go control plane over open-source signaling/media — one command brings up a working stack.
  image:
    src: /images/hero-planes.svg
    alt: gvos architecture, four stacked planes
  actions:
    - theme: brand
      text: Quick Start
      link: /en/guide/quick-start
    - theme: alt
      text: Product Family
      link: /en/product/intro
    - theme: alt
      text: Architecture
      link: /en/architecture/overview
    - theme: alt
      text: GitHub
      link: https://github.com/gvos-io/gvos-core

features:
  - icon:
      src: /icons/billing.svg
      alt: Billing engine
    title: Billing Engine
    details: Longest-prefix matching over 100k rates at 133ns/lookup; time-of-day windows; 60+6 / 6+6 / 1+1 / N+M increments; fixed-point money, 7 decimals rounded half-up at the 8th.
  - icon:
      src: /icons/event-bus.svg
      alt: Event-driven
    title: Event-Driven
    details: CDR persistence, audit, forced teardown, webhook dispatch are all NATS durable consumers — the billing answer never waits on a database; failed writes go to a retry queue, never lost.
  - icon:
      src: /icons/replication.svg
      alt: Multi-replica sync
    title: Multi-Replica Instant Sync
    details: Rate/blocklist/balance/risk-rule changes broadcast over the bus, applied across replicas with zero restarts; Call-ID stickiness as the primary path, Redis callmeta as remote-settle fallback.
  - icon:
      src: /icons/risk-control.svg
      alt: Risk control
    title: Real-Time Risk Control
    details: Frequency / daily-cost / region-admission rules, blocklist prefix index at 220ns/lookup; balance-exhaustion forced teardown — rules pushed down to the signaling edge, zero control-plane round trips.
  - icon:
      src: /icons/console.svg
      alt: Dual consoles
    title: Dual Consoles
    details: gvos-console ships an ops console (20+ modules) and a tenant self-service portal (strict data isolation), with a realtime SSE dashboard wired to NATS.
  - icon:
      src: /icons/reconciliation.svg
      alt: Reconciliation-first
    title: Reconciliation-First
    details: CDR-vs-ledger per-cent reconciliation is a continuously verified invariant — zero drift across multiple 10k-call rounds. Honest limitations and measured data are public in the repo.
---

## One command, one real billed call

```bash
git clone https://github.com/gvos-io/gvos-core.git && cd gvos-core
bash scripts/demo-up.sh        # full 12-service stack + one billed call
```

What the script does — nothing proceeds until health checks pass:

<ol class="gvos-steps">
<li><code>docker compose up</code> the full stack (see table below) and wait for <code>/healthz</code></li>
<li>Apply database migrations</li>
<li>Seed demo balance for account <code>1000</code></li>
<li>SIPp places one authenticated call through the full billing path (smoke call 1/1)</li>
<li>Print <code>/v1/stats</code> and the console URL summary</li>
</ol>

<details>
<summary><b>The 12 demo-stack services</b> (click to expand)</summary>

| Service | Role |
|---|---|
| gv-core | self-built Go control plane (billing/accounts/risk/API), API `:28080` |
| postgres | config/ledger/CDR authority (PG 16) |
| redis | runtime authority (balance/admission/callmeta) |
| nats-1/2/3 | JetStream event bus, 3-node full-mesh R3 |
| kamailio | signaling edge (SIP `:5060` / WSS `:4444`) |
| rtpengine | media relay (30k port pool) |
| minio | demo object storage (recording archive) |
| recording | recording pipeline (pcap→MP3→OSS) |
| demo-gw | SIPp UAS demo gateway (answers INVITEs) |

</details>

Next:

- [Product Family](/en/product/intro.md) — gvos-core / gvos-console / SDK
- [Core Architecture](/en/architecture/overview.md) — control/data plane split, state authority matrix, event bus
- [Usage Guide](/en/guide/quick-start.md) — from the one-command demo to production deployment
