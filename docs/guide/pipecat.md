# 如何与 Pipecat 集成

**主推荐路径**：用 Pipecat 原生 `SIPTransport`（trunk 模式）把 AI agent 挂在 gvos 现有网关模型上——Kamailio → RTPengine → Pipecat worker **直连**，不经 LiveKit、不经 FreeSWITCH。

Spike 已 e2e 验证：SIPp → Kamailio → rtpengine → pipecat worker，60s 计费通话落 CDR。详细坑位与代码见 core 仓库规划稿。

## 何时选 Pipecat

| 适合 | 不适合（改看别的） |
|---|---|
| 电话 ↔ AI **单人**通话 | 浏览器 / WebRTC 参与者同房 → [LiveKit](/guide/livekit) |
| 要少一跳、少一次编解码 | 复杂 IVR / ACD / 班长监听 → [FreeSWITCH](/guide/freeswitch) |
| PCMU 直达 pipeline（VAD→ASR→LLM→TTS） | 需要房间级 Egress 完整录像（WebRTC 侧） |

选型对照：[Voice Agent 与应用层选型](/guide/voice-agents)。

## 目标拓扑

```
                        ┌─ 信令: Kamailio ──┐
租户/坐席/运营商 ──INVITE──►                 │ BILL_LOCK（计费/风控/CDR 不变）
                        └─ 媒体: rtpengine ◄┘
                                        │
                                        │ RTP (PCMU/8000)
                                        ▼
                       Pipecat worker ×N（trunk，:5070+）
                       SIPTransport → VAD → ASR → LLM → TTS
```

- worker **对 gv-core 零 API 依赖**：只当媒体对端；钱面全在控制面
- 公网只暴露 Kamailio；worker 端口仅内网可达（见 [网络规划](/guide/network-planning)）

## 附着方式：trunk vs 注册

| 方式 | 机制 | gvos 侧 | 建议 |
|---|---|---|---|
| **trunk（非注册）** | `reg_interval=0`，对端直拨监听口 | 登记为 `gateways` 条目 | **生产默认** |
| **registered** | REGISTER 到 SIP 服务器 | 需边缘 `lookup("location")` | 统一分机路由就绪后再开 |

当前边缘 INVITE 流水线不走 location lookup，**注册了也路由不进来**——故 spike/生产主路径只用 trunk。

## 挂载：worker 池 = 网关池

N 个 worker（各占端口）= N 条网关记录：

```json
PUT /v1/admin/gateways
{
  "gateways": [
    {
      "id": "agent-1",
      "name": "pipecat worker 1",
      "sip_addr": "agent-1.trust.local:5070",
      "priority": 0,
      "enabled": true
    },
    {
      "id": "agent-2",
      "name": "pipecat worker 2",
      "sip_addr": "agent-2.trust.local:5071",
      "priority": 1,
      "enabled": true
    }
  ]
}
```

- 经 `gvos.cfg.reload` 广播 → `GW_DISPATCH` 选用，**零新边缘代码**
- worker 无应答 → 现有 `GW_FAILOVER` 熔断 + 重试下一条
- 地址用 K8s Service / 稳定 DNS，避免容器 IP 漂移
- agent 网关的 `Prefixes` / `CostRate` 留空（不走 LCR 成本序）

## 呼叫链路

### 呼出（分机 / 坐席 → agent）

1. 租户分机 REGISTER + Digest，拨打 agent 号段
2. 边缘：IP 白名单 → 封禁 → 黑名单 → Digest → BILL_LOCK →（可选）录音
3. `GW_DISPATCH` 选 worker → INVITE → `auto_answer` → 200 → answer 事件 → interim 扣减
4. BYE → CDR → PG

**计费语义零改动**；拒接/崩溃 = 不产生接通话费。

### 呼入（运营商 DID → agent）

依赖平台 Phase 2 能力（两方案共用）：

1. DID 表 + 按被叫锁定账户（trunk 无 Digest 主叫账户）
2. BILL_LOCK 应答带 `gw_id`（或等价指派）选到 Pipecat 网关
3. 其余同呼出媒体路径

### 转人工（Phase 3）

worker `sip_refer` / `sip_attended_transfer` → REFER 落边缘 → 坐席 DID 路由接住；新话单新计费。

## 生产注意（spike 已踩坑）

1. **一 transport 实例一通话**；进程模型按 per-call 重建或单通话 Pod 生命周期设计
2. **监听端口**：上游曾需 monkey-patch baresip `sip_listen`；跟进正式 API 后删除补丁
3. **`net_interface`**：避免 Via/Contact/SDP 写成 `0.0.0.0`
4. **AOR 匹配**：worker 的 `(user, domain)` 须认领边缘放进 R-URI 的对
5. **`auto_answer`** 仅在 Pipeline 运行时生效——先起 task 再接电话
6. ASR/LLM/TTS（如 DashScope）出公网与 gvos API 解耦；走 Agent 子网独立出口

交付骨架：`gvos-core` 仓库 `deploy/agent-worker/`（`bot.py` + Dockerfile）。

## 红线

1. mediamain 不升级为 agent 媒体面
2. Pipecat 不碰钱面
3. 不跳过 DID 账户口径直接接运营商 trunk
4. 公网只暴露 Kamailio
5. pipecat 独立容器交付，不进 gv-core 依赖树

## 深入阅读

- [完整规划稿（含安装、五个上游坑、CDR 证据）](https://github.com/gvos-io/gvos-core/blob/main/docs/pipecat-integration-plan.md)
- [DID 呼入口径](/guide/did-inbound) · [转人工（REFER）](/guide/transfer-human)
- [LiveKit 集成](/guide/livekit) —— 需要房间语义时
- [生产环境网络规划](/guide/network-planning) · [开墙端口清单](/guide/firewall-ports)
