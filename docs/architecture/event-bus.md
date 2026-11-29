# 事件总线

`-nats <url>` 开启后，gvos 所有状态变化流经 NATS JetStream（stream `GVOS`，`gvos.>` 主题域；`gvos.svc.*` 服务面不进流）。这是"计费应答永不等待数据库"的物理基础：计费应答与落库解耦，数据库慢或短暂不可用时事件在总线里等待，消费者追平即可。

![事件总线拓扑](/images/event-bus-topology.svg)

一次通话结束的生命周期作为例子：BYE 到达 → gv-core 发布 `gvos.cdr.completed` → **计费应答立刻返回**（不等 PG）→ CDRW durable 消费者落库、WEBHOOKS durable 消费者分发 → 任一消费者宕机恢复后从自己的 ack 点续投，互不阻塞。

## 主题一览

| Subject | 类型 | 用途 |
|---|---|---|
| `gvos.cdr.completed` | 事件 | CDR 流 → CDRW 落库 / WEBHOOKS 分发（可各自回放） |
| `gvos.call.teardown` | 队列 | 强制拆线指令（执行器宕机不丢，恢复续消费） |
| `gvos.cfg.reload` | 广播 | 费率/黑名单/账户/余额/开关/规则/套餐多副本同步 |
| `gvos.risk.alert` / `gvos.admin.changed` | 事件 | 风控告警 / 审计流（AUDIT worker 消费） |
| `gvos.svc.call.start/answer/end`、`gvos.svc.stats` | req/reply | 无需 HTTP 即可驱动完整通话 |

## 可靠性语义

- **durable 消费者**：CDR 落库、审计、Webhook 分发各是独立 durable，可各自回放
- **NAK 重投 + MaxDeliver 防毒丸**：处理失败的消息进重投队列而非丢失；投递上限防单条毒丸堵塞流
- **写失败不丢**：计费应答与事件发布解耦——数据库慢或短暂不可用时事件在总线里等待，消费者追平即可

## 集群拓扑

3 节点 JetStream 集群（**全互联路由**，R3 副本）：

- 星型拓扑（全部拨同一 seed）在 hub 死时脑裂——实测 nats-1 停后 nats-2/3 零路由；全互联后 hub-down 演练通过
- JetStream 加 volume 持久化（容器重建不丢 durable 历史）
- Kamailio 边缘拨 DNS 轮询别名 `nats`：模块 `nats_url` 只认单服务器字符串；集群 INFO 握手把 mesh 作为 discovered servers 下发，单点重连即跨节点
- 运维注意：改 `--routes` 重启会孤儿化 R3 stream 状态 → 需全集群重启 + gv-core 重建流

## Webhook：事件总线的 HTTP 投影

客户系统不碰 NATS 也能订阅事件：v1 版本化信封（`{v, event, occurred_at, tenant, seq, data}`）、Stripe 风格 HMAC 签名、at-least-once + 幂等键、SSRF 门（https + 公网强制）。详见 [SDK 与 Webhook](/guide/sdk.md)。

## 深入阅读

- [NATS 转型文档](https://github.com/gvos-io/gvos-core/blob/main/docs/nats-event-driven-upgrade.md)
- [核心数据流](/architecture/dataflow.md)
