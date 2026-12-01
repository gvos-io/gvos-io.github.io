# Integrating with LiveKit

Hang self-hosted **LiveKit SIP** on the gvos gateway model: Kamailio → RTPengine → livekit-sip → room → agent worker. Pipecat direct and LiveKit are **two destination types under the same gateway model**, not mutually exclusive replacements.

> Phone ↔ AI **1:1** calls default to [Pipecat](/en/guide/pipecat). This page covers **room semantics** only.

## When to Choose LiveKit

| Scenario | Why LiveKit | Why Pipecat direct is not enough |
|---|---|---|
| Browser / WebRTC participants in the same call | room = multi-party container | rtpengine forwards; it does not mix |
| Mixed legs (caller + AI + human) | participant model + dynamic join | SIPTransport is one instance / one call |
| Room-scoped agent autoscaling | livekit-agents ecosystem | Direct path = hand-maintained gateway rows |
| Room recording including WebRTC | Egress | rtpengine fork only sees the SIP leg |

## Target Topology

```
                    ┌─ signaling: Kamailio ────┐
tenant/agent/carrier ─INVITE─►                  │ BILL_LOCK — money plane unchanged
                    └─ media: rtpengine ◄──────┘
                                      │
                                      ▼
                     livekit-sip (prefer host networking)
                         │ inbound trunk + dispatch rule
                         ▼
                     LiveKit room
                         ▼
                     agent: livekit-agents
                        or Pipecat + LiveKit transport (same pipeline)
```

## gvos-Side Config

livekit-sip is one (or several) gateway row(s):

```json
PUT /v1/admin/gateways
{
  "gateways": [
    {
      "id": "livekit-1",
      "name": "livekit-sip",
      "sip_addr": "livekit-sip.trust.local:5060",
      "priority": 0,
      "enabled": true
    }
  ]
}
```

| | Pipecat trunk pool | LiveKit SIP |
|---|---|---|
| Rows | N ports / N rows | Usually one endpoint (multi-instance ⇒ multi-row) |
| Breaker grain | per-worker | per livekit-sip instance |
| Scale-out | add workers + rows | scale livekit-sip / server + shared Redis sessions |

Leave `Prefixes` / `CostRate` empty; assign via DID / `gw_id` (shared Phase 2 with Pipecat).

## Call Flow

1. Extension or carrier leg hits the edge → BILL_LOCK
2. `GW_DISPATCH` → livekit-sip (inbound trunk from its POV)
3. dispatch rule creates a room → agent joins automatically or explicitly
4. 200 OK back to edge → answer → interim; BYE → CDR

**Billing semantics unchanged.** Timeouts use existing `GW_FAILOVER`.

Carrier DID inbound shares platform prerequisites with Pipecat (DID table, callee account lock, `gw_id`); LiveKit additionally matches dispatch rules by DID.

## Agent Stacks (Reusable Pipeline)

| Stack | Fit |
|---|---|
| **livekit-agents** | Room-scoped autoscaling is the sweet spot |
| **Pipecat + LiveKit transport** | Same agent for phone and web — swap transport only |

DashScope and similar: custom services or community plugins (same constraint as Pipecat direct).

## Transfer to Human

- Cold transfer: `transfer_sip_participant` → REFER toward the gvos leg → edge routes to human DID
- Warm/bridge needs multi-party room design separately
- New CDR / new charge; split durations across legs

## Recording

| Artifact | Authoritative? | Notes |
|---|---|---|
| **rtpengine fork** (gvos↔livekit-sip leg) | **Yes** | Telephony acceptance path; existing recording→OSS pipeline |
| LiveKit Egress | No (supplement) | Full room incl. WebRTC; does not replace money-plane recording |

## Deployment Notes

- Official advice: livekit-sip **`--network host`** (SIP + large UDP media range)
- LiveKit Redis **separate instance or DB** from gv-core
- Security: livekit-sip ↔ gvos internal only; public Kamailio only; SIP-TLS in production
- Default **self-hosted**; LiveKit Cloud conflicts with private-delivery posture unless the customer requires it

Placement: [production network planning](/en/guide/network-planning).

## Red Lines

1. 1:1 phone↔agent defaults to **Pipecat** — do not carry LiveKit for that alone
2. Recording authority stays on rtpengine
3. Agents / LiveKit never touch gv-core money APIs
4. Keep Redis key-domain discipline
5. Do not skip DID account semantics

## Further Reading

- [Full planning doc](https://github.com/gvos-io/gvos-core/blob/main/docs/livekit-integration-plan.md)
- [Pipecat integration](/en/guide/pipecat)
- [DID inbound](/en/guide/did-inbound) · [Transfer to human](/en/guide/transfer-human) · [Recording & compliance](/en/guide/recording-compliance)
- [Voice agent options](/en/guide/voice-agents)
