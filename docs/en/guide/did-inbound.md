# DID Inbound Accounting

On carrier-trunk inbound calls, **billing locks on the DID’s owning tenant account (callee side)** — never on the carrier MSISDN. This is implemented and e2e-verified; Pipecat / LiveKit inbound share the same semantics.

## One-Page Summary

1. Edge resolves `$rU` (called DID); on hit, skip Digest (trunks have no credentials)
2. Inject `direction=inbound` into BILL_LOCK; control plane locks `did.account_id`
3. Rate lookup uses the **DID number** on the owner account’s rate_group
4. Destination type selects the second leg: `user` / `external` / `media_agent` (AI reserved)
5. CDR stores `direction='in'` and `gateway_id` (when external)

## Data Model

Key `dids` fields:

| Field | Meaning |
|---|---|
| `did_number` | Unique DID |
| `account_id` | Owning tenant account (billing principal) |
| `destination_type` | `user` \| `external` \| `media_agent` |
| `destination` | Registered user, outbound number, or agent id |
| `enabled` | On/off |

Admin API: `POST/GET/DELETE /v1/admin/dids`. Edge sync via NATS `DID_SYNC` + HTTP `did-snapshot`.

## Edge Pipeline

```
INVITE
  → IPALLOW_CHECK (carrier CIDR)
  → blacklist (DID as dest)
  → DID_INBOUND: $rU hits did:bind:<number>
       → skip AUTH_CACHE
  → BILL_LOCK (body includes direction:"inbound")
  → branch on reply:
       destination_type=user     → lookup("location")
       destination_type=external → $du = pre-picked gw_id (per-destination LCR)
       else                      → GW_DISPATCH fallback
```

Unknown DID → **404** (not opened — not 403). Deleted owner account → 404.

## Billing & Risk Semantics

| Item | Inbound behavior |
|---|---|
| Lock account | `did.account_id`; ignore `$fU` |
| Rate key | `rates.Lookup(did_number)` |
| Allow/deny lists | Caller = src; DID = dest; external second leg re-checks dest |
| CDR | `direction='in'`; external includes `gateway_id` |
| Outbound contrast | Default `direction='out'`, Digest caller account |

An “inbound rate group” is just a dedicated rate_group on that account — **no schema change**.

## Choosing destination_type

| Type | Second leg | Status |
|---|---|---|
| **user** | Registered softphone / extension | ✅ e2e |
| **external** | Rewrite callee, dispatch to picked gateway | ✅ e2e |
| **media_agent** | AI voice-agent reserved | Currently **501**; when Pipecat hooks land, media connects without money-plane changes |

When Pipecat / LiveKit are gateway destinations: DID → `external` + control-plane `gw_id` to the agent / livekit-sip row. See [Pipecat](/en/guide/pipecat) · [LiveKit](/en/guide/livekit).

## Ops Setup

1. Put carrier signaling IPs in ipallow
2. Prepare inbound rates (or a dedicated rate_group) on the tenant account
3. `POST /v1/admin/dids` with number, owner, destination
4. `user`: confirm REGISTER; `external`: confirm gateway + callee prefix
5. Send a Digest-less trunk INVITE to the DID; verify CDR `direction=in` and ledger

```json
POST /v1/admin/dids
{
  "did_number": "8621088001234",
  "account_id": "<tenant-account-uuid>",
  "destination_type": "external",
  "destination": "13800138000",
  "enabled": true
}
```

## Multi-Trunk Notes

DID routing does not key off “which trunk” — trust is **ipallow CIDR**. Keep DID ranges non-overlapping across carriers, or tighten CIDRs.

## Relation to Human Transfer

When AI refers to a human, the Refer-To target is usually a human DID or extension and is still answered by this DID / location logic. See [transfer to human (REFER)](/en/guide/transfer-human).

## Further Reading

- [Full design + e2e notes](https://github.com/gvos-io/gvos-core/blob/main/docs/did-inbound-design.md)
- [Multi-trunk & ipallow](/en/guide/ipallow-multi-trunk)
- [Firewall ports](/en/guide/firewall-ports)
- [Network planning](/en/guide/network-planning)
