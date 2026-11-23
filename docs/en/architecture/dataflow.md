# Core Data Flows

Every hop a call takes through gvos: setup (billing lock) → in-call (interim billing & forced teardown) → teardown (CDR persistence).

## Call Setup: Two Tiers, Chosen at Deploy Time

### Tier A — NATS RPC (async, recommended)

```
INVITE → Kamailio
  → nats_publish(gvos.svc.call.start, payload with tindex/tlabel,
                 reply=node-unique subject)
  → t_suspend() (worker released)
  → gv-core billing lock (admission + reservation + chain validation)
  → reply to gvos-edge-reply-<node>
  → t_continue (gateway re-selection inside the resume route) → 403 / trunk
```

Full suspend→resume→dispatch in **4ms** (on a 3-node cluster including req/reply round trip). Down-bus fallback `t_set_fr(5000,5000)`: with the bus fully dead, an INVITE gets a bounded 408 in 5s; in-progress calls are unaffected.

### Tier B — Synchronous HTTP

Kamailio calls `/v1/call/start` directly, blocking a worker (children=16 mitigates capacity). Current shape of compose-ha / Helm.

| Deployment form | RPC tier | NATS topology |
|---|---|---|
| docker-compose (single host) | **A** | 3 nodes full-mesh, R3 |
| compose-ha (two hosts) | B | single node |
| Helm (K8s) | B | external |

Dependency declaration: in the RPC tier NATS is a critical dependency of call setup (bus down = new calls bounded-fail with 408 within 5s); in the HTTP tier a NATS outage only loses telemetry/CDR-bus and config mirroring (degraded convergence within 60s).

## In-Call: Interim Billing & Forced Teardown

- interim driver decrements every 10s → below-threshold balance → `gvos.call.teardown` broadcast → the node holding the dialog executes an RPC termination
- Call end: BYE → `gvos.cdr.raw` (payload includes rtpengine QoS stats) → CDRW durable consumer → PG

## Config Distribution: Broadcast + Cold-Start Pull

Changes write PG `settings` (restart fallback) → `gvos.cfg.reload` full-snapshot broadcast (gateways/IP admission/blocklist/rates/recording/risk/packages) → every replica and Kamailio applies locally — **Kamailio has zero PG dependency**.

The edge additionally reconciles over HTTP: IP admission polled every 30s, gateways every 5s (closes the empty-table 503 window after a Kamailio restart). LCR cost routing: sorted by "lowest rate → priority", the order encoded into the broadcast Priority.

## Risk & Registration Edge Coordination

Risk alerts (payload with SIP username) → banned htable (1h expiry) → edge 403 with **zero control-plane round trips**; blocklist prefixes → edge htable 403 (regex/allowlist semantics stay in the control plane — dual-layer defense); registration events → gv-core mirror + reg_freq rules.

## Hot-Path Optimization (delivered 2026-11-20)

Original bottleneck: 4 Redis round trips inside the `Manager.mu` global mutex; single-replica throughput ceiling ≈ 1/lock-hold duration.

Delivered: **AdmitCall atomic admission** (one Lua script, one round trip for chain concurrency/CPS checks + full-chain registration), lock refactor (critical section reduced to map insertion), CDR ring buffer (capped at 10,000), Kamailio worker scale-up.

Result: the single-lock ceiling rose from ~470 CPS to **~4,300 ops/s** (microbenchmark); multi-replica horizontal scaling is no longer bound by this lock.

## Further Reading

- [Architecture design §4 data flows](https://github.com/gvos-io/gvos-core/blob/main/docs/02-architecture.md) — full detail and the fix list
- [Event Bus](/en/architecture/event-bus.md)
