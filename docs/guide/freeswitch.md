# FreeSWITCH 引入场景

gvos 默认数据面是 **Kamailio（信令）+ RTPengine（媒体）**。架构图里的 FreeSWITCH B2BUA 标注为「客户需求出现时立项」——本页说明**何时该引入、何时不该引入、引入后如何挂载**。

## 一句话结论

多数话务运营场景**不必先上 FreeSWITCH**。只有当需要「电话交换机 / 呼叫中心应用态」且 Kamailio + RTPengine + Pipecat/LiveKit 无法干净覆盖时，再作为 Trust 内的可选 B2BUA 网关挂载。

## 建议引入的场景

| 触发条件 | 为什么适合 FS | 没有它会怎样 |
|---|---|---|
| **复杂 IVR / 收号树 / 放音排队** | 原生 dialplan、playback、queue、park | 在 Kamailio 硬写很脆；Pipecat 适合智能对话，不适合当传统 CTI 交换机 |
| **通话中应用控制**：保持、静音、强插、监听、三方、耳语、班长监控 | 成熟 call control / eavesdrop | RTPengine 锚定 ≠ 呼叫控制面 |
| **多方会议 / 桥接编排**（非简单两端） | conference / bridge | LiveKit 偏 WebRTC 房间；传统 PSTN 会议常仍要 FS |
| **异构端互操作极重** | B2BUA 完整接管双方对话 | proxy + rtpengine 有时不够「应用化」 |
| **客户要 PBX/呼叫中心能力包**（ACD、技能组排队、坐席状态机与媒体强绑定） | FS 生态 + ESL | 自研成本通常高于挂一层 FS |

## 不建议引入的场景

| 需求 | 用什么 | 原因 |
|---|---|---|
| 运营商对接、拓扑隐藏、IP 准入、LCR、计费、熔断 | Kamailio + gv-core | 已是主路径 |
| 媒体锚定、基础转码、录音、SRTP | RTPengine | 媒体面生产化路径 |
| AI 对话（ASR/LLM/TTS/打断） | [Pipecat](/guide/pipecat) | 原生 SIP，少一跳 |
| 浏览器多方、房间、WebRTC 参与者 | [LiveKit](/guide/livekit) | 房间语义更贴切 |
| 「多挂一个组件保命」 | —— | 只会多一个状态权威与故障域 |

## 引入后的挂法

```
运营商 ──► DMZ Kamailio / RTPengine ──► Trust
                                      ├─ 普通通话：直通坐席 / Pipecat / LiveKit
                                      └─ 需要应用态：进 FreeSWITCH 网关池
                                           ├─ IVR / 排队后再出到坐席或 Agent
                                           └─ 钱面仍由 gv-core 负责（FS 不碰账本）
```

### 挂载纪律

1. **FS 放 Trust**，不要暴露到运营商面（见 [网络规划](/guide/network-planning)）
2. **FS 只当应用 B2BUA 网关**，计费 / 风控 / CDR 仍在 gv-core
3. **按号段或 `gw_id` 选择性进 FS**——全量话务进 FS 会拖垮容量与时延
4. **Pipecat 继续走原生 SIP**；不要默认「AI 必须经 FS」
5. 在管理台把 FS 登记为普通 `gateways` 条目，复用现有熔断与 failover

示例（概念配置）：

```json
PUT /v1/admin/gateways
{
  "gateways": [
    {
      "id": "fs-ivr-1",
      "name": "FreeSWITCH IVR",
      "sip_addr": "freeswitch.trust.local:5060",
      "priority": 0,
      "enabled": true
    }
  ]
}
```

## 决策口令（立项评审可直接用）

- 只要「外线 ↔ 坐席 / Pipecat」两端桥 + 计费路由 → **不上 FS**
- 出现「排队 / 保持 / 监听 / 复杂 IVR / 会议控制」且要长期运营 → **立项 FS**
- 只有 AI 对话智能 → **Pipecat，不上 FS**
- 只有浏览器多方 → **LiveKit，不上 FS**

选型总表见 [Voice Agent 与应用层选型](/guide/voice-agents)。

## 深入阅读

- [部署规划（core 仓库）](https://github.com/gvos-io/gvos-core/blob/main/docs/deployment-plan.md) —— FS 标注为可选 P1 挂载
- [架构设计](https://github.com/gvos-io/gvos-core/blob/main/docs/02-architecture.md) —— FreeSWITCH B2BUA「未启动」状态
- [生产环境网络规划](/guide/network-planning)
