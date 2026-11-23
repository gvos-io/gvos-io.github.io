# 核心数据流

一次通话在 gvos 里经过的每一跳：呼叫建立（计费锁定）→ 通话中（interim 计费与强制拆线）→ 结束（CDR 落库）。

## 呼叫建立：两种档位，部署时选择

### 档位 A —— NATS RPC（异步，推荐）

```
INVITE → Kamailio
  → nats_publish(gvos.svc.call.start, 载荷带 tindex/tlabel, reply=节点唯一主题)
  → t_suspend()（释放 worker）
  → gv-core 计费锁定（准入 + 预锁 + 链校验）
  → 应答回 gvos-edge-reply-<node>
  → t_continue 恢复（网关重选在恢复路由内）→ 403 / 中继
```

全链 suspend→resume→dispatch **4ms**（3 节点集群含 req/reply 往返）。宕机兜底 `t_set_fr(5000,5000)`：总线全死时 INVITE 在 5s 收到 408 有界失败，不影响进行中通话。

### 档位 B —— HTTP 同步

Kamailio 直接调 `/v1/call/start`，阻塞 worker（children=16 缓解容量）。compose-ha / Helm 当前形态。

| 部署形态 | RPC 档位 | NATS 拓扑 |
|---|---|---|
| docker-compose（单机） | **A** | 3 节点全互联，R3 |
| compose-ha（双机） | B | 单节点 |
| Helm（K8s） | B | 外部 |

依赖声明：RPC 档下 NATS 是呼叫建立关键依赖（宕机 = 新呼叫 5s 内 408 有界失败）；HTTP 档下 NATS 宕机只丢遥测/CDR 总线与配置镜像（60s 内收敛退化）。

## 通话中：interim 计费与强制拆线

- interim driver 每 10s 扣减 → 余额低于阈值 → `gvos.call.teardown` 广播 → 持有 dialog 的节点执行 RPC 终结
- 通话结束：BYE → `gvos.cdr.raw`（载荷含 rtpengine QoS 统计）→ CDRW durable 消费者 → PG

## 配置下发：广播 + 冷启动拉取

变更写 PG `settings`（重启兜底）→ `gvos.cfg.reload` 全量快照广播（网关/IP 准入/黑名单/费率/录音/风控/套餐）→ 各副本与 Kamailio 本地生效——**Kamailio 零 PG 依赖**。

边缘另有 HTTP 对账兜底：IP 准入 30s 轮询、网关 5s 轮询（关闭 Kamailio 重启后空表 503 窗口）。LCR 成本路由：按"费率最低→优先级"排序，序编码进广播 Priority。

## 风控与注册的边缘联动

风控告警（载荷带 SIP username）→ banned htable（1h 过期）→ 边缘直接 403，**零控制面往返**；黑名单前缀 → 边缘 htable 403（正则/白名单语义留控制面，双层防御）；注册事件 → gv-core 镜像 + reg_freq 规则。

## 热路径优化（2026-11-20 交付）

原瓶颈：`Manager.mu` 全局互斥锁内执行 4 次 Redis 往返，单副本吞吐天花板 ≈ 1/锁持有时长。

交付：**AdmitCall 原子准入**（单 Lua 脚本一次往返完成链上并发/CPS 检查 + 全链注册）、锁重构（临界区只剩 map 插入）、CDR 环形缓冲（封顶 10000 条）、Kamailio worker 扩容。

结果：单点锁天花板从 ~470 CPS 抬到 **~4,300 ops/s**（微基准口径），多副本水平扩展不再受此锁约束。

## 深入阅读

- [架构设计 §4 核心数据流](https://github.com/gvos-io/gvos-core/blob/main/docs/02-architecture.md) —— 完整细节与修复清单
- [事件总线](/architecture/event-bus.md)
