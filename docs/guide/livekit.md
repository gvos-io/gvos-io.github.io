# 如何与 LiveKit 集成

把自托管 **LiveKit SIP** 挂进 gvos 网关模型：Kamailio → RTPengine → livekit-sip → room → agent worker。与 Pipecat 直连是**同一套网关模型下的两个目的地类型**，不是互相替代。

> 电话 ↔ AI **单人**通话默认走 [Pipecat](/guide/pipecat)。本页只覆盖需要**房间语义**的场景。

## 何时选 LiveKit

| 场景 | 为什么需要 LiveKit | Pipecat 直连为什么不够 |
|---|---|---|
| 浏览器 / WebRTC 参与者进同一通（网页客服、可视化面板） | room = 多方容器；WebRTC 由 LiveKit 承担 | rtpengine 是转发不是混音器 |
| 多路混合（主叫 + AI + 人工同房） | 参与者模型 + 动态加入 | SIPTransport 一实例一通话，无房间 |
| agent 按房间弹性扩缩 | livekit-agents 生态调度 | 直连 = 手工维护网关条目 |
| 房间级录制（含 WebRTC 侧） | Egress | rtpengine fork 只见 SIP leg |

## 目标拓扑

```
                    ┌─ 信令: Kamailio ────────┐
租户/坐席/运营商 ─INVITE─►                     │ BILL_LOCK —— 钱面不变
                    └─ 媒体: rtpengine ◄──────┘
                                      │
                                      ▼
                     livekit-sip（建议 host 网络）
                         │ inbound trunk + dispatch rule
                         ▼
                     LiveKit room
                         ▼
                     agent：livekit-agents
                        或 Pipecat + LiveKit transport（同一套 pipeline）
```

## gvos 侧配置

livekit-sip 就是一条（或一组）网关：

```json
PUT /v1/admin/gateways
{
  "gateways": [
    {
      "id": "livekit-1",
      "name": "livekit-sip",
      "sip_addr": "livekit-sip.trust.local:5060",
      "priority": 0,
      "enabled": true
    }
  ]
}
```

与 Pipecat worker 池的差异：

| | Pipecat trunk 池 | LiveKit SIP |
|---|---|---|
| 条目形态 | N 端口 N 条目 | 通常单端点（多实例则多条目） |
| 熔断粒度 | per-worker | per livekit-sip 实例 |
| 扩缩 | 加 worker + 加网关行 | livekit-sip / server 水平扩 + Redis 会话共享 |

`Prefixes` / `CostRate` 留空；按 DID / `gw_id` 指派（与 Pipecat 共用 Phase 2）。

## 呼叫链路

1. 分机或运营商腿进边缘 → BILL_LOCK
2. `GW_DISPATCH` → livekit-sip（对其为 inbound trunk）
3. dispatch rule 建 room → agent 自动或显式加入
4. 200 OK 回边缘 → answer → interim；BYE → CDR

**计费语义零改动**；超时/拒接走现有 `GW_FAILOVER`。

运营商 DID 呼入与 Pipecat 方案共用同一批前置：DID 表、呼入账户口径、`gw_id` 指派；LiveKit 侧额外按 DID 配置 dispatch rule。

## Agent 技术栈（pipeline 可复用）

| 栈 | 适合 |
|---|---|
| **livekit-agents** | 房间级自动扩缩是主场 |
| **Pipecat + LiveKit transport** | 同一 agent 既接电话又接网页——pipeline 只换 transport |

DashScope 等未内置服务：自写 service 或社区插件（与 Pipecat 直连路径相同约束）。

## 转人工

- 冷转：`transfer_sip_participant` → livekit-sip 向 gvos 腿发 **REFER** → 边缘转发到坐席 DID
- warm/bridge 涉及多方房间操作，单独设计
- 新话单新计费；两段时长分列

## 录音取舍

| 产物 | 权威？ | 说明 |
|---|---|---|
| **rtpengine fork**（gvos↔livekit-sip leg） | **是** | 话务验收口径；接现有录音→OSS 管道 |
| LiveKit Egress | 否（补充） | 含 WebRTC 参与者的房间录像；不替代钱面录音权威 |

## 部署要点

- livekit-sip 官方建议 **`--network host`**（SIP + 大段 UDP 媒体口）
- LiveKit 用的 Redis 与 gv-core **分实例或分 DB**，避免 key 域冲突
- 安全：livekit-sip ↔ gvos 全内网；公网仅 Kamailio；生产开 SIP-TLS
- 默认**自托管**；LiveKit Cloud 与私有化交付姿态冲突，仅客户明确要求时考虑

网络落位见 [生产环境网络规划](/guide/network-planning)。

## 红线

1. 单人电话↔agent **默认 Pipecat**，不为单人通话多背 LiveKit 常驻组件
2. 录音权威在 rtpengine，Egress 不替代
3. agent / livekit 不碰 gv-core 钱面 API
4. Redis key 域纪律不破
5. 不跳过 DID 账户口径

## 深入阅读

- [完整规划稿](https://github.com/gvos-io/gvos-core/blob/main/docs/livekit-integration-plan.md)
- [Pipecat 集成](/guide/pipecat) —— 单人通话主路径
- [DID 呼入口径](/guide/did-inbound) · [转人工（REFER）](/guide/transfer-human) · [录音与合规分区](/guide/recording-compliance)
- [Voice Agent 与应用层选型](/guide/voice-agents)
