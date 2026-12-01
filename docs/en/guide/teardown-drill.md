# Teardown & Balance-Exhaustion Drills

When interim charging finds the balance too low (or an explicit teardown is requested), gv-core publishes **`gvos.call.teardown`**. Every signaling node receives it; the node **holding the dialog** runs `dlg.terminate_dlg`, others no-op. This page covers the mechanism and repeatable drills.

> The code path is ready; a hard “&lt;1s teardown latency” SLO may still be unmeasured in some environments — record P50/P99 during drills.

## Mechanism

```
interim (≈ every 10s) debit
        ↓ balance below threshold / exhausted
gv-core marks + publish gvos.call.teardown
        ↓
NATS JetStream (TEARDOWN durable)
        ↓ broadcast to Kamailio nodes
dialog holder: JSON-RPC dlg.terminate_dlg(callid, from-tag, to-tag)
        ↓
BYE both sides → CDR / settle (callsettled SETNX prevents double charge)
```

Related webhooks: `call.teardown`, `account.low_balance` (`low_balance` field; ~once per hour per account; re-armed on topup).

Multi-replica: interim/teardown hot state lives in a **local map** — LB needs **Call-ID stickiness**; on stickiness loss, Redis `callmeta` / `callsettled` backs settlement.

## Prep

- [ ] Stack healthy: `/healthz`, Kamailio, RTPengine, NATS, Redis
- [ ] Test account balance known; rate known (to estimate remaining talk time)
- [ ] Logs available (keyword `TEARDOWN`)
- [ ] Optional: webhook sink for `call.teardown` / `account.low_balance`
- [ ] Multi-replica: Call-ID stickiness confirmed or remote-settle accepted

## Drill A: Automatic Balance Exhaustion

1. **Low balance** — topup only enough for tens of seconds. Optionally `PATCH` `low_balance` to observe the low-balance event first.
2. **Hold a billed call** through the full edge path (not memory-only demo).
3. **Watch interim** — periodic debits; near threshold may emit `account.low_balance`.
4. **Expect teardown**  
   - gv-core: `TEARDOWN <call-id> reason=...`  
   - Kamailio: `TEARDOWN terminated dialog ...` or peer `no-op`  
   - Parties get BYE / call ends  
   - CDR written; ledger ↔ CDR **zero drift**, no double charge  
5. **Record metrics**

| Metric | Value |
|---|---|
| Balance hit → TEARDOWN log | ___ ms |
| TEARDOWN → dialog gone | ___ ms |
| TEARDOWN → media stop | ___ ms |
| CDR / amount | ___ |

## Drill B: Explicit Ops Teardown

If admin/internal APIs can force teardown by call-id:

1. Establish a long call  
2. Trigger teardown  
3. Verify BYE, CDR, ledger as above  
4. **Repeat on the same call-id** — second attempt must be no-op/idempotent (no second charge)

## Drill C: Bus & Node Faults

| Step | Expect |
|---|---|
| Kill a Kamailio replica that does **not** hold the dialog | Holder still tears down |
| All signaling briefly down, then recover | TEARDOWN durable **redelivers** |
| NATS partition during new calls | Per tier: RPC bounded fail; see architecture for HTTP tier |
| Concurrent End at teardown instant | `callsettled` SETNX → single settle |

## Drill D: AI / Transfer Cross

- **Pipecat call**: exhaustion should terminate the edge dialog and end the worker session; CDR complete  
- **Mid human-transfer** teardown: either leg may die, but **never double-charge** — see [transfer to human](/en/guide/transfer-human)

## Pass Criteria

- [ ] Call ends within agreed SLA after exhaustion (measure first, then freeze &lt;1s / interim-period bound)
- [ ] Single settle; ledger ↔ CDR zero drift
- [ ] Webhook/logs explain reason
- [ ] Both single- and multi-replica runs
- [ ] No billing zombies after fault injection (watch admission / zombie alerts)

## Common Failures

| Symptom | Likely cause |
|---|---|
| Balance 0 but call continues | Interim not running; stickiness lost without meta; multi-replica without Redis |
| TEARDOWN logged, call stays up | Non-holder node; dialog tag mismatch; `dlg.terminate_dlg` RPC fail (Kamailio WARN) |
| Double charge | End vs remote-settle race without SETNX; manual double settle |
| Low-balance webhook spam | Hourly throttle misunderstood; topup did not re-arm |

## Further Reading

- [Architecture · charging & teardown](https://github.com/gvos-io/gvos-core/blob/main/docs/02-architecture.md)
- [Deployment plan · forced teardown](https://github.com/gvos-io/gvos-core/blob/main/docs/deployment-plan.md)
- [Operations](/en/guide/operations)
- [Capacity & media ports](/en/guide/capacity-media-ports)
