# Capacity & Media Port-Pool Sizing

Separate **three** capacity gauges: **signaling + billing**, **full media**, and **recording on**. Mixing them turns “20k signaling lines OK” into a false “20k full-media paths with recording.”

## Three gauges (do not mix)

| Gauge | Meaning | Bench conditions | Reference |
|---|---|---|---|
| **Signaling + billing** | INVITE through edge, BILL_LOCK, CDR; **media optional** | hold60 / ladder; **no real RTP, no recording I/O** | Cloud 4-core promisable ~**100 CPS / 2000 concurrent**; dev ladder ~**20k signaling lines**; control-plane 100 CPS steady, etc. |
| **Full media** | Real bidirectional RTP occupies ports + forward CPU | Real media clients/gateways; **numbers not interchangeable** with the row above | Default pool `30000–60000` ÷ **~4 ports/call** ≈ **7,500** theoretical ceiling (single pool) |
| **Recording on** | Full media plus fork / transcode / spool or OSS | `recordEnabled` + recording pipeline under load; disk/object store become bottlenecks | Feature path verified; **no public capacity commitment at signaling-tier scale** |

Acceptance must state host (SKU / same-host vs split loadgen), real media yes/no, recording on/off. See `media-production-readiness.md` in gvos-core and [Benchmarks](/en/product/benchmarks).

## Port-Pool Math

Defaults (`deploy/entrypoint.sh`):

```text
PORT_MIN = GVOS_RTPENGINE_PORT_MIN  # default 30000
PORT_MAX = GVOS_RTPENGINE_PORT_MAX  # default 60000
pool size ≈ PORT_MAX - PORT_MIN + 1  # ≈ 30001
```

Rules of thumb:

```text
full-media concurrency ≈ pool_size / 4
required pool          ≈ target_concurrency × 4 × safety(1.2–1.5)
```

| Target full-media concurrency | Suggested pool (@1.3) | Example |
|---|---|---|
| 1,000 | ~5,200 | `30000–35200` |
| 3,000 | ~15,600 | `30000–45600` |
| 7,500 | ~30,000 | default `30000–60000` |
| 15,000 | ~78,000 | raise MAX or **shard RTPengine** |

Notes:

- “4 ports/call” is an engineering approximation under anchoring; measure in prod
- Deleted-but-idle sessions briefly hold sockets — leave headroom
- On pool exhaustion: sync `rtpengine_offer` failure → **503 Media Unavailable**; branch failure → **drop** (no media-less offer forwarded)

## CPS & Concurrency (Control Plane)

| Knob | Role |
|---|---|
| Account `max_concurrent` / `max_cps` | Chain admission (Redis Lua `AdmitCall`) |
| Kamailio `children` / NATS workers | Relieve HTTP tier-B blocking |
| Multi-replica gv-core | Call-ID stickiness + Redis `callmeta` |
| JetStream depth | Watch CDR queue under overload |

```text
steady CPS × mean duration(s) ≈ concurrency
e.g. 50 CPS × 120s ≈ 6,000 concurrent (then check the port pool)
```

Form selection: [Deployment](/en/guide/deployment). How to split the media plane in a cluster: [Production cluster architecture](/en/guide/cluster-architecture).

## Firewall Must Match

RTP security-group bounds = `PORT_MIN`–`PORT_MAX` (carrier media → DMZ). After resizing:

1. RTPengine env / Helm values  
2. [Firewall ports](/en/guide/firewall-ports) / cloud SGs  
3. Capacity alert thresholds  

## Multiple RTPengines

When one pool is not enough (multi-instance list supported; validate call-id pin in prod):

```text
target 15,000 full-media
→ default single pool insufficient
→ 2× RTPengine × ~7,500 or enlarge pool + kernel forwarding
```

Kernel `xt_RTPENGINE` is the high-throughput path (Linux hosts); Windows Docker demos do not reach that gauge.

## Monitoring

Watch:

- Active media streams / port utilization (alert ~80%)
- `503 Media Unavailable` rate
- Media RTT over-budget counters (`GvosMediaRTTOverBudget`-class rules)
- Control-plane CPS rejects vs media 503 — separate “money” vs “ports” bottlenecks

## Worksheet

```text
A. Busy-hour full-media concurrency: ______
B. Ports/call: 4 (or measured)
C. Safety factor: 1.3
D. Ports needed = A × B × C = ______
E. Single-host pool enough? Y/N → else RTPengine count = ceil(D / 30000)
F. Busy CPS: ______ ; mean duration s: ______ ; check A ≈ CPS × duration
G. Firewall UDP range: ______–______ matches E
```

## Further Reading

- [Media production readiness](https://github.com/gvos-io/gvos-core/blob/main/docs/media-production-readiness.md)
- [Capacity ladder report](https://github.com/gvos-io/gvos-core/blob/main/docs/bench/capacity-ladder-2026-11-26.md)
- [Benchmarks](/en/product/benchmarks)
- [Firewall ports](/en/guide/firewall-ports)
