# Production Cluster Architecture

Recommended production cluster splits and anti-patterns for gvos. Form selection lives in [Deployment](/en/guide/deployment); zoning and firewalls in [Network planning](/en/guide/network-planning).

## Bottom line

- **Default production delivery**: `compose-ha` (two hosts / a few fixed machines) + a fixed SIP LB + co-located or dedicated RTPengine.
- **K8s / Helm**: cloud-native **control plane and stateless signaling** only; keep the **media plane outside the cluster by default** (or a dedicated node pool with `hostNetwork`). Do not ship production media as a plain Deployment + ClusterIP.
- **Split acceptance metrics**: signaling/billing concurrency ≠ full-media concurrency (see [Capacity & media ports](/en/guide/capacity-media-ports)).

## Why “everything behind one K8s Service” fails

SIP embeds **IP:Port in headers and SDP**; RTP also needs **large dynamic UDP ranges** and must stick to one RTPengine instance for the life of a call. That clashes with Kubernetes’ default VIP + DNAT/SNAT + interchangeable pods + per-port declarations:

| Plane | Protocol traits | Orchestration requirement |
|---|---|---|
| Signaling (Kamailio) | Fixed ports (5060/5061/WSS); state can be externalized | UDP/TCP LB OK; must **advertise** the public edge address; no port rewriting |
| Media (RTPengine) | Tens of thousands of contiguous UDP ports; SDP must be honest; per-call stickiness | Must **not** spray mid-call RTP via kube-proxy; prefer an external host pool, or DaemonSet + `hostNetwork` with 1:1 public ports |
| Control (gv-core) | HTTP/NATS; multi-replica needs Call-ID stickiness + Redis | Best fit for Deployment / HPA |
| Storage (PG / NATS / Redis) | Strongly stateful | **External HA** (Patroni / managed / dedicated); the chart intentionally ships none |

So gvos “cloud-native” means **elastic control plane and declarative delivery**, not forcing SBC/media appliances into the pod network.

## Recommended topologies

### A. Production default: compose-ha / fixed hosts (ICP-1)

```
                    [Carrier]
                        │
                   SIP / RTP
                        ▼
              ┌──── DMZ / edge ────┐
              │  SIP LB / DNS SRV  │
              │  Kamailio ×2+      │
              │  RTPengine ×1..M   │  ← host networking or dedicated NIC; fixed port pool
              └─────────┬──────────┘
                        │ internal control / media return
              ┌─────────▼──────────┐
              │  gv-core ×1..N     │  ← N>1 needs Redis + Call-ID stickiness
              │  NATS ×3 (recommended) │
              │  PG primary/standby or Patroni │
              │  Redis / Console   │
              └────────────────────┘
```

Checklist:

1. Before go-live: **3-node NATS**, **SIP front-door LB**; promote PG to Patroni when RTO demands it (`deploy/patroni/`).
2. Kamailio is stateless: the SIP LB usually **does not** need Call-ID stickiness; gv-core multi-replica does.
3. Multiple RTPengines: pin selection (e.g. call-id hash); drain new calls before shrink—**never** HTTP-style HPA downscale on media.
4. Hardware baseline (aligned with benches): media ≈ 16 vCPU / 32GB / 10GbE; signaling ≈ 8 vCPU / 16GB.

### B. Large / SaaS: hybrid K8s (recommended)

```
┌──────────── K8s cluster (Trust / control) ────────────┐
│  gv-core Deployment (HPA)                             │
│  Kamailio Deployment + SIP UDP/TCP LoadBalancer       │  ← advertise = LB/VIP
│  (optional) observability, Console API                │
│  default: no full-media RTPengine path inside the CNI │
└─────────────────────┬─────────────────────────────────┘
                      │ ng control (e.g. 2223/udp)
                      ▼
┌──────────── Media node pool (DMZ) ────────────────────┐
│  RTPengine ×M on bare metal / VMs / dedicated nodes   │
│  + hostNetwork; public IP:Port ≡ process listen ports │
│  optional xt_RTPENGINE kernel forwarding              │
└───────────────────────────────────────────────────────┘
        PG / NATS / Redis → outside the app cluster
```

Helm (`deploy/helm/gvos`) already assumes this: external `database.dsn` / `nats.url` / `redis.url`; `media.rtpengine.host` points at the media pool. The chart still owes a production rtpengine DaemonSet / cfg rendering—**do not treat raw `deploy/k8s/04-rtpengine.yaml` as production media** (ng-only, bench-oriented, no real RTP exposure).

### C. Optional: in-cluster media (dedicated nodes only)

Use only if ops accept:

- DaemonSet (or one instance per node) + **`hostNetwork: true`**
- Fixed RTP port slices per node; advertise **node public IPs**
- Avoid overlay on the media path
- No ClusterIP load-balancing of in-call RTP; Kamailio keeps an explicit rtpengine set

This is a traditional network element scheduled by Kubernetes—not a stateless microservice.

## Stickiness (do not conflate)

| Traffic | Stickiness | Notes |
|---|---|---|
| Carrier → Kamailio | Usually **none** | Stateless edge; advertise + mirrored config |
| Edge → gv-core `/v1/call/*` | **Call-ID stickiness** (primary) | Also set `GVOS_REDIS_URL`; `callmeta`/`callsettled` backstop |
| Kamailio → RTPengine | **Instance pinning** (e.g. call-id hash) | RTP must not move mid-call |
| Browser / API Ingress | Normal HTTP policy | Unrelated to SIP media |

## Anti-patterns (do not promise)

1. **Helm install = carrier-ready full media** — media DaemonSet / chart hardening are still on the roadmap; accept media via topology B/C separately.
2. **RTPengine Deployment exposing only ClusterIP:2223** — fine for signaling benches; real RTP fails on port ranges and SDP honesty.
3. **Autoscaling media replicas down** — drops in-flight calls.
4. **LB/Service port rewriting for SIP or RTP** — Contact/SDP disagree with arrival ports → one-way audio.
5. **Selling signaling CPS / no-media concurrency as full-media or recording-on capacity** — default pool `30000–60000` ≈ **~7,500** full-media calls per instance; recording adds transcode + disk/OSS (see capacity guide and [Benchmarks](/en/product/benchmarks)).
6. **Flat network for DMZ + ledger** — breaks the [four-zone model](/en/guide/network-planning); use an edge node pool / NetworkPolicy, or keep SBC/media out of the business cluster.

## Split SLAs (delivery language)

| Plane | Elasticity | Failure semantics |
|---|---|---|
| Control (gv-core) | Multi-replica + Redis + Call-ID LB | Rolling OK; double-charge guards if stickiness slips |
| Signaling (Kamailio) | Multi-replica + SIP LB | Pod churn mainly hits **new** calls; bridged media can survive signaling restart |
| Media (RTPengine) | Add nodes + drain | Instance loss = media loss for calls on that instance |
| Storage | Patroni / managed / NATS cluster | Independent RPO/RTO |

Keep runbooks separate: a media alert should not default to `kubectl scale`.

## Phased recommendation

| Phase | Architecture | Must-haves |
|---|---|---|
| POC / demo | single-host `docker-compose` | demo credentials only |
| First production (now) | **Topology A** | NATS×3, SIP LB, full-media drill, HA drill archive |
| Large / SaaS | **Topology B** (+ C if needed) | external PG/NATS/Redis; media pool; advertise + no port rewrite acceptance |
| High media throughput | Linux + `xt_RTPENGINE` | see core `docs/media-production-readiness.md` |

## Go-live checklist

- [ ] Four zones (or equivalent): carriers only touch DMZ
- [ ] SIP/RTP security-group bounds match the real port pool; no management ports to carriers
- [ ] Kamailio Contact/SDP advertise only DMZ LB or node public addresses
- [ ] RTPengine external or hostNetwork; public ports not remapped
- [ ] gv-core N>1 ⇒ Redis + Call-ID stickiness
- [ ] Acceptance report lists **signaling/billing** and **full-media** numbers separately
- [ ] Separate scale/drain runbooks for media vs signaling/control

## Further reading

- [Deployment](/en/guide/deployment) — compose / HA / Helm and hardening
- [Network planning](/en/guide/network-planning) — DMZ / Trust / agent subnet
- [Capacity & media ports](/en/guide/capacity-media-ports) — ~7,500 ceiling and sharding
- [Firewall ports](/en/guide/firewall-ports)
- [Deployment plan (core)](https://github.com/gvos-io/gvos-core/blob/main/docs/deployment-plan.md) · [Media production readiness](https://github.com/gvos-io/gvos-core/blob/main/docs/media-production-readiness.md)
