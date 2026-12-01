---
layout: home

hero:
  name: gvos
  text: Clear separation of control and data planes
  tagline: Lightweight billing on a NATS-backed control plane, efficient media forwarding, risk isolated at the edge. A Go control plane over open-source signaling/media — one command brings up a working stack.
  actions:
    - theme: brand
      text: Quick Start
      link: /en/guide/quick-start
    - theme: alt
      text: Architecture
      link: /en/architecture/overview

features:
  - icon:
      src: /icons/billing.svg
      alt: Billing engine
    title: Billing Engine
    details: Longest-prefix matching over 100k rates at 133ns/lookup; time-of-day windows; 60+6 / 6+6 / 1+1 increments; fixed-point money, 7 decimals rounded half-up at the 8th.
  - icon:
      src: /icons/event-bus.svg
      alt: Event-driven
    title: Event-Driven
    details: CDR, audit, forced teardown, and webhooks are NATS durable consumers — the billing answer never waits on a database; failed writes retry, never lost.
  - icon:
      src: /icons/replication.svg
      alt: Multi-replica sync
    title: Multi-Replica Instant Sync
    details: Rate/blocklist/balance/risk-rule changes broadcast over the bus with zero restarts; Call-ID stickiness primary, Redis callmeta as remote-settle fallback.
  - icon:
      src: /icons/risk-control.svg
      alt: Risk control
    title: Real-Time Risk Control
    details: Frequency / daily-cost / region rules, blocklist prefix index at 220ns/lookup; balance-exhaustion teardown pushed to the signaling edge.
  - icon:
      src: /icons/console.svg
      alt: Dual consoles
    title: Dual Consoles
    details: gvos-console ships ops (20+ modules) and a tenant portal with strict isolation, plus a realtime SSE dashboard wired to NATS.
  - icon:
      src: /icons/reconciliation.svg
      alt: Reconciliation-first
    title: Reconciliation-First
    details: CDR-vs-ledger per-cent reconciliation is a continuously verified invariant — zero drift across multiple 10k-call rounds.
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
| rustfs | demo object storage (recording archive, S3-compatible) |
| recording | recording pipeline (pcap→MP3→OSS) |
| demo-gw | SIPp UAS demo gateway (answers INVITEs) |

</details>

Next:

- [Product Family](/en/product/intro.md) — gvos-core / gvos-console / SDK
- [Core Architecture](/en/architecture/overview.md) — control/data plane split, state authority matrix, event bus
- [Usage Guide](/en/guide/quick-start.md) — from the one-command demo to production deployment
- [Network planning](/en/guide/network-planning.md) · [Voice agent options](/en/guide/voice-agents.md) — zoning and Pipecat / LiveKit / FreeSWITCH
- [Firewall ports](/en/guide/firewall-ports.md) · [Multi-trunk / ipallow](/en/guide/ipallow-multi-trunk.md) · [DID inbound](/en/guide/did-inbound.md)
- [Capacity & media ports](/en/guide/capacity-media-ports.md) · [Transfer](/en/guide/transfer-human.md) · [Recording](/en/guide/recording-compliance.md) · [Teardown drills](/en/guide/teardown-drill.md)
