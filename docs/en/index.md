---
layout: home

hero:
  name: gvos
  text: Cloud-Native Telecom Operations Platform
  tagline: Softswitch orchestration · real-time precise billing · NATS event bus · built-in risk control. A Go control plane over open-source signaling/media — one command brings up a working stack.
  actions:
    - theme: brand
      text: Quick Start
      link: /en/guide/quick-start
    - theme: alt
      text: Product Family
      link: /en/product/intro
    - theme: alt
      text: GitHub
      link: https://github.com/gvos-io/gvos-core

features:
  - icon: ⚡
    title: Billing Engine
    details: Longest-prefix matching over 100k rates at 133ns/lookup; time-of-day windows; 60+6 / 6+6 / 1+1 / N+M increments; first-step and incremental pricing; 7-decimal rounding half-up.
  - icon: 🔁
    title: Event-Driven
    details: CDR persistence, audit, forced teardown, webhook dispatch are all NATS durable consumers — the billing answer never waits on a database; failed writes go to a retry queue, never lost.
  - icon: 🧭
    title: Multi-Replica Instant Sync
    details: Rate/blocklist/balance/risk-rule changes broadcast over the bus, applied across replicas with zero restarts; Call-ID stickiness as the primary path, Redis callmeta as remote-settle fallback.
  - icon: 🛡️
    title: Real-Time Risk Control
    details: Frequency / daily-cost / region-admission rules, blocklist prefix index at 220ns/lookup; balance-exhaustion forced teardown — rules pushed down to the signaling edge, zero control-plane round trips.
  - icon: 🖥️
    title: Dual Consoles
    details: gvos-console ships an ops console (20+ modules) and a tenant self-service portal (strict data isolation), with a realtime SSE dashboard wired to NATS.
  - icon: 📊
    title: Reconciliation-First
    details: CDR-vs-ledger per-cent reconciliation is a continuously verified invariant — zero drift across multiple 10k-call rounds. Honest limitations and measured data are public in the repo.
---

## One command, one real billed call

```bash
bash scripts/demo-up.sh   # gv-core + Kamailio + RTPengine + PG + NATS
```

Once the demo stack is up, SIPp automatically places an authenticated call through the full billing path and prints the console URL. Next:

- [Product Family](/en/product/intro.md) — gvos-core / gvos-console / SDK
- [Core Architecture](/en/architecture/overview.md) — control/data plane split, state authority matrix, event bus
- [Usage Guide](/en/guide/quick-start.md) — from the one-command demo to production deployment
