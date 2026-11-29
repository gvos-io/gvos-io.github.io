# Integration Guide (SDK · Webhook · MCP)

The shortest path from zero to a working gvos integration: **get a key → first API call → walk CDRs → receive events → (optional) originate calls and AI outbound**. All example responses are from live testing. Full route reference: [API Reference](/en/guide/api).

## Five Minutes to Working

### ① Get your key

Ask the deployer's operator (they mint it per [API Reference · Auth](/en/guide/api#authentication)). Keys look like `gvos_tenant_ab12…` and are **shown exactly once**.

```bash
export GVOS=https://gvos.example.com
export KEY=gvos_tenant_xxxxxxxx
```

### ② First API call: who am I

```bash
curl -H "Authorization: Bearer $KEY" $GVOS/v1/tenant/me
```

```json
{
  "tenant_id": "00000000-0000-0000-0000-0000000000a2",
  "role": "tenant",
  "account": { "id": "…", "username": "agent1", "credit": "1000.0000", "enabled": true },
  "child_accounts": 23526
}
```

### ③ Walk the CDRs (the pagination pattern every list shares)

```bash
# First page
curl -H "Authorization: Bearer $KEY" "$GVOS/v1/tenant/cdrs?limit=100"
# Take next_cursor from the response; non-empty → keep going:
curl -H "Authorization: Bearer $KEY" "$GVOS/v1/tenant/cdrs?limit=100&cursor=$NEXT"
# Empty next_cursor = last page
```

Server-side filters: `?dest=&from=2026-11-01&to=2026-11-30` (from inclusive / to exclusive; RFC3339 or YYYY-MM-DD).

### ④ Receive events (recommended — this is the stickiness)

See [Webhook integration](#webhook-integration) below — balances, CDRs and risk alerts pushed to your system in real time.

## Go SDK

Ships in the `gvos-core` repo (`sdk/`): tenant read plane + transfers + origination:

```go
import "github.com/gvos-io/gvos-core/sdk"

c := gvos.New("https://gvos.example", apiKey)

me, _ := c.Me()                                  // GET /v1/tenant/me
accs, _ := c.Accounts()                          // child accounts
stats, _ := c.Stats()                            // today's spend / live calls

// Provision a child (initial credit TRANSFERS from the tenant's balance;
// SIP password shown once)
cred, _ := c.ProvisionChild("child-1", "Child One", 2.0)

// Allocate more
_ = c.Allocate(cred.ID, 1.0)

// Originate (idempotency key: retries can never double-dial)
call, _ := c.Originate("13800001234", "13900005678", "1000", "uniq-key-1")
// call.CallID → poll status / cancel
_, _ = c.CallStatus(call.CallID)
_ = c.CancelCall(call.CallID)
```

Errors come back as a typed `*gvos.APIError` carrying the stable code:

```go
_, err := c.Allocate(accID, 100)
if gvos.IsCode(err, "INSUFFICIENT_CREDIT") { /* prompt a recharge */ }
if gvos.IsCode(err, "FORBIDDEN") { /* role insufficient */ }
```

Cursor walking (the generic pager works for any list face):

```go
for cdr := range gvos.Pager[map[string]any](c,
    func(cursor string) string { return "/v1/tenant/cdrs?limit=100&cursor=" + cursor },
    func(out map[string]any) []map[string]any { rows, _ := out["items"].([]map[string]any); return rows },
) {
    fmt.Println(cdr["call_id"], cdr["cost"])
}
```

## Python SDK

`sdk/gvos_client.py` (a `requests.Session` wrapper):

```python
from gvos_client import GvosClient

c = GvosClient("https://gvos.example", api_key)

me    = c.me()                       # GET /v1/tenant/me
cdrs  = c.cdrs(cursor=0)             # GET /v1/tenant/cdrs
stats = c.stats()                    # today's spend / live calls
```

## MCP (AI-agent integration)

`gvos-mcp` exposes the API plane as a [Model Context Protocol](https://modelcontextprotocol.io) toolset — AI agents manage telephony in natural language (query balances, search CDRs, quote rates, originate calls). Two transports:

```bash
# HTTP (remote agent hosts)
GVOS_CORE_URL=http://127.0.0.1:8080 gvos-mcp            # :8090

# stdio (local agent — the host spawns this process and pipes
# line-delimited JSON-RPC)
gvos-mcp -stdio
```

**Auth model**: the MCP process holds **zero credentials**. The agent host passes the Bearer key per tool call in `_meta.gvos_key` — ACL, rate limits and tenant scoping all stay in core (no new auth surface):

```json
{ "jsonrpc": "2.0", "id": 1, "method": "tools/call",
  "params": { "name": "get_balance", "arguments": {},
              "_meta": { "gvos_key": "gvos_tenant_…" } } }
```

Toolset (9): `get_balance` / `list_accounts` / `query_cdrs` / `get_usage` / `rate_quote` / `route_preview` / `originate_call` (idempotency key forced to `mcp-<n>` — **agent retries can never double-dial**) / `call_status` / `cancel_call`.

Money tools (`allocate_credit`) run a **two-phase confirmation**: the first call answers with a preview + `confirm_token` (10 minutes, single-use, parameter-bound); only a token-carrying repeat executes — prompt injection gets a preview string, not a transfer.

## Webhook Integration

### Subscribe

```bash
curl -X POST $GVOS/v1/tenant/webhooks \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"url":"https://your.system/hook","events":["gvos.cdr.completed","gvos.account.low_balance"]}'
```

Response (**secret shown once**; URLs must be https + public):

```json
{
  "id": "wh-cc097b91",
  "secret": "whsec_cc097b91eef9d2cb7772136d71f8b6339c4262a99c88f8e7",
  "url": "https://your.system/hook",
  "events": ["gvos.cdr.completed", "gvos.account.low_balance"]
}
```

Subscribable events (closed enum of 6 — full table in [API Reference · Webhook](/en/guide/api#outbound-events-webhook-contract-v1-envelope)): `cdr.completed` / `call.teardown` / `account.low_balance` / `risk.blocked` / `package.exhausted` / `call.state`.

### Signature verification (production Python)

```python
import hmac, hashlib, time

def verify(secret: str, header: str, body: bytes, tolerance: int = 300) -> bool:
    # header: "t=<unix>,v1=<hex>"
    parts = dict(p.split("=", 1) for p in header.split(","))
    t, v1 = parts["t"], parts["v1"]
    if abs(time.time() - int(t)) > tolerance:
        return False                                    # replay window
    expected = hmac.new(secret.encode(), f"{t}.".encode() + body,
                        hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, v1)

# Flask example
# raw = request.get_data()  ← MUST be the raw bytes, not get_json()
# if not verify(secret, request.headers["X-GVOS-Signature"], raw):
#     return "", 400
```

Three disciplines:

1. **Verify against the raw request bytes** — `get_json()` then re-serializing breaks the hash (key order/whitespace)
2. **Consume idempotently**: dedupe on `(tenant, event, seq)` — redeliveries carry the same seq; double-inserting double-counts
3. **Ack fast**: enqueue then 200. Failed deliveries back off `[1,5,30,120,360]` minutes, then dead-letter (queryable/replayable by ops)

### Gap reconciliation

`seq` is monotonic per subscription. You received seq=41, next is 44 → 2 events were missed (restart/network) — **pull actively**:

```bash
curl -H "Authorization: Bearer $KEY" \
  "$GVOS/v1/tenant/cdrs?from=<gap-time>&limit=500"
```

### Live stream (WebSocket)

Lower latency than webhooks: `GET /v1/tenant/cdr-stream` (Bearer key upgrade). Reconnect with `?since=<disconnect-time-RFC3339>` to replay the window; the `{"ctrl":"dropped","n":N}` frame warns your consumer is too slow. Best for live dashboards; webhooks for reliable integration.

## Originating calls (click-to-call / AI outbound)

```bash
curl -X POST $GVOS/v1/calls \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-20261129-0001" \
  -d '{"caller":"13800001234","callee":"13900005678","account_id":"1000","max_duration_s":600}'
# 202 → {"call_id":"…","state":"pending"}
```

- **Always send an idempotency key**: agent/network retries land on the same call, never a second dial. Raw retries hit the 5s same-pair anti-storm (409 `DUP_ORIGINATION`)
- Lifecycle via `GET /v1/calls/{id}` polling or the `gvos.call.state` event: `pending → dialing → answered → ended`
- Cancel/teardown: `DELETE /v1/calls/{id}`
- AI outbound: `{"caller": "…", "to_agent": "bot-name"}` (mutually exclusive with `callee`); media bridges to the media_agent

## Transfer semantics (the tenant-plane money model)

Tenant-plane "topup" is a **transfer**, not money creation — credit moves from the tenant's own balance down, both ledgers journaled (`transfer-out` / `transfer-in`):

```bash
# Provision a child with an initial allocation
curl -X POST $GVOS/v1/tenant/accounts \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"username":"child-1","name":"East-China Agent","initial_credit":100}'
# → SIP password shown once

# Later allocations (positive, downward)
curl -X POST $GVOS/v1/tenant/accounts/$CHILD_ID/topup \
  -H "Authorization: Bearer $KEY" -H "Idempotency-Key: alloc-0002" \
  -H "Content-Type: application/json" -d '{"delta":50}'
```

Insufficient tenant balance → 403 `INSUFFICIENT_CREDIT`. Clawback (negative delta) is an operator action (admin topup); tenants cannot self-clawback.

## Common Integration Pitfalls

| Symptom | Cause | Fix |
|---|---|---|
| 401 `UNAUTHORIZED` | wrong/revoked key | ask ops; revoked keys are unrecoverable (new key needed) |
| 403 `DISABLED` | account disabled | ops PATCHes enabled=true |
| 404 (resource definitely exists) | tenant-plane cross-scope hiding | check the account_id is inside your subtree |
| 409 `DUP_ORIGINATION` | raw retry of the same pair | send `Idempotency-Key` |
| 429 `RATE_LIMITED` | token bucket | back off per the `Retry-After` header, don't blind-retry |
| webhook signature always fails | get_json instead of raw bytes | use `request.get_data()` |
| `next_cursor` loops forever | hand-built query drops `limit` | forward the full query string |

## Further Reading

- [API Reference (all 99 routes)](/en/guide/api)
- [api-conventions](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)
- [MCP design (security model / confirmation flow)](https://github.com/gvos-io/gvos-core/blob/main/docs/mcp-interface-design.md)
- [click-to-call design](https://github.com/gvos-io/gvos-core/blob/main/docs/click-to-call-design.md)
