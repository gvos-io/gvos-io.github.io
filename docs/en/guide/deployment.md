# Deployment

gvos-core's `deploy/` offers a full spectrum of forms from single-host demo to K8s production. Choose by capacity and availability targets:

![Deployment form selection](/images/deployment-forms-en.svg)

## Form Selection

| Form | Location | Fit | Key composition |
|---|---|---|---|
| **docker-compose (single host)** | `deploy/docker-compose.yml` | Demo / minimal production replica | gv-core + Kamailio + RTPengine + demo gateway + PG + NATS 3-node R3, **RPC tier A** |
| **compose-ha (two hosts)** | `deploy/compose-ha.yml` | Primary two-host HA | PG primary + hot standby, dual stateless Kamailio, gv-core pair (HTTP tier B) |
| **Patroni reference topology** | `deploy/patroni/` | PG automatic failover | 3-node Patroni + etcd election + HAProxy read/write entry (15433) |
| **Helm (K8s)** | `deploy/helm/gvos/` | K8s clusters | gv-core Deployment + stateless Kamailio signaling group + SIP/API Service; DB external by default |
| **K8s raw manifests** | `deploy/k8s/` | K8s without Helm | 00-ns → 07-obs: pg / redis+nats / gv-core / rtpengine / kamailio / demo-gw / observability |

```bash
# Single host
bash scripts/demo-up.sh

# Two-host HA (failover drill in test/ha/drill.sh)
docker compose -f deploy/compose-ha.yml up -d

# Helm
helm install gvos deploy/helm/gvos --set database.dsn=...
```

The console [gvos-console](https://github.com/gvos-io/gvos-console) ships its own compose in `deploy/`: console-postgres + console-api (:8000) + console-web (:8088), talking to core via `GVOS_CORE_BASE_URL`.

## How to Split a Production Cluster

The form table answers “which YAML”; **how to split planes in production** is documented in [Production cluster architecture](/en/guide/cluster-architecture). Summary:

| Decision | Recommendation |
|---|---|
| Default delivery | **compose-ha** + SIP LB + fixed/dedicated RTPengine |
| K8s / Helm | Control plane + stateless signaling in-cluster; **media external by default** (or dedicated nodes with `hostNetwork`) |
| Storage | PG / NATS / Redis as **external HA** — the chart does not ship a production DB |
| Acceptance | Report signaling/billing and full-media concurrency **separately** |

`deploy/k8s/04-rtpengine.yaml` is bench-oriented (ng control only, no real media exposure). Read topologies B/C in the cluster architecture guide before production media on Kubernetes.

## Multi-Replica Essentials

Multi-replica gv-core is unblocked (Call-ID stickiness + Redis remote settlement). For production multi-replica:

- **Call-ID stickiness** at the load balancer (primary path)
- Set `GVOS_REDIS_URL` (unset = single-replica in-memory semantics)
- On stickiness loss, Redis `callmeta`/`callsettled` backs a single remote settle (SETNX prevents double charging)

## Production Hardening Checklist

Must be handled before going live (full checklist in the [operations manual](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)):

| Category | Point | Why |
|---|---|---|
| Credentials | admin token `dev-admin-token` → API keys; DB password `gvos_dev` | demo defaults; dev credential use fires a critical alert |
| Kernel | `net.core.rmem_default=4MB` | measured: 416KB loses packets at 200CPS |
| Network | security groups open only necessary signaling/media/API ports | default exposure is too wide (e.g. Grafana 28080) |
| TLS | certificates not distributed with the repo; self-sign or mount real ones | `openssl req -x509 -newkey rsa:2048 …` below |
| K8s signaling | SIP LB must **not rewrite ports**; Kamailio **advertise** = LB/VIP; sysctl (e.g. `rmem`) via initContainer/node config | SIP self-describes addresses; Pod IPs are not enough |
| K8s media | RTPengine on an **external host pool**, or DaemonSet + `hostNetwork` with 1:1 public ports; never ClusterIP-spray RTP | large UDP ranges + per-call stickiness do not fit the pod network |

```bash
openssl req -x509 -newkey rsa:2048 -nodes -keyout kamailio-key.pem \
  -out kamailio-cert.pem -days 365 -subj "/CN=gvos.local"
```

The admin API has built-in rate limiting (`GVOS_RATE_BURST` / `GVOS_RATE_RPS`, 0=off); tighten further at the ingress layer.

## Capacity Reference

“Measured” below means **signaling + billing, no real RTP, no recording I/O** unless stated otherwise (see [Benchmarks](/en/product/benchmarks)). Full-media and recording-on need separate acceptance — do not reuse the same numbers.

| Target | Suggested form | Gauge |
|---|---|---|
| ≤ 100CPS / 2,000 concurrent | single-host compose (cloud 4-core, same-host loadgen) | signaling+billing · no media · no recording load |
| Higher signaling concurrency / cluster | multi-replica + Redis + Call-ID-sticky LB | same; dev ladder reached ~20k signaling lines |
| Full-media concurrency | dedicated RTPengine + port pool per [capacity guide](/en/guide/capacity-media-ports) | **retest**; ~7,500 calls / default single pool |
| Recording-on concurrency | compose `profile: recording` or prod pipeline + disk/OSS budget | **retest**; do not extrapolate 2000 / 20k lines |
| 200k registrations | regtable built for it (ECS measured 99.78%) | registration plane (not call media) |

## Further Reading

- [Production cluster architecture](/en/guide/cluster-architecture) — compose-ha vs hybrid K8s, stickiness, anti-patterns, go-live checklist
- [Production network planning](/en/guide/network-planning) — zoning, agent/Pipecat placement, firewall principles
- [Capacity & media ports](/en/guide/capacity-media-ports) — signaling vs ~7,500 full-media ceiling
- [Voice agent options](/en/guide/voice-agents) — Pipecat / LiveKit / FreeSWITCH
- [Deployment plan](https://github.com/gvos-io/gvos-core/blob/main/docs/deployment-plan.md) · [Operations manual](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
- [Benchmarks](/en/product/benchmarks.md) — measured data per form
