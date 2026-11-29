# Event Bus

With `-nats <url>` enabled, all gvos state changes flow through NATS JetStream (stream `GVOS`, subject domain `gvos.>`; the `gvos.svc.*` service plane stays out of the stream). This is the physical basis of "the billing answer never waits on a database": the billing answer is decoupled from persistence — when the database is slow or briefly unavailable, events wait on the bus and consumers catch up.

![Event bus topology](/images/event-bus-topology-en.svg)

One call's end-of-life as an example: BYE arrives → gv-core publishes `gvos.cdr.completed` → **the billing answer returns immediately** (no PG wait) → the CDRW durable consumer persists, the WEBHOOKS durable consumer dispatches → any consumer that dies resumes from its own ack point after recovery, without blocking the others.

## Subjects at a Glance

| Subject | Type | Purpose |
|---|---|---|
| `gvos.cdr.completed` | event | CDR stream → CDRW persistence / WEBHOOKS dispatch (each independently replayable) |
| `gvos.call.teardown` | queue | forced-teardown commands (not lost if the executor dies; consumption resumes on recovery) |
| `gvos.cfg.reload` | broadcast | rates/blocklist/accounts/balances/switches/rules/packages multi-replica sync |
| `gvos.risk.alert` / `gvos.admin.changed` | event | risk alerts / audit stream (AUDIT worker consumes) |
| `gvos.svc.call.start/answer/end`, `gvos.svc.stats` | req/reply | drive complete calls without HTTP |

## Reliability Semantics

- **Durable consumers**: CDR persistence, audit, and webhook dispatch each run as independent durables, each independently replayable
- **NAK redelivery + MaxDeliver poison-pill guard**: failed messages re-enter a retry queue rather than being lost; a delivery cap keeps one poison message from clogging the stream
- **Failed writes are not lost**: billing answers are decoupled from event publication — when the database is slow or briefly unavailable, events wait on the bus and consumers catch up

## Cluster Topology

3-node JetStream cluster (**full-mesh routing**, R3 replicas):

- A star topology (everyone dialing the same seed) splits the brain when the hub dies — observed live: with nats-1 stopped, nats-2/3 had zero routes; after full-mesh, the hub-down drill passed
- JetStream on persistent volumes (container rebuilds do not lose durable history)
- Kamailio edges dial a DNS round-robin alias `nats`: the module's `nats_url` accepts only a single server string; the cluster INFO handshake hands the mesh down as discovered servers, so a single-point reconnect lands cross-node
- Ops note: restarting with changed `--routes` orphans the R3 stream state → restart the whole cluster and have gv-core recreate the streams

## Webhooks: the HTTP Projection of the Bus

Customer systems can subscribe to events without touching NATS: v1 versioned envelope (`{v, event, occurred_at, tenant, seq, data}`), Stripe-style HMAC signature, at-least-once + idempotency key, SSRF gate (https + public internet enforced). See [SDK & Webhooks](/en/guide/sdk.md).

## Further Reading

- [NATS event-driven upgrade doc](https://github.com/gvos-io/gvos-core/blob/main/docs/nats-event-driven-upgrade.md)
- [Core Data Flows](/en/architecture/dataflow.md)
