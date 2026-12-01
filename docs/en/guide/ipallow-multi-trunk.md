# Multi-Trunk & IP Allowlist Ops

The first gate for carrier / gateway / softphone sources is **ipallow** (source-IP CIDR admission): default deny; misses become edge 403. Multi-trunk is **CIDR segmentation + non-overlapping DID ranges** — not a trunk id on the DID row.

## Semantics

| Rule | Behavior |
|---|---|
| Default | **deny**: empty list or no allow match → 403 |
| deny vs allow | **deny wins** (exception semantics) |
| Clearing the set | Requires `confirm_empty:true`, else **409 CONFIRM_REQUIRED** |
| Persistence | PG `settings.ip_allowlist` |
| Edge sync | NATS `gvos.cfg.reload` + ~30s `GET /v1/internal/ipallow-snapshot` |
| Cold start | `GVOS_IPALLOW_BOOT_GRACE` default **90s fail-open**, then **fail-closed** + periodic L_ERR |

Edge env: `GVOS_CORE_HOST`, `GVOS_INTERNAL_TOKEN` (must match gv-core).

## Admin API

```bash
curl -X POST -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"rules":[
    {"id":"carrier-a","cidr":"203.0.113.0/28","action":"allow"},
    {"id":"carrier-b","cidr":"198.51.100.0/27","action":"allow"},
    {"id":"bad-host","cidr":"203.0.113.66/32","action":"deny"}
  ]}' \
  http://<gv-core>:8080/v1/admin/ipallow

curl -H "Authorization: Bearer <token>" http://<gv-core>:8080/v1/admin/ipallow

curl -X POST -H "Authorization: Bearer <token>" \
  -d '{"remove_id":"bad-host"}' \
  http://<gv-core>:8080/v1/admin/ipallow

curl -X POST -H "Authorization: Bearer <token>" \
  -d '{"rules":[],"confirm_empty":true}' \
  http://<gv-core>:8080/v1/admin/ipallow
```

Compose smoke tests often need the Docker bridge CIDR (e.g. `172.19.0.0/16`) allowed first — empty DB = default deny.

## Multi-Trunk Template

| Trunk | Signaling CIDR | Media nets (firewall) | DID range | Notes |
|---|---|---|---|---|
| Carrier A primary | `a.a.a.0/28` | Open to RTPengine pool | `8621…` | ipallow allow |
| Carrier A backup | `a.a.a.16/28` | Same | Same or DR numbers | May share DIDs |
| Carrier B | `b.b.b.0/27` | Separate media CIDR | **Non-overlapping** | Avoid billing disputes |
| Office / VPN agents | `c.c.c.0/24` | Agent RTP | Extension domain | Do not mix with carriers |
| Quarantine | `/32` | — | — | `action:deny` |

Principles:

1. **Trust in ipallow, routing in DID / gateways**
2. Prefer **non-overlapping DID prefixes** per carrier
3. Keep firewall allowlists **in lockstep** with ipallow ([firewall ports](/en/guide/firewall-ports))
4. Quarantine with `/32 deny` — do not wipe the whole table casually

## With DID / Agents

```
Carrier A CIDR ──allow──► DMZ Kamailio ──DID Resolve──► user / external / media_agent
Carrier B CIDR ──allow──┘
```

- Inbound billing still locks `did.account_id` per [DID inbound](/en/guide/did-inbound)
- When Pipecat / LiveKit are `external` + `gw_id`, **source admission is still the carrier CIDR**, not the worker IP
- Softphone REGISTER sources need allow (or listen only on internal interfaces)

## Troubleshooting

| Symptom | Check |
|---|---|
| All calls 403 | Empty ipallow; source IP not allowed; past 90s grace without snapshot |
| One carrier fails | Real post-NAT signaling IP vs CIDR; capture source address |
| Changes ignored | NATS / internal token; wait for snapshot; Kamailio IPALLOW logs |
| Brief allow then deny after boot | Expected grace → fail-closed; confirm snapshot loaded |
| Intentional empty deny-all | Must send `confirm_empty:true` |

## Go-Live Checklist

- [ ] Every trunk signaling CIDR allowed; media CIDRs in SGs
- [ ] At least one deny quarantine drill recorded
- [ ] Empty-set guard verified in staging (no confirm → 409)
- [ ] Edge `GVOS_INTERNAL_TOKEN` not demo default
- [ ] DID↔trunk mapping archived in the runbook
- [ ] Matches [network planning](/en/guide/network-planning) zones

## Further Reading

- [Operations manual · IP allowlist](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
- [Firewall ports](/en/guide/firewall-ports)
- [DID inbound](/en/guide/did-inbound)
