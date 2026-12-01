# Production Network Planning

Agents, Pipecat voice workers, and the control plane usually sit on the enterprise intranet; carrier SIP trunks sit outside. This page gives a zoning model, attachment modes, and firewall principles aligned with the gvos rule: **only the edge signaling/media plane is exposed publicly**.

## Goals

1. **Carriers only ever touch the DMZ** (edge Kamailio + RTPengine)
2. **Human agents and Pipecat only live in Trust** (internal SIP endpoint plane)
3. **Money plane stays inside** (gv-core / PG / Redis in Trust only)
4. **Minimal, audited allowlists** between zones

## Four-Zone Model

| Zone | Place | Exposure |
|---|---|---|
| **Untrust / carrier** | SIP trunks, public or leased-line peers | Must not reach any internal business system |
| **DMZ / edge** | Public-facing Kamailio (SBC), RTPengine, edge LB | Only zone allowed to peer with carriers |
| **Trust / business LAN** | gv-core, NATS, Redis, PG, Console, recording gateway | Agents and admin UI |
| **Agent subnet** (slice of Trust) | Pipecat workers, optional LiveKit SIP | Dialed only by the edge; separated from agent desktops |

```
[Carrier SIP Trunk]
        │ leased line / IPsec / SIP-TLS
        ▼
┌──────────── DMZ ────────────┐
│  Edge LB                    │
│  Kamailio (SBC) ×N          │  ← topology hiding, IP allowlist
│  RTPengine ×M               │  ← media anchoring, NAT, SRTP
└─────────────┬───────────────┘
              ▼
┌──────────── Trust ──────────────────────┐
│  gv-core / NATS / Redis / PG / Console  │
│  Internal SIP / registration entry      │
│     ├─ Softphones / WebRTC gateway      │
│     └─ Agent subnet: Pipecat / LiveKit  │
└─────────────────────────────────────────┘
```

## Internal SIP Endpoint Plane

Human agents and Pipecat share Trust but attach differently:

| Endpoint | Recommended attachment | Routing | Network rule |
|---|---|---|---|
| **Softphone** | REGISTER + Digest | extension routing | Trust only; never dial carriers directly |
| **Pipecat (production)** | **Unregistered trunk** (`reg_interval=0`) | `gateways` + `GW_DISPATCH` / `gw_id` | Listen ports open only to the edge |
| **Pipecat (optional)** | REGISTER | needs edge `lookup("location")` | After a unified extension plane exists |
| **LiveKit SIP** | Static gateway | single or multi-instance gateway rows | Host networking / large UDP range; internal only |

Today the edge invite path does not `lookup(location)`: **production Pipecat defaults to trunk gateways**. See [Pipecat integration](/en/guide/pipecat).

## Path Planning

### Carrier → DMZ

- SIP: prefer TCP/TLS `5061`, or UDP `5060`; source IP allowlist = carrier signaling addresses
- RTP/SRTP: fixed UDP pool matching RTPengine; open only to carrier media nets
- Admin/SSH/Prometheus/Grafana: **deny** from the carrier side

### DMZ → Trust (minimal set)

- Kamailio → gv-core: `/v1/call/*` or NATS RPC (`X-GVOS-Internal`)
- Config mirrors: gateway-snapshot, ipallow
- RTPengine ↔ agent/human media: only required UDP ranges
- **Deny**: DMZ → PG; DMZ scanning agent desktops

### Agents → Trust

- Humans: SIP register or WSS; HTTPS Console / CTI
- Pipecat: edge outbound to worker ports; ASR/LLM/TTS via a separate egress
- **Deny**: direct carrier peering; agent SIP ports open to the desktop VLAN

## Carrier Access Options

| Scenario | Prefer | Notes |
|---|---|---|
| Primary production | **Leased line + DMZ SBC** | Stable latency, auditable |
| No leased line | **IPsec / SSL VPN into DMZ** | Terminate VPN in DMZ, not the business LAN |
| Internet fallback | **SIP over TLS + SRTP** | IP allowlist + cert checks |
| Remote humans | **Enterprise VPN / ZTNA → Trust** | Do not expose softphones as public UACs |

Never register softphones or Pipecat workers straight to the carrier — that punches through isolation.

## Security Baseline

1. **Topology hiding**: Contact/SDP expose DMZ addresses only
2. **Media anchoring**: prefer forced RTPengine in isolated deployments
3. **Failure domains**: a DMZ breach must not yield PG/ledger access
4. **Segmented observability**: carrier / bridge / agent legs separately
5. **HA**: dual Kamailio + multi RTPengine; leased-line failover or dual carriers

## Rollout Order

1. Draw the four zones and asset list
2. Decide carrier interconnect and address tables
3. Deploy DMZ Kamailio + RTPengine
4. Deploy Trust gv-core and internal agent entry with allowlists only
5. Bridge carrier ↔ human/AI legs; load-test media ports
6. Certificate rotation, port-pool alerts, leased-line and DMZ-compromise drills

## Related Guides

| Need | Doc |
|---|---|
| Firewall allowlist | [Firewall ports](/en/guide/firewall-ports) |
| Multi-carrier CIDR / admission | [Multi-trunk & ipallow](/en/guide/ipallow-multi-trunk) |
| Carrier DID inbound billing | [DID inbound](/en/guide/did-inbound) |
| Concurrency & RTP pool sizing | [Capacity & media ports](/en/guide/capacity-media-ports) |
| Balance-exhaustion acceptance | [Teardown drills](/en/guide/teardown-drill) |
| Phone ↔ AI 1:1 | [Pipecat](/en/guide/pipecat) |
| Browser / multi-party rooms | [LiveKit](/en/guide/livekit) |
| AI → human | [Transfer to human](/en/guide/transfer-human) |
| IVR / queue / supervisor monitor | [FreeSWITCH](/en/guide/freeswitch) |
| Recording placement | [Recording & compliance](/en/guide/recording-compliance) |
| How to choose | [Voice agent options](/en/guide/voice-agents) |

## Alignment with Cluster Topology

On **compose-ha**, the four zones usually map to DMZ hosts + Trust hosts. On **Kubernetes**, do not put carrier media and the ledger on one flat CNI. Prefer:

- Edge Kamailio / RTPengine: DMZ host pool, or an edge node pool with `hostNetwork` (media)
- gv-core / PG / Redis / NATS: Trust cluster or managed external services
- Stickiness, anti-patterns, and go-live checks: [Production cluster architecture](/en/guide/cluster-architecture)

## Further Reading

- [Deployment](/en/guide/deployment) — compose / HA / Helm and hardening
- [Production cluster architecture](/en/guide/cluster-architecture) — hybrid K8s, external media, go-live checklist
- [Operations manual](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
- [Architecture overview](/en/architecture/overview)
