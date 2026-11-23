# Deployment

gvos-core's `deploy/` offers a full spectrum of forms from single-host demo to K8s production. Choose by capacity and availability targets:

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

## Multi-Replica Essentials

Multi-replica gv-core is unblocked (Call-ID stickiness + Redis remote settlement). For production multi-replica:

- **Call-ID stickiness** at the load balancer (primary path)
- Set `GVOS_REDIS_URL` (unset = single-replica in-memory semantics)
- On stickiness loss, Redis `callmeta`/`callsettled` backs a single remote settle (SETNX prevents double charging)

## Production Hardening Checklist

Must be handled before going live (full checklist in the [operations manual](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)):

- **Replace demo credentials**: admin token `dev-admin-token` → API keys; DB password `gvos_dev`
- **UDP buffers**: `net.core.rmem_default=4MB` (measured: 416KB loses packets at 200CPS)
- **Network convergence**: security groups open only necessary signaling/media/API ports (e.g. tighten 28080/Grafana)
- **TLS certificates**: not distributed with the repo; self-sign at deploy time:
  ```bash
  openssl req -x509 -newkey rsa:2048 -nodes -keyout kamailio-key.pem \
    -out kamailio-cert.pem -days 365 -subj "/CN=gvos.local"
  ```
- K8s form: RTPengine/Kamailio on hostNetwork, node sysctls via initContainer
- The admin API has no built-in rate limiting — do it at the ingress layer

## Capacity Reference

| Target | Suggested form |
|---|---|
| ≤ 100CPS / 2,000 concurrent | single-host compose (measured to spec) |
| 6,000-concurrent cluster target | multi-replica + Redis + Call-ID-sticky LB |
| 200k registrations | regtable built for it (ECS measured 99.78%) |

## Further Reading

- [Deployment plan](https://github.com/gvos-io/gvos-core/blob/main/docs/deployment-plan.md) · [Operations manual](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
- [Benchmarks](/en/product/benchmarks.md) — measured data per form
