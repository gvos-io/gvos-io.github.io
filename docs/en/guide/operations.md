# Operations

Daily operations happen in the console; deep operations follow the gvos-core operations manual. This page is a guided tour of both.

## Daily Operations: the Console

- **Ops console `/ops`**: account top-up, rate maintenance, gateways/LCR, CDR search, recording, risk rules, blocklist, IP admission, reports, webhooks, AXB, API keys, operators, audit — 20+ modules covering the full operations workflow (see the [console page](/en/product/console.md))
- **Tenant portal `/portal`**: sub-accounts, CDRs, self-service webhooks, with strict tenant isolation
- **Realtime dashboard**: read-only NATS subscription → SSE push; Alertmanager alerts ingested into the alert center

Console permissions are assigned per operator role; `meta.permission` maps 1:1 to BFF permission codes; unauthorized deep links are structurally routed to `/403`.

## Deep Operations: the Eight-Chapter Manual

The gvos-core [operations manual](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md) table of contents:

1. **Daily operations** — health checks, key logs
2. **Backup & restore** — incl. the compose-ha two-host setup
3. **Upgrades** — rolling upgrades, SQL migrations, smoke tests
4. **Troubleshooting**
5. **Production hardening checklist** — required reading before go-live
6. **Multi-replica gv-core** — Call-ID stickiness + remote settle in practice
7. **Capacity planning reference**
8. **Support & escalation channels**

Appendices: IP allowlist (source admission), clock discipline (ADR-0004, NTP ±50ms).

## Observability

The out-of-the-box observation stack (`deploy/observability/`):

- **Prometheus**: `/metrics` exposing calls / RPC histograms / ledger writes / bus health
- **Grafana**: preset dashboards
- **Alert rules**: billing stall / zombie calls / bus failure

## Regression Testing

```bash
cd gvos-console && python test/loop_tests.py   # 17 domains × 10 rounds (needs the local stack running)
```

## Support Channels

Issues and PRs are both welcome — billing-semantics changes should start with a failing test (see [CONTRIBUTING](https://github.com/gvos-io/gvos-core/blob/main/CONTRIBUTING.md)).

## Further Reading

- [Operations manual (full text)](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
- [Deployment](/en/guide/deployment.md) — the production hardening checklist
- [Network planning](/en/guide/network-planning.md) — zoning and firewall principles
- [Multi-trunk & ipallow](/en/guide/ipallow-multi-trunk.md) · [Teardown drills](/en/guide/teardown-drill.md)
- [Capacity & media ports](/en/guide/capacity-media-ports.md)
