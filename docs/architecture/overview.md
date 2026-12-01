# 架构总览

gvos 的第一设计决定是**控制平面与数据平面分离**：信令/媒体用久经考验的开源组件（不重造协议栈），计费/路由/租户/风控/CDR 全部自研——那正是传统一体机最难被验证和替换的 80%。

## 四大总原则

1. **控制面与数据面分离** —— 自研 Go 控制面（`internal/` 16 包）+ 开源数据面（`deploy/` 编排 Kamailio/RTPengine）
2. **API-first** —— 管理台只是 REST API 的一个消费者；OpenAPI 3.1 从代码生成
3. **无状态信令、可水平扩展媒体** —— Kamailio 零 PG 依赖，配置/黑名单走 NATS 镜像（60s 重播对账）；媒体直通模式下信令面故障不影响进行中通话
4. **计费零丢失** —— CDR 与账本双路径独立持久化、`uq_cdr_call` 幂等落库、持续对账

## 组件拓扑

![gvos 组件拓扑](/images/architecture-overview.svg)

四大平面自上而下：**管理面**（gvos-console + REST API）→ **控制平面**（gv-core ×N 承载账户/费率/风控/套餐/CDR 管道，gvos-asr 与 gvos-migrate 为伴生工具）→ **数据平面**（Kamailio ×N 信令 + RTPengine ×M 媒体）→ **存储层**（PostgreSQL 权威 + NATS 事件总线 + Redis 运行时权威 + 对象存储 + 可观测栈）。

## 技术选型理由

| 领域 | 选择 | 落选方案与理由 |
|---|---|---|
| 信令 | **Kamailio 6.1** | OpenSIPS——无原生 nats 模块，这是选型决定性因素之一 |
| 媒体 | **RTPengine** | 内核态转发 + 录音 fork，端口池 30k |
| 控制面 | **Go，零框架**（标准库 ServeMux） | 内存安全 + goroutine 模型；零框架 = 升级路径不受制于第三方 |
| 总线 | **NATS JetStream** | Kafka——运维成本高；仅客户强制集成时加桥接层 |
| 运行时权威 | **Redis**（Lua 原子操作） | 余额/预锁/并发/CPS 需要亚毫秒读写，PG 做不到 |
| 账务权威 | **PostgreSQL 16，月分区** | CDR/账本逐分对账需要关系数据库的约束力 |

## 仓库形态

Go 1.21+，vendor 依赖自包含；三形态部署：docker-compose（单机）→ compose-ha（双机）→ Helm（K8s）。

生产拓扑上坚持 **控制面/信令可编排、媒体面按网元对待**：K8s 混合架构下媒体默认外置或 `hostNetwork`，详见 [生产集群架构建议](/guide/cluster-architecture)。

## 深入阅读

- [架构设计全文](https://github.com/gvos-io/gvos-core/blob/main/docs/02-architecture.md) —— 含状态权威矩阵与数据流细节
- [状态权威与多副本](/architecture/state.md)
- [生产集群架构建议](/guide/cluster-architecture.md) · [生产环境网络规划](/guide/network-planning.md) · [Voice Agent 选型](/guide/voice-agents.md)
