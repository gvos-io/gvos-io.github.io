# 生产环境网络规划

坐席、Pipecat Voice Agent 与业务控制面通常位于企业内网；运营商 SIP Trunk 在企业外网之外。本页给出可落地的分区模型、附着方式与开墙原则，对应 gvos「公网只暴露边界信令/媒体」的红线。

## 设计目标

1. **运营商永远只碰到 DMZ**（边界 Kamailio + RTPengine）
2. **坐席与 Pipecat 永远只活在 Trust**（内网 SIP 终端平面）
3. **钱面与账本不出边界**（gv-core / PG / Redis 仅 Trust）
4. **内外之间只开白名单、双向可审计的最小通路**

## 四区模型

| 分区 | 放置 | 对外关系 |
|---|---|---|
| **Untrust / 运营商侧** | 运营商 SIP Trunk、公网或专线对端 | 不可直达内网任何业务系统 |
| **DMZ / 边界区** | 对外 Kamailio（SBC）、RTPengine、边缘 LB | 唯一允许与运营商互通的区 |
| **Trust / 业务内网** | gv-core、NATS、Redis、PG、Console、录音网关 | 坐席与管理台所在平面 |
| **Agent 子网**（Trust 内再切） | Pipecat worker、可选 LiveKit SIP | 只被边缘拨入；与坐席 VLAN 分离 |

```
[运营商 SIP Trunk]
        │ 专线 / IPsec / SIP-TLS
        ▼
┌──────────── DMZ ────────────┐
│  Edge LB                    │
│  Kamailio(SBC) ×N           │  ← 拓扑隐藏、IP 准入、SIP 防火墙
│  RTPengine ×M               │  ← 媒体锚定、NAT、可选转码/SRTP
└─────────────┬───────────────┘
              │ 内部信令/控制 + 媒体回程
              ▼
┌──────────── Trust ──────────────────────┐
│  gv-core / NATS / Redis / PG / Console  │
│  内网注册/信令入口                        │
│     ├─ 坐席 Softphone / WebRTC Gateway  │
│     └─ Agent 子网：Pipecat / LiveKit    │
└─────────────────────────────────────────┘
```

## 内网 SIP 终端平面

人工坐席与 Pipecat 同属 Trust，但附着方式不同：

| 端点 | 推荐附着 | 路由依赖 | 网络约束 |
|---|---|---|---|
| **坐席 Softphone** | REGISTER + Digest | 注册域 / 分机路由 | 只连 Trust；禁止直连运营商 |
| **Pipecat（生产主路径）** | **非注册 trunk**（`reg_interval=0`） | `gateways` + `GW_DISPATCH` / `gw_id` | 监听口只对边缘开放 |
| **Pipecat（可选）** | REGISTER | 需边缘 `lookup("location")` | 与坐席共享分机平面后再开 |
| **LiveKit SIP** | 静态网关 | 单端点或多实例网关条目 | host 网络 / 大 UDP 段；仅内网 |

当前边缘主路径无 `lookup(location)`：**Pipecat 生产默认用 trunk 挂网关池**；注册模式留给统一分机路由能力就绪后。详见 [Pipecat 集成](/guide/pipecat)。

## 通路规划

### 运营商 → DMZ

- SIP：优先 TCP/TLS `5061`，或 UDP `5060`；源 IP 白名单 = 运营商信令地址
- RTP/SRTP：固定端口池（例如与 RTPengine 配置一致的 UDP 段），只对运营商媒体网段开放
- 管理口、SSH、Prometheus、Grafana：**禁止**从运营商侧进入

### DMZ → Trust（最小集）

- Kamailio → gv-core：`/v1/call/*` 或 NATS RPC（`X-GVOS-Internal`）
- 配置镜像：gateway-snapshot、ipallow
- RTPengine ↔ 坐席/Agent 媒体：仅必要 UDP 段
- **禁止**：DMZ 直连 PG；禁止 DMZ 主动扫坐席主机

### 坐席 / Agent → Trust

- 坐席：SIP 注册或 WSS；HTTPS Console / CTI
- Agent：边缘出站到 worker 端口池；ASR/LLM/TTS 走独立出口或代理
- **禁止**：坐席/Agent 直连运营商；Agent SIP 口不对坐席网段开放

## 运营商接入选型

| 场景 | 推荐 | 说明 |
|---|---|---|
| 主用生产 | **专线 + DMZ SBC** | 时延稳、可审计 |
| 无专线 | **IPsec / SSL VPN 到 DMZ** | VPN 终结在 DMZ，不要打进业务网 |
| 互联网兜底 | **SIP over TLS + SRTP** | IP 白名单 + 证书校验 |
| 坐席远程 | **企业 VPN / ZTNA → Trust** | 坐席不要以公网 UAC 暴露 |

不要用「坐席或 Pipecat 直接注册到运营商」旁路——那会打穿隔离。

## 安全与运维基线

1. **拓扑隐藏**：对外 Contact/SDP 只暴露 DMZ 地址
2. **媒体锚定**：生产隔离场景建议强制经 RTPengine（便于 NAT、录音、风控）
3. **分区失败域**：DMZ 失陷不应拿到 PG/账本；`GVOS_INTERNAL_TOKEN` 不出 DMZ 管理面
4. **可观测分段**：运营商腿 / 桥接腿 / 坐席或 Agent 腿分别看 ASR、PDD、丢包
5. **双活**：DMZ 至少双 Kamailio + 多 RTPengine；专线主备或双运营商

## 落地顺序

1. 画出四区与资产清单
2. 定运营商对接方式与地址表
3. DMZ 部署边缘 Kamailio + RTPengine
4. Trust 部署 gv-core 与内网坐席/Agent 入口，只开白名单
5. 打通运营商腿 ↔ 坐席/Agent 腿，压测媒体端口与并发
6. 补证书轮换、端口池告警、专线中断与 DMZ 失陷演练

## 与组件选型的关系

| 需求 | 文档 |
|---|---|
| 开墙落表 | [开墙端口清单](/guide/firewall-ports) |
| 多运营商 CIDR / 准入 | [多 Trunk 与 ipallow](/guide/ipallow-multi-trunk) |
| 运营商 DID 呼入计费 | [DID 呼入口径](/guide/did-inbound) |
| 并发与 RTP 池估算 | [容量与媒体端口池](/guide/capacity-media-ports) |
| 余额耗尽强拆验收 | [Teardown 强拆演练](/guide/teardown-drill) |
| 电话 ↔ AI 单人通话 | [Pipecat 集成](/guide/pipecat)（主路径） |
| 浏览器/多方房间 | [LiveKit 集成](/guide/livekit) |
| AI 转坐席 | [转人工（REFER）](/guide/transfer-human) |
| IVR / 排队 / 班长监听 | [FreeSWITCH 引入场景](/guide/freeswitch) |
| 录音落位与调听 | [录音与合规分区](/guide/recording-compliance) |
| 三者怎么选 | [Voice Agent 与应用层选型](/guide/voice-agents) |

## 与集群拓扑的对齐

四区模型在 **compose-ha** 上通常落成「DMZ 主机 + Trust 主机」；在 **K8s** 上不要用单一扁平 CNI 同时承载运营商媒体与账本。推荐：

- 边缘 Kamailio / RTPengine：DMZ 主机池，或 edge 节点池 + `hostNetwork`（媒体）
- gv-core / PG / Redis / NATS：Trust 集群或外置托管
- 细节、粘性策略与反模式：[生产集群架构建议](/guide/cluster-architecture)

## 深入阅读

- [部署形态](/guide/deployment) —— compose / HA / Helm 选型与生产加固
- [生产集群架构建议](/guide/cluster-architecture) —— 混合 K8s、媒体外置、上线清单
- [运维手册](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md) —— IP 白名单与安全加固
- [架构总览](/architecture/overview) —— 控制面与数据面边界
