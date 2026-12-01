# 生产部署集群架构建议

本文给出 **生产环境** 下 gvos 的推荐集群切分与反模式。选型表见 [部署形态](/guide/deployment)；分区与开墙见 [生产环境网络规划](/guide/network-planning)。

## 一句话结论

- **近期主力交付**：`compose-ha`（双机 / 少量固定主机）+ 固定 SIP LB + 同机或独立 RTPengine。
- **K8s / Helm**：只把 **控制面与无状态信令** 云原生化；**媒体面默认出集群**（或专用节点池 + `hostNetwork`），不要把 RTPengine 当普通 Deployment + ClusterIP 上生产。
- **验收口径必须拆开**：信令/计费并发 ≠ 满媒体并发（见 [容量与媒体端口池](/guide/capacity-media-ports)）。

## 为什么不能「全家进一个 K8s Service」

SIP 把头字段 / SDP 里的 **IP:Port 写进业务报文**；RTP 还要 **每通话动态占用大段 UDP**，且整路媒体必须粘在同一 RTPengine 实例。这与 K8s 默认的「VIP + DNAT/SNAT + 任意后端 Pod + 逐端口声明」冲突明显：

| 平面 | 协议特征 | 对编排的要求 |
|---|---|---|
| 信令（Kamailio） | 固定口（5060/5061/WSS）；状态可外置或接受新呼叫短暂中断 | 可用 UDP/TCP LB；须配置对外 **advertise** 地址；禁止端口改写 |
| 媒体（RTPengine） | 上万连续 UDP；SDP 通告地址必须真实可达；通话级粘滞 | **禁止** 普通 kube-proxy 乱甩媒体包；优先外置主机池，或 DaemonSet + `hostNetwork` + 端口不翻译 |
| 控制面（gv-core） | HTTP/NATS；多副本需 Call-ID 粘性 + Redis | 最适合标准 Deployment / HPA |
| 存储（PG / NATS / Redis） | 强状态 | **外置 HA**（Patroni / 托管 / 专用集群），chart 故意不内置 |

因此：gvos 的「云原生」优先落在 **控制面弹性与声明式交付**，而不是强行把 SBC/媒体网元塞进 Pod 网络。

## 推荐拓扑

### A. 生产默认：compose-ha / 固定主机集群（ICP-1）

```
                    [运营商]
                        │
                   SIP / RTP
                        ▼
              ┌──── DMZ / 边缘 ────┐
              │  SIP LB / DNS SRV  │
              │  Kamailio ×2+      │
              │  RTPengine ×1..M   │  ← 宿主机网或直绑 NIC；端口池固定
              └─────────┬──────────┘
                        │ 内网控制 / 媒体回程
              ┌─────────▼──────────┐
              │  gv-core ×1..N     │  ← N>1 须 Redis + Call-ID 粘性
              │  NATS ×3（建议）   │
              │  PG 主备或 Patroni │
              │  Redis / Console   │
              └────────────────────┘
```

落地要点：

1. 上线前补齐：**NATS 三节点**、**SIP 入口 LB**；PG 按 RTO 需求升 Patroni（见 core `deploy/patroni/`）。
2. Kamailio 无状态：LB **不需要** Call-ID 粘性；gv-core 多副本才需要。
3. 多 RTPengine：用 call-id（或等价）锚定选点；缩容前先排水新呼叫，在途通话随实例消亡——**不要**对媒体做 HTTP 式 HPA 缩容。
4. 硬件基线（与压测口径对齐）：媒体节点约 16 vCPU / 32GB / 万兆；信令节点约 8 vCPU / 16GB。

### B. 大规模 / SaaS：K8s 混合架构（推荐形态）

```
┌──────────── K8s 集群（Trust / 控制）────────────┐
│  gv-core Deployment（HPA）                      │
│  Kamailio Deployment + SIP UDP/TCP LoadBalancer │  ← advertise = LB/VIP
│  （可选）观测、Console API                       │
│  不跑：生产 RTPengine 满媒体路径（默认）          │
└─────────────────────┬───────────────────────────┘
                      │ ng 控制面 (2223/udp 等)
                      ▼
┌──────────── 媒体节点池（DMZ）───────────────────┐
│  RTPengine ×M：裸机 / VM / 专用 Node + hostNetwork │
│  公网 IP:Port ≡ 进程监听端口（禁止端口映射改写）   │
│  可选内核模块 xt_RTPENGINE                        │
└─────────────────────────────────────────────────┘
        PG / NATS / Redis → 集群外托管或专用 Stateful 集群
```

Helm 边界（`deploy/helm/gvos`）已按此设计：`database.dsn` / `nats.url` / `redis.url` 外置；`media.rtpengine.host` 指向媒体池。chart 骨架仍在补齐 rtpengine DaemonSet / cfg 渲染——**在补齐前不要把 raw `deploy/k8s/04-rtpengine.yaml` 当生产媒体**（该清单仅开 ng 口，面向无真实媒体的 bench）。

### C. 可选：集群内媒体（仅专用节点）

仅当运维接受下列约束时使用：

- DaemonSet（或每节点一实例）+ **`hostNetwork: true`**
- 每节点固定 RTP 端口切片；对外通告 **节点公网 IP**
- 绕开或限制 overlay CNI 对媒体路径的影响
- 不用 ClusterIP 负载均衡通话中 RTP；Kamailio 持有明确的 rtpengine 实例列表

这是「用 K8s 调度的传统网元」，不是无状态微服务。

## 粘性与负载均衡（勿混用）

| 流量 | 粘性策略 | 说明 |
|---|---|---|
| 运营商 → Kamailio | 通常 **不需要** Call-ID 粘性 | 边缘无状态；依赖 advertise + 共享配置镜像 |
| 边缘 → gv-core `/v1/call/*` | **Call-ID 粘性**（主路径） | 另配 `GVOS_REDIS_URL`；粘性失效靠 `callmeta`/`callsettled` 兜底 |
| Kamailio → RTPengine | **实例级锚定**（如 call-id hash） | 通话建立后 RTP 不得漂移到其他实例 |
| 浏览器 / API Ingress | 标准 HTTP 会话策略即可 | 与 SIP 媒体无关 |

## 生产反模式（明确禁止对外承诺）

1. **Helm 一键 = 运营商可接 + 满媒体** —— chart 生产化与媒体 DaemonSet 仍在路线图中；须按拓扑 B/C 单独验收媒体。
2. **RTPengine Deployment + 仅 ClusterIP:2223** —— 只适合无媒体压测；真实 RTP 会因端口段与地址通告失败。
3. **对媒体副本做自动缩容** —— 会直接切断在途通话。
4. **云 LB / Service 改写 SIP 或 RTP 端口** —— SDP/Contact 与真实到达端口不一致 → 单通或无声。
5. **用信令 CPS / 无媒体并发数字承诺满媒体或开录音容量** —— 单池约 `30000–60000` ≈ **7,500 通** 满媒体硬顶量级；开录音另加转码与磁盘/OSS，系数与监控见容量文档与 [实测基准](/product/benchmarks)。
6. **扁平单网络跑 DMZ + 账本** —— 与 [网络规划](/guide/network-planning) 四区模型冲突；K8s 至少用 edge 节点池 / NetworkPolicy，或媒体/SBC 不进业务集群。

## SLA 拆分（交付话术）

| 平面 | 弹性手段 | 故障语义 |
|---|---|---|
| 控制面 gv-core | 多副本 + Redis + Call-ID LB | 可滚动升级；粘性丢失时防双扣 |
| 信令 Kamailio | 多副本 + SIP LB | Pod/进程漂移主要影响 **新呼叫**；媒体直通时在途通话可继续 |
| 媒体 RTPengine | 横向加节点 + 排水下线 | 实例没了 = 其上通话媒体中断 |
| 存储 | Patroni / 托管 / NATS 集群 | 独立 RPO/RTO，不与信令 HPA 绑在一起 |

运维 Runbook 应按上表拆分：不要在媒体告警时习惯性执行 `kubectl scale`。

## 分阶段建议

| 阶段 | 架构选择 | 必做 |
|---|---|---|
| POC / 演示 | 单机 `docker-compose` | 演示凭据，不上生产 |
| 首批生产（当前） | **拓扑 A** | NATS×3、SIP LB、满媒体演练、HA drill 归档 |
| 大客户 / 自营 SaaS | **拓扑 B**（+ 按需 C） | 外置 PG/NATS/Redis；媒体池独立；advertise 与端口不改写验收 |
| 高吞吐媒体 | Linux + `xt_RTPENGINE` | 见 core `docs/media-production-readiness.md` |

## 检查清单（上线前）

- [ ] 四区或等价隔离：运营商只碰 DMZ
- [ ] SIP/RTP 安全组上下界 = 实际端口池；管理口不对运营商开放
- [ ] Kamailio 对外 Contact/SDP 只暴露 DMZ LB 或节点公网地址
- [ ] RTPengine：外置或 hostNetwork；公网端口未做映射改写
- [ ] gv-core N>1 ⇒ Redis + Call-ID 粘性
- [ ] 验收报告分列「信令/计费」与「满媒体」两套数字
- [ ] 媒体扩缩容与信令/控制面扩缩容 Runbook 分开

## 深入阅读

- [部署形态](/guide/deployment) —— compose / HA / Helm 载体与加固表
- [生产环境网络规划](/guide/network-planning) —— DMZ / Trust / Agent 子网
- [容量与媒体端口池](/guide/capacity-media-ports) —— 7,500 通估算与多实例分片
- [开墙端口清单](/guide/firewall-ports)
- [部署规划（core）](https://github.com/gvos-io/gvos-core/blob/main/docs/deployment-plan.md) · [媒体生产就绪清单](https://github.com/gvos-io/gvos-core/blob/main/docs/media-production-readiness.md)
