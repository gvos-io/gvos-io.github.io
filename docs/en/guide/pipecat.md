# Integrating with Pipecat

**Recommended path**: hang AI agents on the existing gvos gateway model with Pipecat’s native `SIPTransport` in **trunk** mode — Kamailio → RTPengine → Pipecat worker **direct**, no LiveKit, no FreeSWITCH.

Spike already proved e2e: SIPp → Kamailio → rtpengine → pipecat worker with a 60s billed CDR. Pitfalls and code live in the core planning doc.

## When to Choose Pipecat

| Fit | Prefer something else |
|---|---|
| Phone ↔ AI **1:1** calls | Browser / WebRTC same room → [LiveKit](/en/guide/livekit) |
| Fewer hops / codec round-trips | Complex IVR / ACD / supervisor monitor → [FreeSWITCH](/en/guide/freeswitch) |
| PCMU straight into VAD→ASR→LLM→TTS | Room-level Egress including WebRTC legs |

Selection matrix: [Voice agent options](/en/guide/voice-agents).

## Target Topology

```
                        ┌─ signaling: Kamailio ──┐
tenant/agent/carrier ─INVITE─►                    │ BILL_LOCK (billing/risk/CDR unchanged)
                        └─ media: rtpengine ◄────┘
                                        │
                                        │ RTP (PCMU/8000)
                                        ▼
                       Pipecat worker ×N (trunk, :5070+)
                       SIPTransport → VAD → ASR → LLM → TTS
```

- Workers have **zero gv-core API dependency** — they are media peers only
- Public exposure is Kamailio only; worker ports stay internal ([network planning](/en/guide/network-planning))

## Attachment: Trunk vs Register

| Mode | Mechanism | gvos side | Advice |
|---|---|---|---|
| **Trunk (unregistered)** | `reg_interval=0`, peer dials listen port | `gateways` rows | **Production default** |
| **Registered** | REGISTER to SIP server | needs edge `lookup("location")` | After unified extension routing exists |

The current invite pipeline does not look up location — **REGISTER alone will not receive inbound routing**. Spike/production use trunk.

## Mounting: Worker Pool = Gateway Pool

```json
PUT /v1/admin/gateways
{
  "gateways": [
    {
      "id": "agent-1",
      "name": "pipecat worker 1",
      "sip_addr": "agent-1.trust.local:5070",
      "priority": 0,
      "enabled": true
    },
    {
      "id": "agent-2",
      "name": "pipecat worker 2",
      "sip_addr": "agent-2.trust.local:5071",
      "priority": 1,
      "enabled": true
    }
  ]
}
```

- Broadcast via `gvos.cfg.reload` → `GW_DISPATCH` — **no new edge code**
- No answer → existing `GW_FAILOVER` breaker + next row
- Prefer K8s Service / stable DNS over drifting container IPs
- Leave `Prefixes` / `CostRate` empty (not LCR destinations)

## Call Flows

### Outbound (extension → agent)

1. Tenant phone REGISTER + Digest, dials agent number range
2. Edge: IP allowlist → bans → blacklist → Digest → BILL_LOCK → optional recording
3. `GW_DISPATCH` picks worker → INVITE → `auto_answer` → 200 → answer → interim
4. BYE → CDR → PG

**Billing semantics unchanged.** Reject/crash ⇒ no answered charge.

### Inbound (carrier DID → agent)

Shared Phase 2 platform work:

1. DID table + lock account by callee (trunk has no Digest caller account)
2. BILL_LOCK response carries `gw_id` (or equivalent) to a Pipecat gateway
3. Same media path as outbound

### Transfer to human (Phase 3)

Worker `sip_refer` / `sip_attended_transfer` → REFER at edge → human DID; new CDR / new charge.

## Production Notes (from spike)

1. **One transport instance per call**; design per-call rebuild or one-call Pod lifecycle
2. **Listen port**: historically needed a baresip `sip_listen` monkey-patch — drop when upstream API lands
3. Set **`net_interface`** so Via/Contact/SDP are not `0.0.0.0`
4. Worker `(user, domain)` must claim the R-URI the edge preserves
5. **`auto_answer` only works while a Pipeline task is running**
6. ASR/LLM/TTS egress separately from the agent subnet

Skeleton: `gvos-core` `deploy/agent-worker/` (`bot.py` + Dockerfile).

## Red Lines

1. Do not promote mediamain into the agent media plane
2. Pipecat never touches the money plane
3. Do not skip DID account semantics on carrier trunks
4. Public exposure is Kamailio only
5. Ship Pipecat as a separate container — not in the gv-core dependency tree

## Further Reading

- [Full planning doc (install, five upstream pitfalls, CDR evidence)](https://github.com/gvos-io/gvos-core/blob/main/docs/pipecat-integration-plan.md)
- [DID inbound](/en/guide/did-inbound) · [Transfer to human](/en/guide/transfer-human)
- [LiveKit integration](/en/guide/livekit)
- [Network planning](/en/guide/network-planning) · [Firewall ports](/en/guide/firewall-ports)
