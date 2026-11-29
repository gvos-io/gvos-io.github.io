# 实测基准

gvos 的所有性能数字都来自可复现的实测，方法与原始数据公开在 [gvos-core 压测文档](https://github.com/gvos-io/gvos-core/tree/main/docs/bench)。测试环境：**开发机**（Windows Docker Desktop，全栈含信令+媒体+计费）与**阿里云 ECS 4 核**（同机 loadgen 口径）。

## 关键指标

| 指标 | 开发机 | 云 ECS 4 核 |
|---|---|---|
| 全栈 100CPS × 1 万通 | **10000/10000**（PDD p99 5ms） | **100%**（PDD p99 4ms） |
| bill-lock RPC | p50 2.8ms（3 节点 R3） | p99 4-6ms |
| 并发通话 | **9,853 同时在线**（CPU 余量大） | **2,000 精确保持**（duration=61s 全对） |
| 20 万注册 | — | **199,552/200,000 = 99.78%** @36/s × 95min |
| 对账 | CDR = ledger 逐分零漂移（多轮 1 万通级验证） | 同左 |

## 计费热路径

单副本 call-start 微基准（优化后，compose 单机 3 轮中位）：

![计费热路径优化前后](/images/benchmarks-hotpath.svg)

| 指标 | 基线 | 优化后 | 变化 |
|---|---|---|---|
| Start+End（ledger 路径） | ~348µs/op | ~226µs/op | **-35% 延迟 / +52% 吞吐** |
| 端到端 300 CPS 档 p99 | 165.9ms | 136.1ms | -18% |
| 端到端 600 CPS 档 p99 | 350.6ms | 271.4ms | -23% |

单点锁天花板从 ~470 CPS 抬到 ~4,300 ops/s（微基准口径），多副本水平扩展不再受此锁约束。

## 诚实声明

- 200CPS+ 的测量上限是**压测机自限**（SIPp/桥接），栈侧计数器全绿、CPU < 30%；生产 Linux 节点 + 横向扩展的完整容量矩阵见[云上天花板报告](https://github.com/gvos-io/gvos-core/blob/main/docs/bench/cloud-ceiling-2026-11-21.md)
- 信令边缘已过 100CPS 全栈 / 2000 并发 / 20 万注册压测；架构补充后 10 轮 SIPp **3999/4000 ≈ 99.975%**；300CPS+ 的 PRD 目标需 loadgen 与被测栈分离复测
- 管理令牌默认 `dev-admin-token`、DB 密码 `gvos_dev`——均为演示默认值，**生产部署必须更换**

## 报告目录

完整压测报告族（gvos-core 仓库 `docs/bench/`）：

- 自测报告（130 项） · 验收报告 v0.3 · RPC 档验收
- 10 轮缺陷压测 ×2 · 100CPS 修复收官
- 容量基线 vs 裸 Kamailio · 天花板报告 · 云 ECS 天花板 + 20 万注册
- 渗透自测 · SRTP/DTLS 验证规程

## 深入阅读

- [压测文档目录](https://github.com/gvos-io/gvos-core/tree/main/docs/bench) —— 全部报告原文
- [部署形态](/guide/deployment.md) —— 容量目标对应的部署形态
