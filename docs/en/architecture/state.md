# State Authority & Multi-Replica

"Who is the single authority for a piece of state" determines the consistency mechanism, failure semantics, and scaling ceiling — the core lens for understanding gvos's architecture.

## State Authority Matrix

| State class | Authority | Consistency mechanism |
|---|---|---|
| Config (accounts/rates/gateways/IP admission/blocklist/risk/packages) | PostgreSQL | write PG → `gvos.cfg.reload` snapshot broadcast → 60s replay reconciliation |
| CDR / ledger | PG monthly partitions | `uq_cdr_call` idempotency + dual-path continuous reconciliation |
| Events | NATS JetStream | durable consumers + NAK redelivery + MaxDeliver poison-pill guard |
| **Balance/reservations/concurrency/CPS/risk windows/package usage** | Redis (opt-in) | Lua atomic ops + **fail-closed billing gate** |
| **Call settlement metadata** | Redis `callmeta`/`callsettled` | Start writes meta; a peer's End can remote-settle; SETNX prevents double-charging (TTL 2m) |
| Registration mirror | process memory + Redis persistent mirror | reg events dual-written, hash TTL = expires |

**Structural consequence (resolved)**: "money authority is per-replica" was once the entire reason gv-core had to be single-replica. With Redis consolidation + cross-replica settlement (callmeta) delivered, **multi-replica gv-core is deployable** — with Call-ID stickiness as the primary path.

## Multi-Replica: Stickiness First, Remote Settle as Fallback

```
Call-ID stickiness (primary path)
  └─ Start/Interim/End of a call always land on the same replica;
     hot-path call state stays in the local map
Stickness loss / rolling deploy
  └─ the peer replica does one remote-settle via Redis callmeta/callsettled
     (SETNX prevents double charging; 4000-call architecture stress: 0 double settles)
```

Multi-replica clock discipline: a single time source + NTP ±50ms.

## Mode A Leaf Charging

`Reserve`/`Commit` touch only the calling leaf's prepaid balance; parent agents keep concurrency/CPS caps but do not reserve in equal amounts. Parent revenue share, if needed, goes through separate ledger rows.

## Failure Semantics

The billing gate is **fail-closed**: if Redis is unavailable, new calls are rejected (503 `BILLING_UNAVAILABLE`) — never admitted without checks. Risk control and packages can be relaxed via environment variables:

| Variable | Values | Meaning |
|---|---|---|
| `GVOS_RISK_MODE` | `open` (default) / `strict` | open: skip risk checks when risk Redis is unavailable |
| `GVOS_PKG_MODE` | `list_price` (default) / `open` | list_price: bill at list price when package Redis is unavailable |

Money representation: int64 fixed-point (ADR-0003), 7 decimals with the 8th rounded up.

## Further Reading

- [Redis adoption plan](https://github.com/gvos-io/gvos-core/blob/main/docs/redis-adoption-plan.md) — Phases 0-5, all implemented
- [Operations manual §6 multi-replica](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md) — stickiness + remote settle in practice
- [Core Data Flows](/en/architecture/dataflow.md)
