# Voice Agent 与应用层选型

gvos 的边界始终是 **Kamailio + RTPengine + gv-core**。AI、房间、传统呼叫中心应用态，都挂成 Trust 内的**目的地类型**。本页帮助你在 Pipecat、LiveKit、FreeSWITCH 之间选型，并指向详细集成文。

## 快速决策

```
需要复杂 IVR / ACD 排队 / 班长监听 / 保持强插？
  └─ 是 → FreeSWITCH（应用 B2BUA）
  └─ 否 → 需要浏览器 WebRTC 或多方同房？
              └─ 是 → LiveKit SIP + room
              └─ 否 → Pipecat 原生 SIP（主推荐）
```

| 需求 | 推荐 | 文档 |
|---|---|---|
| 电话 ↔ AI 单人通话 | **Pipecat SIPTransport（trunk）** | [Pipecat 集成](/guide/pipecat) |
| 网页客服 / 多方混音 / 房间录制 | **LiveKit** | [LiveKit 集成](/guide/livekit) |
| 传统 IVR、排队、监听、三方 | **FreeSWITCH** | [FreeSWITCH 引入场景](/guide/freeswitch) |
| 运营商隔离与坐席/Agent 落位 | 四区网络模型 | [生产环境网络规划](/guide/network-planning) |

## 三者在拓扑中的位置

```
[运营商] ──► [DMZ: Kamailio + RTPengine] ──► [Trust]
                                              ├─ 坐席 Softphone
                                              ├─ Pipecat worker（网关池）
                                              ├─ LiveKit SIP → room → agent
                                              └─ FreeSWITCH（可选 IVR/ACD）
```

共同点：

- 对外只暴露 DMZ
- 目的地都登记为 `gateways`（或后续 `gw_id` 指派）
- **钱面只在 gv-core**；Agent / FS / LiveKit 不碰账本

## 能力对照

| 能力 | Pipecat | LiveKit | FreeSWITCH |
|---|---|---|---|
| PSTN/SIP 单人 AI 通话 | ✅ 主路径（已 spike） | 可用但偏重 | 过重 |
| 浏览器 WebRTC 同房 | ❌ | ✅ | 弱 / 需额外栈 |
| 多方动态加入 | ❌ | ✅ | ✅ conference |
| 智能对话 pipeline | ✅ | ✅（换 transport） | 需外挂 |
| IVR / 队列 / 保持 / 监听 | 有限（DTMF 等） | 有限 | ✅ |
| 计费与 CDR | 经 gvos 腿，零改语义 | 同左 | 同左（若作网关） |
| 运维复杂度 | 中（worker 池） | 高（server+sip+redis） | 高（PBX 态） |

## 可组合，而非互斥

常见组合：

1. **默认 AI**：DID → Pipecat；转人工 → 坐席
2. **网页协同**：进线 → LiveKit room（AI + 网页坐席）
3. **传统前缀 + AI**：运营商 → FreeSWITCH IVR → 按键后出到 Pipecat 或坐席
4. **同一套 Pipecat pipeline**：电话用 `SIPTransport`，网页用 `LiveKitTransport`

## 平台共用前置（呼入）

无论目的地是 Pipecat 还是 LiveKit，运营商 DID 呼入都依赖：

1. DID 登记与归属租户 / 账户口径
2. trunk 准入下按被叫锁定（而非 Digest 主叫）
3. 控制面指派 `gw_id`（或等价选路）

这些属于平台能力，与传输选型正交。

## 深入阅读

- [DID 呼入口径](/guide/did-inbound) · [转人工（REFER）](/guide/transfer-human) · [录音与合规分区](/guide/recording-compliance)
- [Pipecat 规划稿](https://github.com/gvos-io/gvos-core/blob/main/docs/pipecat-integration-plan.md)
- [LiveKit 规划稿](https://github.com/gvos-io/gvos-core/blob/main/docs/livekit-integration-plan.md)
- [架构总览](/architecture/overview)
- [部署形态](/guide/deployment)
