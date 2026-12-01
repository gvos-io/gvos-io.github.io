# Benchmarks

Every gvos performance number comes from reproducible measurement; raw reports live in the [gvos-core bench docs](https://github.com/gvos-io/gvos-core/tree/main/docs/bench). **Read the gauge first**: no-media ≠ full-media; recording off ≠ recording on. Mixing them turns “signaling/billing passed” into a false “same concurrency with media + recording.”

## Test environment & conditions (required)

| Item | Dev machine | Cloud ECS 4-core |
|---|---|---|
| Host | Windows + Docker Desktop (multi-core laptop class) | Alibaba Cloud ECS **4 vCPU / ~7GB**, Alibaba Cloud Linux |
| Stack | docker compose full stack (Kamailio + gv-core + RTPengine + PG + Redis + NATS) | same |
| Loadgen | SIPp / custom regload, **same host as SUT** | same (loadgen contends for cores → lower measurable CPS) |
| Primary scenario | `hold60` / ladder: INVITE→200→ACK→hold→BYE | same |

| Dimension | What the published scale numbers cover | Notes |
|---|---|---|
| **Media** | **No real RTP** (SIPp does not send/receive media; SDP may lightly anchor via rtpengine) | “2000 / 9853 / ~20k concurrent lines” are all this gauge |
| **Recording** | **No encode/upload load** (feature path tested separately; not the capacity tier) | Recording on = fork + pcap/MP3 + disk/OSS — not comparable to no-media |
| **Billing / reconcile** | On (bill-lock, CDR, ledger match as quality gates) | Control-plane correctness, not a media gate |
| **Full media** | Small functional / port-behavior checks; **no 4-core scale number at this gauge** | Hard ceiling via port pool (~7,500 calls / default single pool) |
| **Recording at scale** | **Not a public capacity commitment** | Functional path in recording docs; capacity needs a separate campaign |

One line: **table CPS / concurrency = signaling + billing, no real media, no recording I/O.**

## Key metrics (signaling+billing · no real media · no recording load)

| Metric | Dev machine | Cloud ECS 4-core |
|---|---|---|
| Full-stack 100CPS batches | **10000/10000** (PDD p99 5ms) | **100%** (PDD p99 4ms; see cloud ceiling batches) |
| bill-lock RPC | p50 2.8ms (3-node R3) | p99 4-6ms |
| Concurrent calls (~60s hold) | **9,853 online** (ample CPU headroom) | **2,000 precisely held** (duration=61s all correct) |
| 200k registrations | — | **199,552/200,000 = 99.78%** @36/s × 95min |
| Reconciliation | CDR = ledger, zero per-cent drift | same |

The dev machine also reached ~**20k concurrent signaling lines** on the same no-media / no-recording gauge ([capacity ladder](https://github.com/gvos-io/gvos-core/blob/main/docs/bench/capacity-ladder-2026-11-26.md)). The cloud 4-core “promisable” **2000** is a **conservative same-host-loadgen commitment**, not a stack hard ceiling (stack CPU often &lt;30% in those runs).

## Full media / recording on: do not reuse the table

| Gauge | Extra cost | Public status |
|---|---|---|
| No-media signaling+billing | Session state, Redis locks, CDR | **Table numbers apply** |
| Full media (bidirectional RTP) | Port pool (~4 ports/call), forward CPU, bandwidth, buffers | Sizing in [Capacity & media ports](/en/guide/capacity-media-ports); not co-measured at 4-core with the table |
| Recording on | Above + fork, transcode, disk/object I/O | Feature path works; **do not extrapolate 2000 / 20k lines** |

## Billing Hot Path

Single-replica call-start microbenchmark (post-optimization, compose single host, 3-round median; **no SIP edge, no RTP**):

![Billing hot path, before vs after](/images/benchmarks-hotpath-en.svg)

| Metric | Baseline | Optimized | Delta |
|---|---|---|---|
| Start+End (ledger path) | ~348µs/op | ~226µs/op | **-35% latency / +52% throughput** |
| E2E 300 CPS tier p99 | 165.9ms | 136.1ms | -18% |
| E2E 600 CPS tier p99 | 350.6ms | 271.4ms | -23% |

The single-lock ceiling rose from ~470 CPS to ~4,300 ops/s (microbenchmark); horizontal multi-replica scaling is no longer bound by this lock.

## Honest Disclaimers

- The 200CPS+ measurement ceiling is often **the load generator self-limiting** (SIPp / same-host contention) — stack-side counters green, CPU &lt; 30%; see the [cloud ceiling report](https://github.com/gvos-io/gvos-core/blob/main/docs/bench/cloud-ceiling-2026-11-21.md)
- Signaling edge has passed 100CPS / 2000 concurrent (4c promisable) / 200k registrations; higher CPS needs **loadgen separated from the SUT**
- Admin token defaults to `dev-admin-token` and DB password to `gvos_dev` — demo defaults that **must be replaced in production**

## Report Catalog

Full bench family (gvos-core `docs/bench/`):

- Self-test (130 items) · acceptance v0.3 · RPC-tier verification
- 10-round defect stress ×2 · 100CPS fix finale
- Capacity baseline vs bare Kamailio · ceiling report · cloud ECS ceiling + 200k registrations
- Capacity ladder (~20k signaling lines) · penetration self-audit · SRTP/DTLS plan

## Further Reading

- [Bench docs](https://github.com/gvos-io/gvos-core/tree/main/docs/bench) — all reports
- [Capacity & media ports](/en/guide/capacity-media-ports) — signaling / full-media / recording split
- [Deployment](/en/guide/deployment.md) — forms per capacity target
