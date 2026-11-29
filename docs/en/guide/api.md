# API Reference

gvos's external HTTP contract is organized by the **five-plane model** — different consumers, different auth, different trust levels. API-first is gvos's generational edge over traditional softswitches (desktop clients, no public API).

This is the **full reference**: v1 ships **99 routes** (signaling 3 / internal 4 / origination 4 / admin 68 / tenant 9 / recording 3 / public 3 / internal hooks 5); every example response below is from live testing. The machine-readable contract is `GET /openapi.json` on any running instance (registry-generated, guarded by a route-consistency regression test).

::: tip Navigation
[Auth & keys](#authentication) · [Errors & retries](#error-envelope) · [Pagination](#pagination) · [Integration guide (5 minutes) → sdk.md](/en/guide/sdk)
:::

## The Five Planes

| Plane | Path prefix | Consumer | Auth |
|---|---|---|---|
| Signaling event plane | `/v1/call/*` | Kamailio → core | `X-GVOS-Internal` token (fail-closed) |
| Internal control plane | `/v1/internal/*` | SIP-edge snapshot polling | same |
| Origination plane | `/v1/calls` | customer systems / AI platforms | API key |
| Ops admin plane | `/v1/admin/*` | deployer operations | API key (admin/operator) |
| Tenant self-service plane | `/v1/tenant/*` | sub-agents / enterprise customers | API key (scoped to own tenant) |
| Recording plane | `/v1/recording/*` | operations | API key (admin) |
| Outbound event plane | Webhook + WS | customer systems | HMAC signature |
| Public probes | `/healthz` `/v1/stats` `/openapi.json` | monitoring | none |

The signaling/internal planes are "for your own machines"; the self-service + outbound planes are the stickiness source — once customers wire balances/CDRs/alerts into their own systems, migration costs climb steeply.

## Cross-Cutting Conventions

Every endpoint inherits (full text: [api-conventions](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)):

- **Auth**: `Authorization: Bearer gvos_<scope>_<random>`; hashes at rest, prefix-only in listings; keys bind `(tenant_id, role)`
- **Idempotency**: money-touching endpoints require `Idempotency-Key`; replays return the first response verbatim (24h TTL, `X-Idempotent-Replay: true`), keys namespaced per method+path
- **Errors**: `{"error":{"code":"INSUFFICIENT_CREDIT","message":"..."}}` — stable SCREAMING_SNAKE codes, additive-only
- **Pagination**: `?cursor=&limit=` (default 50, max 500) with `next_cursor`; rows ride both the domain key and `items`
- **Rate limiting**: per-key token bucket on admin/tenant planes (default 100 burst / 20 rps; 429 carries `Retry-After`)
- **Versioning**: `/v1` semantics frozen; fields additive; breaking changes go to a parallel `/v2`

## Authentication

Keys are **shown exactly once** (in the create response), stored as SHA-256, bound to `(tenant, role)`.

```bash
# An operator mints your key (the first one comes from the BOOTSTRAP
# log line or GVOS_ADMIN_TOKEN at startup)
curl -X POST http://127.0.0.1:8080/v1/admin/keys \
  -H "Authorization: Bearer $ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"role":"tenant","tenant_id":"00000000-0000-0000-0000-0000000000a2"}'
```

Live response (**the key appears this one time only**):

```json
{
  "key": "gvos_admin_9c4571dde692a9234dad969d23eada19",
  "note": "store this key now; it is not retrievable later",
  "prefix": "gvos_admin_9c45",
  "role": "operator",
  "tenant_id": "00000000-0000-0000-0000-000000000001"
}
```

Role ladder: `admin` (everything) > `operator` (ops plane) > `tenant` (own-tenant read/write incl. transfers and provisioning) > `agent` (own-tenant read-only). The signaling plane takes no Bearer — `X-GVOS-Internal` only.

## Error Envelope

All non-2xx carry a stable, programmable code:

```json
{ "error": { "code": "NOT_FOUND", "message": "no account none" } }
```

| code | HTTP | when |
|---|---|---|
| `UNAUTHORIZED` | 401 | unknown/revoked key |
| `FORBIDDEN` | 403 | role insufficient / insufficient credit / blocklist / risk / disabled account (`DISABLED`) |
| `NOT_FOUND` | 404 | resource absent (the tenant plane hides cross-tenant objects behind 404) |
| `DUPLICATE` | 409 | username/tenant name collision |
| `HAS_CHILDREN` / `IN_USE` / `PROTECTED` | 409 | delete guards (children / references / demo fallback) |
| `INVALID_STATE` | 409 | cancel on a terminal call |
| `DUP_ORIGINATION` | 409 | 5s same-pair anti-storm (use an idempotency key, not raw retries) |
| `CONFIRM_REQUIRED` | 409 | ipallow empty-confirm |
| `BAD_REQUEST` / `BAD_AMOUNT` / `BAD_CURSOR` | 400 | validation |
| `RATE_LIMITED` | 429 | token bucket (with `Retry-After`) |
| `UNAVAILABLE` | 503 | face needs PG mode / billing authority down (fail-closed) |
| `NO_LIVE_KEYS` | 503 | all keys revoked — the legacy backdoor stays dead; re-bootstrap required |

## Pagination

CDR/audit/ledger/origination use PG keyset cursors (opaque base64, empty = last page); registrations/DIDs/accounts use numeric offset cursors. Uniform `cursor`+`limit` parameters everywhere.

```bash
curl -H "Authorization: Bearer $KEY" \
  "http://127.0.0.1:8080/v1/admin/cdrs?limit=1&cursor=$CURSOR"
```

---

## Signaling plane `/v1/call/*` (internal token)

The billing path for Kamailio call events. **Not part of the external contract** — self-use/troubleshooting only.

| Method/Path | Purpose |
|---|---|
| `POST /v1/call/start` | INVITE billing pre-lock (403 refusal / 429 limits / 503 authority down) |
| `POST /v1/call/answer` | mark answered |
| `POST /v1/call/end` | settle + CDR + ledger (the billing-authority path) |

## Internal control plane `/v1/internal/*` (internal token)

SIP-edge cold-start snapshot polling: `gateway-snapshot` / `did-snapshot` / `ipallow-snapshot` / `reg-lookup`. Not part of the external contract.

---

## Origination plane `/v1/calls` (API key)

Click-to-call and AI outbound. 202 async + `call.state` webhook lifecycle; **idempotency key required**.

### POST /v1/calls

```bash
curl -X POST http://127.0.0.1:8080/v1/calls \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: uniq-20261129-001" \
  -d '{"caller":"13800001234","callee":"13900005678","account_id":"1000","max_duration_s":600}'
```

Live response (202 Accepted):

```json
{ "call_id": "172554bf-684e-430f-b5e4-7951ef4c0cc7", "state": "pending" }
```

State machine `pending → dialing → answered → ended` (plus terminal `cancelled`/`failed`). Admission: dual-number blocklist + rate presence + risk engine + 60s-basis balance precheck + 5s same-pair anti-storm. `to_agent` XOR `callee` (AI outbound uses `to_agent`).

| Method/Path | Purpose |
|---|---|
| `GET /v1/calls` | list (`?state=&account_id=&limit=&cursor=`; tenant keys auto-scoped) |
| `GET /v1/calls/{id}` | one call's state |
| `DELETE /v1/calls/{id}` | cancel (pending/dialing) / tear down (answered); terminal → 409 |

`GET /v1/calls/{id}` live response:

```json
{
  "call": {
    "id": "172554bf-684e-430f-b5e4-7951ef4c0cc7",
    "tenant_id": "00000000-0000-0000-0000-000000000001",
    "account_id": "00000000-0000-0000-0000-0000000000a3",
    "caller": "13800001234", "callee": "13900005678",
    "state": "pending", "max_duration_s": 600,
    "created_at": "2026-11-29T03:59:17.317723Z"
  },
  "item": { "…same…" }
}
```

---

## Ops admin plane `/v1/admin/*` (admin/operator key)

### Accounts (9)

| Method/Path | Purpose |
|---|---|
| `GET /v1/admin/accounts` | paged list (`?q=&parent_id=&roots=1&limit=&cursor=`, stable username order) |
| `POST /v1/admin/accounts` | create (idempotent; **SIP password shown once**; body `username/credit/rate_group/parent_id/postpaid`) |
| `GET /v1/admin/accounts/{id}` | one (id or username) |
| `PATCH /v1/admin/accounts/{id}` | knobs: `name/rate_group/postpaid/max_debt/max_concurrent/max_cps/low_balance/enabled` — **credit is NOT patchable** (topup/settlement only) |
| `DELETE /v1/admin/accounts/{id}` | soft delete (409 `HAS_CHILDREN` while children live) |
| `POST /v1/admin/accounts/{id}/topup` | adjust balance (idempotent; `{"delta":1,"reason":"..."}`) |
| `GET /v1/admin/accounts/{id}/ledger` | balance movements (call-settle/topup/transfer-in/out/refund) |
| `GET /v1/admin/accounts/{id}/tree` | charging chain (leaf → agents → tenant root) |
| `GET /v1/admin/accounts/{id}/live` | live calls vs the account's caps |

`POST /v1/admin/accounts` live response (201):

```json
{
  "id": "8503d1f7-8a07-4602-bb98-e8730c5b88b4",
  "username": "enb-1", "credit": 5,
  "sip_password": "UCKS8F8kF5qP", "sip_realm": "gvos.local",
  "note": "sip password is shown once; store it now"
}
```

`POST .../topup` live response (200):

```json
{ "account_id": "00000000-0000-0000-0000-0000000000a3", "balance": "1291939.8800" }
```

`GET .../ledger` live response (excerpt):

```json
{
  "count": 2,
  "items": [{
    "id": 155297,
    "account_id": "00000000-0000-0000-0000-0000000000a3",
    "delta": "-0.0550000", "balance": "1291727.4600000",
    "reason": "call-settle",
    "call_id": "120-L2C20000-200-1795890979@172.19.0.81",
    "created_at": "2026-11-28T18:38:21.627993Z"
  }]
}
```

### Tenants & rates (8)

| Method/Path | Purpose |
|---|---|
| `GET/POST /v1/admin/tenants` | list/create (409 `DUPLICATE` on name; `?deleted=1` includes soft-deleted) |
| `PATCH /v1/admin/tenants/{id}` | rename / currency |
| `DELETE /v1/admin/tenants/{id}` | soft delete (409 `IN_USE` while accounts live) |
| `GET /v1/admin/rates` · `PUT` | rate table (rows carry `group`; `?group=` filter; PUT takes `group`) |
| `DELETE /v1/admin/rates/{prefix}` | retire (no `?group=` retires across all groups; PG keeps history) |
| `GET/POST /v1/admin/rate-groups` | group CRUD (demo group 409 `PROTECTED`; empty + unreferenced only) |
| `DELETE /v1/admin/rate-groups/{name}` | same |
| `POST /v1/admin/rates/quote` | list-price estimate (`dest/seconds/account_id?`) — package allowance applies only at settlement |

`POST /v1/admin/rates/quote` live response:

```json
{
  "dest": "8613800138000", "group": "demo",
  "prefix": "8613", "price_per_min": "0.0500",
  "init_dur": 60, "step_dur": 6, "min_dur": 0,
  "seconds": 60, "est_cost": "0.0500"
}
```

### CDRs, audit & reports (3)

| Method/Path | Purpose |
|---|---|
| `GET /v1/admin/cdrs` | **CDR history authority** (keyset; filters `account_id/dest/call_id/from/to` — RFC3339 or YYYY-MM-DD) |
| `GET /v1/admin/audit` | audit trail (`entity/entity_id/tenant_id` + keyset; memory mode answers 503) |
| `GET /v1/admin/reports` · `GET /reports/views` · `POST /reports/rollup` | reports (`?from=&to=` range / `?day=` single) |

CDR row (tenant projection same shape) live:

```json
{
  "call_id": "120-L2C20000-200-1795890979@172.19.0.81",
  "account_id": "00000000-0000-0000-0000-0000000000a3",
  "dest": "8613800138000",
  "start_time": "2026-11-28T18:37:21Z",
  "duration": 61, "billed_secs": 66,
  "cost": "0.0550", "currency": "CNY",
  "release": "normal", "sip_code": 200
}
```

### Routing & breaker (8)

| Method/Path | Purpose |
|---|---|
| `GET/PUT /v1/admin/gateways` | directory (PUT full-replace, persists across restarts; LCR order) |
| `DELETE /v1/admin/gateways/{id}` | remove |
| `GET /v1/admin/gateways/{id}/breaker` | breaker state (state/consecutive/window/trips_until) |
| `POST /v1/admin/gateways/{id}/unlock` | manual reset (audited + route rebroadcast) |
| `GET/PUT /v1/admin/gateways-breaker/config` | breaker knobs (settings-persisted, live) |
| `POST /v1/admin/routes/preview` | LCR dry-run (per-hop cost + breaker states; routes nothing) |

### Risk & policy (13)

| Method/Path | Purpose |
|---|---|
| `GET/PUT /v1/admin/risk-rules` | full rule set (response carries `counters.tracked_accounts`) |
| `GET/POST /v1/admin/blocklist-entries` | block/allow entries |
| `DELETE /v1/admin/blocklist-entries/{id}` | remove (3-part `[black\|white:]<src\|dest>:<pattern>`) |
| `GET/PUT/DELETE /v1/admin/blocklist-sources` | dynamic feeds (spec persisted, boot overrides env) |
| `GET/POST /v1/admin/ipallow/rules` · `DELETE /{id}` | IP allowlist (emptying needs `confirm_empty:true`) |
| `GET/POST/DELETE /v1/admin/dids/{number}` | DID registration (enabled defaults true; callee-billed) |
| `GET /v1/admin/registrations` | SIP registration mirror (newest-first + paging) |

### Packages, keys, webhooks, AXB, recording (22)

| Method/Path | Purpose |
|---|---|
| `GET/PUT /v1/admin/packages` | definitions + `assign_account`/`unassign_account` |
| `GET /v1/admin/packages/usage` | usage (`?account=` accepts username) |
| `POST/GET/DELETE /v1/admin/keys` | API keys (POST idempotent; after full revocation the plane fails closed) |
| `POST/GET/PATCH/DELETE /v1/admin/webhooks` | subscriptions (POST idempotent; **secret immutable** — rotate via delete+recreate) |
| `GET /v1/admin/webhooks/{id}/deliveries` | delivery log (keyset) |
| `POST /v1/admin/webhooks/deliveries/{id}/replay` | replay one delivery |
| `GET/PUT /v1/admin/webhooks/retry-policy` | retry schedule (minute steps, live) |
| `POST/GET /v1/admin/axb/bindings` · `DELETE /{x}` · `GET axb/stats` | privacy-number bindings (persisted + cross-restart) |
| `GET/POST /v1/admin/recording` | recording toggle |
| `GET /v1/recording/{call_id}` | track list |
| `GET /v1/recording/{call_id}/{track}` | playback (LocalFS stream / S3 presigned 302) |
| `DELETE /v1/recording/{call_id}/{track}` | delete (row + storage object) |
| `GET /v1/admin/media/stats` | media stats (global or `?call_id=` RTT/budget) |
| `GET /v1/admin/settings` | settings inspection, read-only (no generic write face) |
| `POST /v1/admin/calls/{call_id}/teardown` | force teardown (202) |

`POST /v1/admin/webhooks` live response (**secret shown once**):

```json
{
  "id": "wh-cc097b91",
  "url": "https://8.8.8.8/hook",
  "events": ["gvos.cdr.completed"],
  "secret": "whsec_cc097b91eef9d2cb7772136d71f8b6339c4262a99c88f8e7",
  "note": "store this secret now; it is not retrievable later"
}
```

`POST /v1/admin/axb/bindings` live response:

```json
{
  "id": "axb-1", "x_number": "9000000977",
  "a_number": "13800001111", "b_number": "13900002222",
  "expire_at": "2026-11-29T06:01:12.785279156Z", "active": true
}
```

---

## Tenant self-service plane `/v1/tenant/*` (tenant/agent key)

Read self-service + transfer-based provisioning (tenant role writes; agent read-only 403). **Cross-tenant objects are hidden behind 404.**

| Method/Path | Purpose |
|---|---|
| `GET /v1/tenant/me` | own root account + limits + child count |
| `GET /v1/tenant/accounts` | child projections (no secrets/internal fields) |
| `POST /v1/tenant/accounts` | provision child (**initial credit transfers from the tenant's own balance**; SIP password shown once) |
| `POST /v1/tenant/accounts/{id}/topup` | allocate downward (positive delta; both ledgers journaled transfer-out/in) |
| `GET /v1/tenant/cdrs` | own CDRs (same server-side filters; cross-scope account_id → 403) |
| `GET /v1/tenant/stats` | live calls + today's spend (PG reads the usage_daily authority) |
| `GET /v1/tenant/packages/usage` | package usage (scoped) |
| `GET/POST/DELETE /v1/tenant/webhooks` | subscription self-service (URL must be https+public) |
| `GET /v1/tenant/cdr-stream` | WebSocket live CDR stream (below) |

`GET /v1/tenant/me` live response:

```json
{
  "tenant_id": "00000000-0000-0000-0000-0000000000a2",
  "role": "tenant", "key_prefix": "gvos_tenant_xxxx",
  "account": {
    "id": "00000000-0000-0000-0000-0000000000a2",
    "username": "agent1", "credit": "1000.0000",
    "postpaid": false, "enabled": true
  },
  "child_accounts": 23526
}
```

### Live CDR stream (WebSocket)

`GET /v1/tenant/cdr-stream` (Bearer key upgrade). Data frames are `cdr.completed` projections (same shape as webhook data); control frames are `{"ctrl":...}` objects:

- `{"ctrl":"resume","replayed":N,"partial":bool}` — acknowledgment of the `?since=RFC3339` replay window
- `{"ctrl":"dropped","n":N}` — frames shed by a slow consumer

Protocol: bidirectional ping/pong (client pings get pongs), 30s server heartbeat (LB-friendly), reconnect with `?since=` (PG pages history / memory walks the ring).

---

## Public plane

| Method/Path | Purpose |
|---|---|
| `GET /healthz` | liveness (no auth, always `ok`) |
| `GET /v1/stats` | two public numbers; the full topology (counts/workers/NATS/Redis state) needs the internal token or an admin/operator key |
| `GET /openapi.json` | machine-readable contract (51+ paths, consistency-test guarded) |

`GET /v1/stats` public shape, live:

```json
{ "live_calls": 0, "cdrs": 0, "note": "full snapshot requires the internal token or an admin/operator key" }
```

---

## Outbound events: webhook contract (v1 envelope)

The event set is a **closed enum** (6, derived at runtime from `webhook.ContractSubjects()` — code/spec/docs cannot drift):

| Event | Fires | key data fields |
|---|---|---|
| `cdr.completed` | call settled | call_id / dest / cost / duration / billed_secs / release / sip_code |
| `call.teardown` | forced teardown | call_id / reason (balance-exhausted \| zombie-timeout \| admin) |
| `account.low_balance` | balance first dips to/below threshold (≤1/hour, re-armed by topup) | account_id / balance / threshold / currency |
| `risk.blocked` | risk engine blocks a call | account_id / username / dest / rule_id / reason |
| `package.exhausted` | package allowance crosses its cap | account_id / package_id / free_minutes |
| `call.state` | origination lifecycle transition | call_id / state / reason / caller / callee |

Envelope:

```json
{
  "v": 1, "event": "cdr.completed",
  "occurred_at": "2026-11-29T03:59:17Z",
  "tenant": "00000000-…", "seq": 4213,
  "data": { "call_id": "…", "cost": "0.0550", "…": "…" }
}
```

`seq` is monotonic per subscription (redeliveries carry the same seq); **gaps = missed events** — reconcile via the CDR API. Stripe-style signature:

```
X-GVOS-Signature: t=<unix>,v1=<hex(hmac-sha256(secret, "<t>.<body>"))>
```

Retry schedule defaults to `[1,5,30,120,360]` minutes, then dead-letter (queryable/replayable via the delivery log); tunable via `PUT /v1/admin/webhooks/retry-policy`. **Subscription URLs must be https + public** (SSRF gate).

Full integration code (verification/idempotency/replay safety/gap reconciliation): [Integration guide](/en/guide/sdk#webhook-integration).

---

## Changes & Versioning

`/v1` semantics frozen: fields additive-only; breaking changes go to a parallel `/v2` served ≥6 months. New enum members are v1-additive (announced in the changelog). Implementation history and design rulings:

- [gvos-core CHANGELOG](https://github.com/gvos-io/gvos-core/blob/main/CHANGELOG.md)
- [API audit 2026-11-29](https://github.com/gvos-io/gvos-core/blob/main/docs/api-audit-2026-11-29.md) (v1 maturity 7/10, P2 items in triage)
- [api-conventions](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)
