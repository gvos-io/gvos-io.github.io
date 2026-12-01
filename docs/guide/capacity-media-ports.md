# 容量与媒体端口池估算

容量至少分清 **三套口径**：**信令 + 计费**、**满媒体**、**开录音**。混用会把「2 万线信令达标」误读成「2 万路满媒体带录音」。

## 三套口径（禁止混报）

| 口径 | 含义 | 压测条件要点 | 参考实测 / 目标 |
|---|---|---|---|
| **信令+计费** | INVITE 过边缘、BILL_LOCK、CDR；**可不收流** | hold60 / ladder；**无真实 RTP、无录音 IO** | 云 4 核可承诺约 **100CPS / 2000 并发**；开发机阶梯约 **2 万并发线**；控制面 100CPS 稳态等 |
| **满媒体** | 每通双向 RTP 真实占端口与转发 CPU | 需真实媒体客户端/网关发收 RTP；与上档 **数字不可互换** | 默认池 `30000–60000` ÷ **约 4 端口/通** ≈ **7,500 通** 理论硬顶（单池） |
| **开录音** | 满媒体之上再加 fork / 转码 / 落盘或 OSS | `recordEnabled` + recording 管道有负载；磁盘与对象存储成瓶颈 | 功能链路已验证；**尚无与信令档同规模的公开容量承诺** |

生产验收必须写明：环境（机型/同机或跨机 loadgen）、是否真实媒体、是否开录音。媒体面生产化清单见 core 仓库 `media-production-readiness.md`；数字出处见 [实测基准](/product/benchmarks)。

## 端口池公式

默认（`deploy/entrypoint.sh`）：

```text
PORT_MIN = GVOS_RTPENGINE_PORT_MIN  # 默认 30000
PORT_MAX = GVOS_RTPENGINE_PORT_MAX  # 默认 60000
池大小   ≈ PORT_MAX - PORT_MIN + 1  # ≈ 30001
```

经验公式：

```text
满媒体并发上限 ≈ 池大小 / 4
所需池大小     ≈ 目标并发 × 4 × 安全系数(1.2～1.5)
```

| 目标满媒体并发 | 建议池大小（系数 1.3） | 示例配置 |
|---|---|---|
| 1,000 | ~5,200 | `30000–35200` |
| 3,000 | ~15,600 | `30000–45600` |
| 7,500 | ~30,000 | 默认 `30000–60000` |
| 15,000 | ~78,000 | 扩 MAX，或 **多 RTPengine 分片** |

说明：

- 「4 端口/通」是双向 offer/answer 腿在锚定模式下的工程近似；直通/异常会话会改变占用，以监控为准
- 已删除但未释放的会话会短暂占坑——池要留余量
- 端口池耗尽时边缘行为：同步 `rtpengine_offer` 失败 → **503 Media Unavailable**；branch 失败则 **drop**，不转发无媒体 offer

## CPS 与并发（控制面）

| 旋钮 | 作用 |
|---|---|
| 账户 `max_concurrent` / `max_cps` | 链上准入（Redis Lua `AdmitCall`） |
| Kamailio `children` / NATS workers | HTTP 档位 B 下缓解阻塞 |
| gv-core 多副本 | Call-ID 粘性 + Redis `callmeta` |
| NATS JetStream 深度 | 满载时注意 CDR 事件队列 |

粗算：

```text
稳态 CPS × 平均通话时长(s) ≈ 并发
例：50 CPS × 120s ≈ 6,000 并发（再对端口池验算）
```

形态选型仍见 [部署形态](/guide/deployment)；集群怎么拆媒体面见 [生产集群架构建议](/guide/cluster-architecture)。

## 防火墙必须对齐

RTP 安全组上下界 = `PORT_MIN`～`PORT_MAX`（运营商媒体 CIDR → DMZ）。改池后同步：

1. RTPengine 环境变量 / Helm values  
2. [开墙端口清单](/guide/firewall-ports) / 云安全组  
3. 容量监控告警阈值  

## 多 RTPengine

单池不够时水平扩展媒体节点（架构支持多实例列表；生产需验证 call-id 锚定选点）：

```text
目标并发 15,000
→ 单机默认池不够
→ 2× RTPengine × ~7,500 满媒体 或 扩大单机池 + 内核态转发
```

内核态 `xt_RTPENGINE` 是高吞吐推荐形态（Linux 宿主）；Windows Docker 演练达不到该口径。

## 监控与告警

建议盯：

- 活跃媒体流数 / 端口占用率（接近 80% 告警）
- `503 Media Unavailable` 速率
- 媒体 RTT 超预算计数（已有 `GvosMediaRTTOverBudget` 类规则）
- 控制面 CPS 拒绝（并发/CPS 上限）vs 媒体 503 的比例——区分「账」与「口」瓶颈

## 估算工作表（复制即用）

```text
A. 忙时目标并发（满媒体）: ______
B. 端口/通: 4（或实测）
C. 安全系数: 1.3
D. 所需端口 = A × B × C = ______
E. 单机池能否覆盖？ 是 / 否 → 否则 RTPengine 台数 = ceil(D / 30000)
F. 忙时 CPS: ______ ；平均时长 s: ______ ；校验 A ≈ CPS × 时长
G. 防火墙 UDP 段: ______–______ 与 E 一致
```

## 深入阅读

- [媒体面生产就绪](https://github.com/gvos-io/gvos-core/blob/main/docs/media-production-readiness.md)
- [容量阶梯报告](https://github.com/gvos-io/gvos-core/blob/main/docs/bench/capacity-ladder-2026-11-26.md)
- [实测基准](/product/benchmarks)
- [开墙端口清单](/guide/firewall-ports)
