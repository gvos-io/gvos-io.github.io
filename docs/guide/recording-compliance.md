# 录音与合规分区

录音权威在 **RTPengine fork（gvos 媒体腿）**，不在 AI worker、不在 LiveKit Egress。本页说明链路、分区落位与合规注意，便于网安与业务共同验收。

## 权威与补充

| 产物 | 是否权威 | 用途 |
|---|---|---|
| **rtpengine 录音**（pcap → WAV/MP3 → OSS） | **是** | 话务验收、计费关联、质检、监管调听 |
| LiveKit Egress | 否 | 含 WebRTC 参与者的房间录像补充 |
| Pipecat / 应用侧自录 | 否 | 调试用；不得替代平台录音口径 |

开关：全局 `recordEnabled`（`POST /v1/admin/record`）→ 持久化 + NATS 广播；BILL_LOCK 应答 `record:true` 时边缘 `start_recording()`。

## 链路（生产目标形态）

```
Kamailio start_recording()
        ↓
RTPengine ── spool：DUX pcap + metadata
        ↓
rtpengine-recording ── WAV/MP3（可分轨）
        ↓
Go uploader ──► 对象存储 + PG recordings 索引
        ↓
GET /v1/recording/{call_id} ──► 本地流或 S3 presigned URL
```

现状快照：控制面调听 API 与 uploader 已具备；compose 用 `profile: recording`；HA/K8s 全链路与桶生命周期仍在收口。以 core 仓库 [录音方案](https://github.com/gvos-io/gvos-core/blob/main/docs/recording-oss-upgrade-plan.md) 为准。

## 分区落位

结合 [网络规划](/guide/network-planning)：

| 数据 | 建议分区 | 说明 |
|---|---|---|
| 进行中 spool（pcap） | DMZ 或媒体节点本地盘 | 与 RTPengine 同机；磁盘加密；禁挂载到办公网 |
| 转码 output | 媒体节点或 Trust 旁路 worker | 仅 uploader 可读 |
| 对象存储桶 | Trust / 专有云内网端点 | 公网只出 **短时 presigned GET** |
| PG `recordings` / CDR | Trust | 调听鉴权走 admin / 租户权限 |
| AI 云厂商日志 | Agent 出口外 | **不要**把完整通话音频默认回传第三方；若必须，单独合同与脱敏策略 |

```
[主叫/运营商] ⇄ DMZ(RTP 锚定+fork) ⇄ Trust(坐席/Agent)
                      │
                      ▼
               spool → 转码 → OSS（内网）
                      │
                      ▼
               Console / API 调听（鉴权 + presigned）
```

## 分轨与归属

目标：坐席轨 / 用户轨可分听（`--output-single` 或立体声 `mix-method=channels`）。

归属判定依赖 metadata / SDP 腿信息（A-leg≈平台侧，B-leg≈对端），由 uploader 映射到 `track=agent|user`。AI 场景下「agent 轨」可能是 Pipecat 腿——验收时明确标签语义，避免质检口径混乱。

## 合规清单（落地前勾选）

### 告知与授权

- [ ] 呼入/呼出是否依法需要录音提示音（IVR 或坐席话术）
- [ ] 租户合同是否授权平台存储与质检
- [ ] 跨境：音频与元数据是否出境（AI 云、OSS 区域）

### 访问控制

- [ ] 调听 API 仅运营角色 / 租户范围；审计谁听了哪通
- [ ] presigned URL 短 TTL；禁止永久公开对象 ACL
- [ ] 办公网不能直挂 spool 卷

### 保留与销毁

- [ ] 桶 lifecycle：热→冷→删除与监管保留期对齐
- [ ] CDR `recorded` 与对象删除的对账任务
- [ ] 租户销户时的录音擦除流程

### 完整性

- [ ] call-id 关联 CDR ↔ 录音文件
- [ ] 转码失败孤儿 DUX 告警（勿静默丢）
- [ ] 时钟 NTP（与话单时间窗一致）

## 与 AI / 房间场景

| 场景 | 录音怎么做 |
|---|---|
| Pipecat 直连 | fork 在 Kamailio↔worker 腿，覆盖主叫与 AI 双向 |
| LiveKit | fork 在 gvos↔livekit-sip 腿（混合）；Egress 另存房间全貌 |
| 转人工后 | 第一段 / 第二段各有 call-id 时分别录音；关联字段见 [转人工](/guide/transfer-human) |

## 运维注意

- spool 与 output **必须不同目录**，且 spool 文件系统支持 inotify
- 发行版 rtpengine-recording **无 S3 直传**时，Go uploader 是唯一 OSS 出口
- 容量：MP3 约 0.5MB/分钟·单声道量级，按并发×保留期估桶与磁盘
- **勿把「无媒体 / 未开录音」压测并发直接当开录音容量**：信令档（如 4 核 2000、开发机 2 万线）不含 fork/转码/落盘负载；开录音须按满媒体 + 录音管道单独压测（见 [实测基准](/product/benchmarks)）
- 演示栈勿把 Grafana/调听端口对公网裸奔——见 [开墙端口清单](/guide/firewall-ports)

## 深入阅读

- [录音 OSS 升级方案](https://github.com/gvos-io/gvos-core/blob/main/docs/recording-oss-upgrade-plan.md)
- [媒体面生产就绪](https://github.com/gvos-io/gvos-core/blob/main/docs/media-production-readiness.md)
- [运营与运维](/guide/operations)
