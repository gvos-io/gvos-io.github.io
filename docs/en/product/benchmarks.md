# Benchmarks

Every gvos performance number comes from reproducible measurement; methodology and raw data are public in the [gvos-core bench docs](https://github.com/gvos-io/gvos-core/tree/main/docs/bench). Test environments: a **dev machine** (Windows Docker Desktop, full stack incl. signaling+media+billing) and an **Alibaba Cloud 4-vCPU ECS** (same-host loadgen).

## Key Metrics

| Metric | Dev machine | Cloud ECS 4-core |
|---|---|---|
| Full stack 100CPS × 10k calls | **10000/10000** (PDD p99 5ms) | **100%** (PDD p99 4ms) |
| bill-lock RPC | p50 2.8ms (3-node R3) | p99 4-6ms |
| Concurrent calls | **9,853 online** (ample CPU headroom) | **2,000 precisely held** (duration=61s all correct) |
| 200k registrations | — | **199,552/200,000 = 99.78%** @36/s × 95min |
| Reconciliation | CDR = ledger, zero per-cent drift (multiple 10k-call rounds) | same |

## Billing Hot Path

Single-replica call-start microbenchmark (post-optimization, compose single host, 3-round median):

![Billing hot path, before vs after](/images/benchmarks-hotpath-en.svg)

| Metric | Baseline | Optimized | Delta |
|---|---|---|---|
| Start+End (ledger path) | ~348µs/op | ~226µs/op | **-35% latency / +52% throughput** |
| E2E 300 CPS tier p99 | 165.9ms | 136.1ms | -18% |
| E2E 600 CPS tier p99 | 350.6ms | 271.4ms | -23% |

The single-lock ceiling rose from ~470 CPS to ~4,300 ops/s (microbenchmark); horizontal multi-replica scaling is no longer bound by this lock.

## Honest Disclaimers

- The 200CPS+ measurement ceiling is **the load generator self-limiting** (SIPp/bridge) — stack-side counters all green, CPU < 30%; the full capacity matrix for production Linux + horizontal scaling is in the [cloud ceiling report](https://github.com/gvos-io/gvos-core/blob/main/docs/bench/cloud-ceiling-2026-11-21.md)
- The signaling edge has passed 100CPS full-stack / 2000 concurrent / 200k registration stress; after architecture fixes, 10 SIPp rounds scored **3999/4000 ≈ 99.975%**; the 300CPS+ PRD target needs a retest with loadgen separated from the stack under test
- Admin token defaults to `dev-admin-token` and the DB password to `gvos_dev` — demo defaults that **must be replaced in production**

## Report Catalog

The full bench report family (gvos-core repo, `docs/bench/`):

- Self-test report (130 items) · acceptance report v0.3 · RPC-tier verification
- 10-round defect stress ×2 · 100CPS fix finale
- Capacity baseline vs bare Kamailio · ceiling report · cloud ECS ceiling + 200k registrations
- Penetration self-audit · SRTP/DTLS verification plan

## Further Reading

- [Bench docs directory](https://github.com/gvos-io/gvos-core/tree/main/docs/bench) — all reports in full
- [Deployment](/en/guide/deployment.md) — deployment forms per capacity target
