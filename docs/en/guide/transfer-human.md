# Transfer to Human (REFER)

When AI or IVR decides a human is needed, use **SIP REFER** (blind) or **attended transfer (Replaces)** to reach an agent. The money plane stays in gv-core: typically **CDR the AI leg, then open a new billed leg for the human**.

> Status: platform DID + edge loose_route are in place; Pipecat / LiveKit transfer integration is Phase 3. This page locks target semantics and a landing checklist so teams do not invent divergent flows.

## Paths

| Source | Primitive | Peer requirement |
|---|---|---|
| **Pipecat** | `sip_refer` / `sip_attended_transfer` | Edge Kamailio REFER-capable |
| **LiveKit** | `transfer_sip_participant` (cold = REFER) | REFER toward the gvos↔livekit-sip leg |
| **FreeSWITCH** | transfer / bridge / attend_transfer | FS as Trust B2BUA; egress still via edge |

Do not use Pipecat `sip_call_transfer` (Daily-cloud only; errors on SIPTransport).

## Target Signaling (Cold Transfer)

```
Caller ──connected──► [Kamailio+RTPengine] ──► AI (Pipecat / LiveKit)
                                              │
                                              │ REFER Refer-To: <human DID/ext>
                                              ▼
                                         edge loose_route
                                              │
                         ┌────────────────────┴────────────────────┐
                         ▼                                         ▼
                   notify caller side                          INVITE human
                         │                                         │
                         └──────── media re-anchor after 200 ──────┘
```

1. REFER lands on the **gvos edge dialog** — do not expect the carrier to consume the AI’s REFER directly
2. Prefer [DID inbound](/en/guide/did-inbound) or registered `lookup(location)` for the human target
3. Media must **re-negotiate / re-anchor** via RTPengine (verify two-way RTP after transfer)

## Billing & CDR Semantics

| Leg | Advice |
|---|---|
| AI leg | Settle original Call-ID on transfer complete or BYE; reserve `transferred` as a release/close anchor |
| Human leg | **New Call-ID, new BILL_LOCK**; account per human-side business rules |
| Correlation | Link CDRs with a business field (`related_call_id` / caller+time window) — field freeze is open item O3 |

Acceptance: split durations, per-leg ledger reconcile, no double charge.

## Prerequisites Checklist

- [ ] Human DID or extension is routable (DID table or REGISTER)
- [ ] Carrier/caller leg supports REFER or edge completes replacement
- [ ] RTPengine handles re-INVITE via `rtpengine_manage`
- [ ] AI workers REFER only to the **edge Contact**, never a public human address
- [ ] Failure fallback (continue AI / announcement / hangup) + CDR failure codes

## Pipecat Notes

1. Pipeline decides transfer → `sip_refer(target_uri)`
2. `target_uri` is a platform-reachable human DID (`sip:8621...@<edge-domain>`)
3. End the worker call lifecycle after success (one instance / one call)
4. Do not “double-leg” the human from the worker — let the edge invite

See [Pipecat](/en/guide/pipecat).

## LiveKit Notes

1. Cold transfer: `transfer_sip_participant` → livekit-sip REFERS the gvos leg
2. Warm/bridge is multi-party room design — do not mix acceptance criteria with cold transfer
3. Recording authority stays on the **rtpengine-forked SIP leg**; room Egress is supplemental

See [LiveKit](/en/guide/livekit).

## Failures & Boundaries

| Case | Expectation |
|---|---|
| Human unregistered / DID missing | REFER fails or follow-up INVITE 404/480; AI leg closes per policy |
| Media re-anchor fails | Signaling OK, audio dead — must be in e2e |
| Supervisor barge / 3-way | Beyond cold REFER → evaluate [FreeSWITCH](/en/guide/freeswitch) |
| Web agent same room | Prefer LiveKit join, not SIP REFER to a browser |

## Suggested Verification Batch

1. Caller ↔ Pipecat → REFER → human, two-way RTP + two CDRs
2. Same via LiveKit cold transfer
3. Human reject / timeout fallback
4. Teardown mid-transfer (balance exhaust) without double charge

## Further Reading

- [Pipecat plan §transfer](https://github.com/gvos-io/gvos-core/blob/main/docs/pipecat-integration-plan.md)
- [LiveKit plan §transfer](https://github.com/gvos-io/gvos-core/blob/main/docs/livekit-integration-plan.md)
- [DID inbound](/en/guide/did-inbound)
