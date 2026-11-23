# 状态权威与多副本

"谁是某个状态的唯一权威"决定了一致性机制、故障语义与扩展上限——这是理解 gvos 架构的核心透镜。

## 状态权威矩阵

| 状态类 | 权威 | 一致性机制 |
|---|---|---|
| 配置（账户/费率/网关/IP 准入/黑名单/风控/套餐） | PostgreSQL | 写 PG → `gvos.cfg.reload` 快照广播 → 60s 重播对账 |
| CDR/账本 | PG 月分区 | `uq_cdr_call` 幂等 + 双路径持续对账 |
| 事件 | NATS JetStream | durable 消费者 + NAK 重投 + MaxDeliver 防毒丸 |
| **余额/预锁/并发/CPS/风控滑窗/套餐用量** | Redis（配置即开） | Lua 原子操作 + **fail-closed 计费门** |
| **呼叫结算元数据** | Redis `callmeta`/`callsettled` | Start 写 meta；peer End 可 remote-settle；SETNX 防双扣（TTL 2m） |
| 注册镜像 | 进程内存 + Redis 持久镜像 | reg 事件双写，hash TTL = expires |

**结构性后果（已解除）**："钱的权威 per-replica"曾是 gv-core 必须单副本的全部原因。Redis 收口 + 跨副本结算（callmeta）交付后，**多副本 gv-core 可部署**——须 Call-ID 粘性为主路径。

## 多副本：粘性为主，远程结算兜底

```
Call-ID 粘性（主路径）
  └─ 同一通话的 Start/Interim/End 始终落在同一副本，热路径呼叫态留在本机 map
粘性失效 / 滚动发布
  └─ peer 副本用 Redis callmeta / callsettled 做一次 remote-settle
     （SETNX 防双扣；架构压测 4000 通双结算 0）
```

多副本时钟纪律：单一时间源 + NTP ±50ms。

## Mode A 叶子扣款

`Reserve`/`Commit` 只动主叫叶子 prepaid 余额；上级代理保留并发/CPS 上限，不同额预锁。上级分润若需要，走独立账本行。

## 故障语义

计费门 **fail-closed**：Redis 不可用 = 拒绝新呼叫（503 `BILLING_UNAVAILABLE`），绝不允许无准入放行。风控与套餐可经环境变量放宽：

| 环境变量 | 取值 | 语义 |
|---|---|---|
| `GVOS_RISK_MODE` | `open`（默认）/ `strict` | open：风控 Redis 不可用则跳过 |
| `GVOS_PKG_MODE` | `list_price`（默认）/ `open` | list_price：套餐 Redis 不可用则按列表价计费 |

金额表示：int64 定点化（ADR-0003），7 位小数第 8 位进一。

## 深入阅读

- [Redis 收口方案](https://github.com/gvos-io/gvos-core/blob/main/docs/redis-adoption-plan.md) —— Phase 0-5 全部实施
- [运维手册 §6 多副本](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md) —— 粘性 + 远程结算操作细节
- [核心数据流](/architecture/dataflow.md)
