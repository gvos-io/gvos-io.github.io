# 实测基准

gvos 的性能数字都来自可复现实测，原始报告在 [gvos-core 压测文档](https://github.com/gvos-io/gvos-core/tree/main/docs/bench)。**读数字前先认口径**：无媒体 ≠ 有媒体；不开录音 ≠ 开录音。混报会把「信令计费达标」误读成「满媒体带录音也能扛同样并发」。

## 压测环境与条件（必读）

| 项 | 开发机 | 云 ECS 4 核 |
|---|---|---|
| 宿主 | Windows + Docker Desktop（i7 级多核） | 阿里云 ECS **4 vCPU / ~7GB**，Alibaba Cloud Linux |
| 栈形态 | docker compose 全栈（Kamailio + gv-core + RTPengine + PG + Redis + NATS） | 同左 |
| loadgen | SIPp / 自研 regload，**与被测栈同机** | 同机（抢核会压低可测 CPS） |
| 主场景脚本 | `hold60` / ladder：INVITE→200→ACK→保持→BYE | 同左 |

| 条件维度 | 已大规模压测的公开数字 | 说明 |
|---|---|---|
| **媒体** | **无真实 RTP**（SIPp 不收流；SDP 可走 rtpengine 轻量锚定） | 「2000 / 9853 / 2 万并发线」均属此档 |
| **录音** | **无录音编码/落盘负载**（开关功能另测；非并发容量档） | 开录音 = fork + pcap/MP3 + 磁盘/OSS，成本与无媒体档不可比 |
| **计费/对账** | 开启（bill-lock、CDR、ledger 平账为质量门） | 控制面正确性门，不是媒体门 |
| **满媒体** | 小规模功能/端口行为验证；**无与上表同口径的 4 核大规模数字** | 满媒体硬顶另见端口池估算（约 7,500 通/默认单池） |
| **开录音大规模** | **尚未作为容量档公开承诺** | 功能链路见录音文档；容量需独立复测 |

一句话：**表中 CPS / 并发数字 = 信令 + 计费面、无真实媒体、无录音 IO 的可复现结果。**

## 关键指标（信令+计费面 · 无真实媒体 · 无录音负载）

| 指标 | 开发机 | 云 ECS 4 核 |
|---|---|---|
| 全栈 100CPS × 大批次 | **10000/10000**（PDD p99 5ms） | **100%**（PDD p99 4ms，见云天花板报告批次） |
| bill-lock RPC | p50 2.8ms（3 节点 R3） | p99 4-6ms |
| 并发通话（hold≈60s） | **9,853 同时在线**（CPU 余量大） | **2,000 精确保持**（duration=61s 全对） |
| 20 万注册 | — | **199,552/200,000 = 99.78%** @36/s × 95min |
| 对账 | CDR = ledger 逐分零漂移 | 同左 |

开发机另有阶梯压测至约 **2 万并发线**（同为无真实媒体、无录音负载口径），见 [capacity ladder](https://github.com/gvos-io/gvos-core/blob/main/docs/bench/capacity-ladder-2026-11-26.md)。云上 4 核「可承诺」写 2000，是同机 loadgen 下的**保守承诺**，不是栈硬顶（当时栈侧 CPU 常 &lt;30%）。

## 满媒体 / 开录音：为何不能套用上表

| 口径 | 多耗什么 | 公开状态 |
|---|---|---|
| 无媒体信令+计费 | 会话态、Redis 锁账、CDR | **上表数字适用** |
| 满媒体（双向 RTP） | 端口池（约 4 口/通）、转发 CPU、带宽、内核缓冲 | 理论/估算见 [容量与媒体端口池](/guide/capacity-media-ports)；4 核大规模未与上表同测 |
| 开录音 | 上述 + fork、转码、磁盘/对象存储 IO | 功能已通；**容量勿用 2000/2 万线数字外推** |

## 计费热路径

单副本 call-start 微基准（优化后，compose 单机 3 轮中位；**无 SIP 边缘、无 RTP**）：

![计费热路径优化前后](/images/benchmarks-hotpath.svg)

| 指标 | 基线 | 优化后 | 变化 |
|---|---|---|---|
| Start+End（ledger 路径） | ~348µs/op | ~226µs/op | **-35% 延迟 / +52% 吞吐** |
| 端到端 300 CPS 档 p99 | 165.9ms | 136.1ms | -18% |
| 端到端 600 CPS 档 p99 | 350.6ms | 271.4ms | -23% |

单点锁天花板从 ~470 CPS 抬到 ~4,300 ops/s（微基准口径），多副本水平扩展不再受此锁约束。

## 诚实声明

- 200CPS+ 的测量上限常是**压测机自限**（SIPp/同机抢核），栈侧计数器全绿、CPU &lt; 30%；见[云上天花板报告](https://github.com/gvos-io/gvos-core/blob/main/docs/bench/cloud-ceiling-2026-11-21.md)
- 信令边缘已过 100CPS / 2000 并发（4c 可承诺）/ 20 万注册；更高 CPS 需 **loadgen 与被测栈分离**
- 管理令牌默认 `dev-admin-token`、DB 密码 `gvos_dev`——演示默认值，**生产必须更换**

## 报告目录

完整压测报告族（gvos-core 仓库 `docs/bench/`）：

- 自测报告（130 项） · 验收报告 v0.3 · RPC 档验收
- 10 轮缺陷压测 ×2 · 100CPS 修复收官
- 容量基线 vs 裸 Kamailio · 天花板报告 · 云 ECS 天花板 + 20 万注册
- 容量阶梯（2 万线信令口径） · 渗透自测 · SRTP/DTLS 验证规程

## 深入阅读

- [压测文档目录](https://github.com/gvos-io/gvos-core/tree/main/docs/bench) —— 全部报告原文
- [容量与媒体端口池](/guide/capacity-media-ports) —— 信令 / 满媒体 / 录音分列
- [部署形态](/guide/deployment.md) —— 容量目标对应的部署形态
