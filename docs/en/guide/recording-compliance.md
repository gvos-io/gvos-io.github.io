# Recording & Compliance Zoning

Recording authority is **RTPengine fork on the gvos media leg** — not the AI worker, not LiveKit Egress. This page covers the pipeline, zone placement, and compliance checks for joint security/business acceptance.

## Authority vs Supplement

| Artifact | Authoritative? | Use |
|---|---|---|
| **rtpengine recording** (pcap → WAV/MP3 → OSS) | **Yes** | Telephony acceptance, billing link, QA, regulated playback |
| LiveKit Egress | No | Room capture including WebRTC participants |
| Pipecat / app self-record | No | Debug only; never replaces platform recording |

Toggle: global `recordEnabled` (`POST /v1/admin/record`) → persist + NATS broadcast; edge `start_recording()` when BILL_LOCK replies `record:true`.

## Pipeline (Production Target)

```
Kamailio start_recording()
        ↓
RTPengine ── spool: DUX pcap + metadata
        ↓
rtpengine-recording ── WAV/MP3 (optional split tracks)
        ↓
Go uploader ──► object storage + PG recordings index
        ↓
GET /v1/recording/{call_id} ──► local stream or S3 presigned URL
```

Snapshot: control-plane playback API and uploader exist; compose uses `profile: recording`; HA/K8s full path and bucket lifecycle are still tightening. Source of truth: [recording plan](https://github.com/gvos-io/gvos-core/blob/main/docs/recording-oss-upgrade-plan.md).

## Zone Placement

With [network planning](/en/guide/network-planning):

| Data | Prefer | Notes |
|---|---|---|
| In-flight spool (pcap) | DMZ / media-node local disk | Co-located with RTPengine; disk encryption; never mount to office LAN |
| Transcode output | Media node or Trust-side worker | Uploader-readable only |
| Object bucket | Trust / private-cloud endpoint | Public surface = **short-lived presigned GET** only |
| PG `recordings` / CDR | Trust | Playback auth via admin / tenant roles |
| AI vendor logs | Agent egress | Do **not** default full-call audio to third parties; contract + redaction if required |

```
[Caller/carrier] ⇄ DMZ(RTP anchor+fork) ⇄ Trust(human/AI)
                      │
                      ▼
               spool → transcode → OSS (private)
                      │
                      ▼
               Console / API playback (auth + presigned)
```

## Split Tracks

Goal: separate human/user (or AI) tracks (`--output-single` or stereo `mix-method=channels`).

Ownership uses metadata / SDP legs (A-leg ≈ platform side, B-leg ≈ peer), mapped by the uploader to `track=agent|user`. In AI calls the “agent” track may be the Pipecat leg — freeze label semantics before QA acceptance.

## Compliance Checklist

### Notice & consent

- [ ] Legal requirement for recording announcement (IVR or script)
- [ ] Tenant contract authorizes storage and QA
- [ ] Cross-border: audio/metadata egress (AI cloud, OSS region)

### Access control

- [ ] Playback API limited by ops role / tenant scope; audit who played what
- [ ] Presigned URLs short TTL; no permanent public ACLs
- [ ] Office LAN cannot mount spool volumes

### Retention & deletion

- [ ] Bucket lifecycle hot→cold→delete matches retention policy
- [ ] Reconcile CDR `recorded` vs object deletion
- [ ] Tenant offboarding erasure runbook

### Integrity

- [ ] call-id links CDR ↔ recording objects
- [ ] Alert on orphan DUX after transcode failure
- [ ] NTP discipline (align with CDR time windows)

## AI / Room Scenarios

| Scenario | Recording |
|---|---|
| Pipecat direct | Fork on Kamailio↔worker leg covers caller ↔ AI |
| LiveKit | Fork on gvos↔livekit-sip leg (mix); Egress for full room |
| After human transfer | Separate call-ids ⇒ separate recordings; correlate per [transfer](/en/guide/transfer-human) |

## Ops Notes

- spool and output **must be different directories**; spool FS needs inotify
- Distro rtpengine-recording **without S3 direct upload** ⇒ Go uploader is the only OSS path
- Capacity ballpark: ~0.5MB/min mono MP3 × concurrency × retention
- **Do not treat no-media / recording-off bench concurrency as recording-on capacity**: signaling-tier numbers (e.g. 4-core 2000, ~20k lines on a laptop) exclude fork/transcode/spool load; retest with full media + recording pipeline (see [Benchmarks](/en/product/benchmarks))
- Demo stacks must not expose Grafana/playback ports publicly — see [firewall ports](/en/guide/firewall-ports)

## Further Reading

- [Recording OSS plan](https://github.com/gvos-io/gvos-core/blob/main/docs/recording-oss-upgrade-plan.md)
- [Media production readiness](https://github.com/gvos-io/gvos-core/blob/main/docs/media-production-readiness.md)
- [Operations](/en/guide/operations)
