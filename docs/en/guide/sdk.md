# SDK & Webhooks

The gvos-core repo ships Go and Python tenant-plane clients (`sdk/`) covering the core "read your own data" scenarios: account info, CDRs, stats. Auth is a Bearer API key with a 15s default timeout.

## Go

```go
import "path/to/gvos-core/sdk"

c := gvos.New("https://gvos.example", apiKey)

me, err := c.Me()          // GET /v1/tenant/me
stats, err := c.Stats()    // GET /v1/tenant/stats
```

Package: `sdk/gvos_client.go` (package `gvos`). Methods: `Me` / `Accounts` / `Cdrs(cursor)` / `Stats`.

## Python

```python
from gvos_client import GvosClient

c = GvosClient("https://gvos.example", api_key)

me = c.me()                 # GET /v1/tenant/me
cdrs = c.cdrs(cursor=0)     # GET /v1/tenant/cdrs?cursor=0
```

Package: `sdk/gvos_client.py` (class `GvosClient`, built on `requests.Session`).

Both clients are lightweight hand-written implementations whose surface is the stable [tenant-plane](/en/guide/api.md) contract; they are planned to be replaced by OpenAPI-generated code (oapi-codegen) without changing caller code.

## Webhook Contract (v1)

Customer systems subscribe to events without touching NATS — webhooks are the HTTP projection of the event bus:

- **Versioned envelope**: `{"v":1,"event":"...","occurred_at":"...","tenant":"...","seq":123,"data":{...}}`
- **HMAC signature**: Stripe-style signature header, tamper-proof
- **Delivery semantics**: at-least-once + idempotency key (consumers dedupe on `seq`)
- **Security gate**: https + public addresses only (SSRF protection enforced)

Event sources cover CDR completion, risk alerts, account/balance changes, and other bus subjects (see [API conventions §6](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)).

## Further Reading

- [sdk source](https://github.com/gvos-io/gvos-core/tree/main/sdk) — Go / Python client implementations
- [API](/en/guide/api.md) — five planes and cross-cutting conventions
