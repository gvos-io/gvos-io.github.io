# Voice Agent & Application-Layer Options

gvos’s edge remains **Kamailio + RTPengine + gv-core**. AI, rooms, and classic contact-center application state hang as **destination types inside Trust**. Use this page to choose among Pipecat, LiveKit, and FreeSWITCH, then follow the detailed guides.

## Quick Decision

```
Need complex IVR / ACD queue / supervisor monitor / hold+barge?
  └─ yes → FreeSWITCH (application B2BUA)
  └─ no  → Need browser WebRTC or multi-party same room?
              └─ yes → LiveKit SIP + room
              └─ no  → Pipecat native SIP (recommended)
```

| Need | Prefer | Doc |
|---|---|---|
| Phone ↔ AI 1:1 | **Pipecat SIPTransport (trunk)** | [Pipecat](/en/guide/pipecat) |
| Web agent / mix / room recording | **LiveKit** | [LiveKit](/en/guide/livekit) |
| Classic IVR, queue, monitor, 3-way | **FreeSWITCH** | [FreeSWITCH](/en/guide/freeswitch) |
| Carrier isolation & agent placement | Four-zone network | [Network planning](/en/guide/network-planning) |

## Where They Sit

```
[Carrier] ──► [DMZ: Kamailio + RTPengine] ──► [Trust]
                                              ├─ Softphones
                                              ├─ Pipecat workers (gateway pool)
                                              ├─ LiveKit SIP → room → agent
                                              └─ FreeSWITCH (optional IVR/ACD)
```

Shared rules:

- Only DMZ is public
- Destinations register as `gateways` (or later `gw_id` assignment)
- **Money plane is gv-core only**

## Capability Matrix

| Capability | Pipecat | LiveKit | FreeSWITCH |
|---|---|---|---|
| PSTN/SIP 1:1 AI | ✅ primary (spiked) | workable but heavy | overkill |
| Browser WebRTC same room | ❌ | ✅ | weak / extra stack |
| Dynamic multi-party | ❌ | ✅ | ✅ conference |
| Intelligent dialog pipeline | ✅ | ✅ (swap transport) | needs add-ons |
| IVR / queue / hold / monitor | limited (DTMF etc.) | limited | ✅ |
| Billing & CDR | via gvos leg, unchanged | same | same (as gateway) |
| Ops complexity | medium (worker pool) | high (server+sip+redis) | high (PBX state) |

## Combinable, Not Exclusive

1. **Default AI**: DID → Pipecat; transfer → human
2. **Web collab**: inbound → LiveKit room (AI + web agent)
3. **Classic front + AI**: carrier → FreeSWITCH IVR → keypress → Pipecat or human
4. **One Pipecat pipeline**: phone via `SIPTransport`, web via `LiveKitTransport`

## Shared Platform Prerequisites (Inbound)

Whether the destination is Pipecat or LiveKit, carrier DID inbound needs:

1. DID registration and tenant / account ownership
2. Lock by callee under trunk admission (not Digest caller)
3. Control-plane `gw_id` (or equivalent) assignment

These are platform capabilities, orthogonal to transport choice.

## Further Reading

- [DID inbound](/en/guide/did-inbound) · [Transfer to human](/en/guide/transfer-human) · [Recording & compliance](/en/guide/recording-compliance)
- [Pipecat planning doc](https://github.com/gvos-io/gvos-core/blob/main/docs/pipecat-integration-plan.md)
- [LiveKit planning doc](https://github.com/gvos-io/gvos-core/blob/main/docs/livekit-integration-plan.md)
- [Architecture overview](/en/architecture/overview)
- [Deployment](/en/guide/deployment)
