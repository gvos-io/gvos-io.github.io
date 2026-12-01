# When to Introduce FreeSWITCH

gvos’s default data plane is **Kamailio (signaling) + RTPengine (media)**. FreeSWITCH B2BUA in the architecture diagram is marked “stand up when a customer need appears.” This page covers **when to add it, when not to, and how to hang it**.

## Bottom Line

Most telephony-ops deployments **should not start with FreeSWITCH**. Add it only when you need classic PBX / contact-center application state that Kamailio + RTPengine + Pipecat/LiveKit cannot cover cleanly — as an optional B2BUA gateway inside Trust.

## When to Introduce It

| Trigger | Why FS fits | Without it |
|---|---|---|
| **Complex IVR / DTMF trees / queue music** | Native dialplan, playback, queue, park | Brittle Kamailio scripts; Pipecat is for intelligent dialog, not a CTI switch |
| **In-call control**: hold, mute, barge, whisper, supervisor monitor, 3-way | Mature call control / eavesdrop | Media anchoring ≠ application call control |
| **Multi-party conferencing** (beyond two legs) | conference / bridge | LiveKit is WebRTC-room oriented; classic PSTN conferencing often still wants FS |
| **Heavy interop with quirky SIP peers** | Full B2BUA dialog ownership | Proxy + rtpengine can be insufficiently “application-like” |
| **Customer wants a PBX/ACD package** | FS ecosystem + ESL | Building it in-house usually costs more than hanging FS |

## When Not to Introduce It

| Need | Use instead | Why |
|---|---|---|
| Carrier peering, topology hiding, allowlists, LCR, billing, breaker | Kamailio + gv-core | Already the main path |
| Media anchor, basic transcoding, recording, SRTP | RTPengine | Media production path |
| AI dialog (ASR/LLM/TTS/barge-in) | [Pipecat](/en/guide/pipecat) | Native SIP, one less hop |
| Browser multi-party / rooms | [LiveKit](/en/guide/livekit) | Room semantics fit better |
| “Extra component for safety” | — | Extra state authority and failure domain |

## How to Hang It

```
Carrier ──► DMZ Kamailio / RTPengine ──► Trust
                                      ├─ Normal calls: humans / Pipecat / LiveKit
                                      └─ Application state: FreeSWITCH gateway pool
                                           ├─ IVR / queue, then out to humans or agents
                                           └─ Money plane still gv-core (FS never owns ledger)
```

### Rules

1. **FS lives in Trust** — never exposed to carriers ([network planning](/en/guide/network-planning))
2. **FS is an application B2BUA gateway only** — billing / risk / CDR stay in gv-core
3. **Selective routing by prefix or `gw_id`** — sending all traffic through FS kills capacity and latency
4. **Pipecat stays on native SIP** — do not require “AI must go through FS”
5. Register FS as ordinary `gateways` rows to reuse breaker / failover

```json
PUT /v1/admin/gateways
{
  "gateways": [
    {
      "id": "fs-ivr-1",
      "name": "FreeSWITCH IVR",
      "sip_addr": "freeswitch.trust.local:5060",
      "priority": 0,
      "enabled": true
    }
  ]
}
```

## Decision Cheatsheet

- Only “PSTN ↔ human / Pipecat” bridge + billing/routing → **no FS**
- Need queue / hold / monitor / complex IVR / conference control long-term → **project FS**
- Only AI dialog → **Pipecat, no FS**
- Only browser multi-party → **LiveKit, no FS**

See also [Voice agent options](/en/guide/voice-agents).

## Further Reading

- [Deployment plan (core)](https://github.com/gvos-io/gvos-core/blob/main/docs/deployment-plan.md)
- [Architecture](https://github.com/gvos-io/gvos-core/blob/main/docs/02-architecture.md)
- [Production network planning](/en/guide/network-planning)
