# Firewall Port Allowlist

Direction tables for network/security teams. Zones are defined in [production network planning](/en/guide/network-planning). Ports match current `deploy/` defaults; override with env vars in production and update this table.

## Principles

1. **Deny by default** — open only what is listed
2. Public / carrier traffic **hits DMZ only**
3. Trust management ports (PG, NATS, Redis, Prometheus) **never open to Untrust**
4. Keep security groups in sync when ports change

## Default Port Cheat Sheet

| Component | Default | Proto | Notes |
|---|---|---|---|
| Kamailio SIP | `5060` | UDP/TCP | Demo host map often `15060` |
| Kamailio TLS/WSS | `4444` | TCP/TLS | You own certs; production may use `5061` |
| RTPengine media pool | `30000–60000` | UDP | `GVOS_RTPENGINE_PORT_MIN/MAX` |
| RTPengine ng control | `2223` | UDP | **Only** Kamailio → RTPengine |
| gv-core API | `8080` (map often `28080`) | TCP | Admin / internal signaling |
| NATS | `4222` | TCP | Cluster-internal |
| PostgreSQL | `5432` | TCP | Trust only |
| Redis | `6379` | TCP | Trust only |
| Pipecat workers | `5070+` (chosen) | SIP + RTP | Edge-reachable only |
| LiveKit SIP (if used) | `5060` + `10000–20000` | UDP (+SIP) | Prefer host net; internal only |

## Allow by Direction

### A. Carrier / public → DMZ

| Purpose | Ports | Source | Notes |
|---|---|---|---|
| SIP | `5060/udp,tcp` or `5061/tcp` (TLS) | Carrier signaling allowlist | No bare `0.0.0.0/0` |
| RTP / SRTP | `30000–60000/udp` (or narrowed pool) | Carrier media nets | Must match RTPengine |
| WSS softphones (if public) | `4444/tcp` | ZTNA / agent egress | Prefer VPN into Trust |

**Do not open**: `2223`, `8080/28080`, `5432`, `4222`, `6379`, Grafana, SSH (unless a separate bastion policy).

### B. DMZ → Trust (minimal)

| Purpose | Ports | From → To | Notes |
|---|---|---|---|
| Bill-lock / internal API | `8080/tcp` | Kamailio → gv-core | Or NATS RPC as primary |
| NATS (if edge uses bus) | `4222/tcp` | Kamailio → NATS | Creds in URL; not to carriers |
| Media back to humans / agents | agent RTP / worker media | RTPengine → Trust | Required UDP only |
| Outbound to Pipecat / FS / LiveKit SIP | worker `5070+` / FS / livekit-sip | Kamailio → agent subnet | IP allowlist |

**Do not open**: DMZ → PG; DMZ scanning desktop VLANs.

### C. Inside Trust

| Purpose | Ports | Notes |
|---|---|---|
| Softphone → internal Kamailio | `5060` / `4444` | Digest; never peer carriers directly |
| Edge → Pipecat | worker SIP ports | Trunk; see [Pipecat](/en/guide/pipecat) |
| Agent → ASR/LLM/TTS | `443/tcp` etc. | **Separate egress**; no SIP/RTP to public net |
| Console → gv-core | API `8080` | Terminate TLS at the ingress |

### D. Ops bastion (optional)

| Purpose | Advice |
|---|---|
| SSH / kubectl | Bastion CIDR only |
| Grafana / Prometheus | VPN or SSO reverse proxy |
| Recording playback | API presigned URLs — do not expose writable public buckets |

## Example Security Groups

```text
sg-dmz-sip:
  ingress:
    - udp/5060, tcp/5060 from <carrier-signaling-cidrs>
    - udp/30000-60000 from <carrier-media-cidrs>
  egress:
    - tcp/8080 to sg-trust-core
    - tcp/4222 to sg-trust-nats
    - udp/<agent-media> to sg-agent-subnet

sg-trust-core:
  ingress:
    - tcp/8080 from sg-dmz-sip, sg-console
  egress:
    - tcp/5432 to sg-pg
    - tcp/6379 to sg-redis
    - tcp/4222 to sg-nats

sg-agent-subnet:
  ingress:
    - udp/tcp 5070-5099 from sg-dmz-sip
  egress:
    - tcp/443 to <ai-cloud-cidrs>
```

## Deployment Notes

| Form | Watch-outs |
|---|---|
| docker-compose demo | Host maps `15060→5060`, `28080→8080`, `14444→4444` — **not** production public posture |
| compose-ha / Helm | SIP/media via LB or hostNetwork; API on internal Service |
| LiveKit SIP | Large UDP range + host networking → dedicated SG |

## Change Checklist

- [ ] Carrier signaling/media CIDRs in ipallow
- [ ] RTP pool bounds match security groups
- [ ] No DMZ path to PG/Redis
- [ ] Agent SIP ports closed to desktop VLANs
- [ ] Admin/observability not publicly naked
- [ ] TLS port (`4444`/`5061`) rotation documented

## Further Reading

- [Network planning](/en/guide/network-planning)
- [Multi-trunk & ipallow](/en/guide/ipallow-multi-trunk)
- [Capacity & media ports](/en/guide/capacity-media-ports)
- [Deployment](/en/guide/deployment)
- [Operations manual](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
