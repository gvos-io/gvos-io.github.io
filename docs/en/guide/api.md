# API

gvos's external HTTP/NATS contract is organized by the **five-plane model** — different consumers, different auth, different trust levels. API-first is gvos's generational edge over traditional softswitches (desktop clients, no public API).

## The Five Planes

| Plane | Path prefix | Consumer | Auth |
|---|---|---|---|
| Signaling event plane | `/v1/call/*` | Kamailio → core | `X-GVOS-Internal` token (fail-closed) |
| Internal control plane | `/v1/internal/*` | SIP-edge snapshot polling | same |
| Ops admin plane | `/v1/admin/*` | deployer operations | API key (role = admin) |
| Tenant self-service plane | `/v1/tenant/*` | sub-agents / enterprise customers | API key (scoped to own tenant) |
| Outbound event plane | Webhook + WS | customer systems | HMAC signature |

The signaling/internal planes are "for your own machines"; the self-service + outbound planes are the stickiness source — once customers wire balances/CDRs/alerts into their own systems, migration costs climb steeply.

## Cross-Cutting Conventions

All endpoints inherit the following (full text in [api-conventions](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)):

- **Auth**: `Authorization: Bearer gvos_<scope>_<random>`; hashes stored in the DB, responses return only the prefix + last 4; a key binds `(tenant_id, role)`, revocation deletes the row
- **Idempotency**: money-moving endpoints (topup / package assignment / account creation) require an `Idempotency-Key` header; duplicates return the first result, TTL 24h
- **Error envelope**: `{"error":{"code":"INSUFFICIENT_CREDIT","message":"..."}}` — codes are uppercase-snake, append-only, so callers can program against them
- **Pagination**: cursor style `?cursor=&limit=` (default 50, cap 500), responses carry `next_cursor`
- **Versioning**: `/v1` semantics frozen; breaking changes go to `/v2`; deprecation windows carry `Deprecation` + `Sunset` headers

## Examples

```bash
# Health check (no auth, read-only)
curl http://127.0.0.1:8080/healthz

# Tenant plane: own-tenant stats
curl -H "Authorization: Bearer $GVOS_KEY" \
  http://127.0.0.1:8080/v1/tenant/stats

# Admin plane: top-up (idempotency key required)
curl -X POST -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Idempotency-Key: topup-20261123-001" \
  -d '{"account_id":"1000","amount":100.00}' \
  http://127.0.0.1:8080/v1/admin/accounts/1000/topup
```

## Billing-Gate Error Subtypes

| Scenario | HTTP | code |
|---|---|---|
| Insufficient balance | 403 | `INSUFFICIENT_CREDIT` |
| Concurrency/CPS/package throttle | 429 | `RATE_LIMITED` |
| Blocklist/risk interception | 403 | `FORBIDDEN` |
| Billing Redis failure | 503 | `BILLING_UNAVAILABLE` (fail-closed) |

## OpenAPI

OpenAPI 3.1 is generated from code and served at runtime via `GET /openapi.json` — it is the single source of truth for the interface; this page is only a guided tour.

## Further Reading

- [API conventions (full text)](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md) — includes NATS event payload conventions
- [API roadmap](https://github.com/gvos-io/gvos-core/blob/main/docs/api-roadmap.md) — five-plane evolution
- [SDK & Webhooks](/en/guide/sdk.md)
