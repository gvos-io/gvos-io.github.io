# Teardown 强拆与余额耗尽演练

通话中 interim 扣减发现余额不足（或显式强拆）时，gv-core 发布 **`gvos.call.teardown`**，全部信令节点收到；**持有 dialog 的节点**执行 `dlg.terminate_dlg`，其余 no-op。本页给出机制说明与可重复演练步骤。

> 代码路径已就绪；「拆线延迟 &lt;1s」硬指标在部分环境仍属待测项——演练时请记录 P50/P99，写入验收报告。

## 机制

```
interim（默认约每 10s）扣减
        ↓ 余额低于阈值 / 耗尽
gv-core 标记并 publish gvos.call.teardown
        ↓
NATS JetStream（TEARDOWN durable）
        ↓ 广播到各 Kamailio 节点
持有 dialog 者：JSON-RPC dlg.terminate_dlg(callid, from-tag, to-tag)
        ↓
BYE 两侧 → CDR / 结算（防双扣：callsettled SETNX）
```

相关事件（Webhook 可订）：`call.teardown`、`account.low_balance`（阈值字段 `low_balance`，每账户约每小时最多一次，充值后重新武装）。

多副本注意：Interim / teardown 热状态在 **本机 map**——LB 需 **Call-ID 粘性**；粘性丢失时靠 Redis `callmeta` / `callsettled` 兜底结算。

## 演练前准备

- [ ] 演示或预发栈健康：`/healthz`、Kamailio、RTPengine、NATS、Redis
- [ ] 测试账户已知初始余额；费率已知（便于算「还能打多久」）
- [ ] 能抓 Kamailio / gv-core 日志（关键词 `TEARDOWN`）
- [ ] 可选：Webhook 订阅 `call.teardown` / `account.low_balance` 到测试接收器
- [ ] 多副本时确认 Call-ID 粘性或接受 remote-settle 路径

## 演练 A：余额耗尽自动拆线

1. **设低余额**  
   对测试账户 topup 到仅够数十秒通话的额度（按费率反算）。可选：`PATCH` 账户 `low_balance` 以便先观察到低余额事件。

2. **打通保持通话**  
   用 SIPp / 软电话建立经完整计费链路的通话（勿只用内存 demo 绕过边缘）。

3. **观察 interim**  
   gv-core 日志应周期性扣减；接近阈值时可能先出现 `account.low_balance`。

4. **期望拆线**  
   - gv-core：`TEARDOWN <call-id> reason=...`  
   - Kamailio：`TEARDOWN terminated dialog ...` 或他节点 `no-op`  
   - 主被叫收到 BYE / 通话结束  
   - CDR 落库，`release` 等字段可区分非用户主动挂断（以实际枚举为准）  
   - 账本与 CDR **逐分对账**，无双扣

5. **记录指标**  

| 指标 | 记录值 |
|---|---|
| 余额触顶 → TEARDOWN 日志 | ___ ms |
| TEARDOWN → dialog 终结 | ___ ms |
| TEARDOWN → 媒体停 | ___ ms |
| CDR 是否单条 / 金额 | ___ |

## 演练 B：显式 / 运维强拆

若管理面提供按 call-id 拆线或内部发布 teardown（以当前 API 为准）：

1. 建立长通话  
2. 触发强拆  
3. 同上核对 BYE、CDR、账本  
4. **重复强拆同一 call-id**：第二次应 no-op / 幂等，不得二次扣费

## 演练 C：总线与节点故障

| 步骤 | 期望 |
|---|---|
| 通话中停掉非持有 dialog 的 Kamailio 副本 | 拆线仍由持有节点执行 |
| 全体信令短暂全下后恢复 | TEARDOWN durable **补发**，不应永久丢强拆指令 |
| NATS 分区期间新通话 | 依档位：RPC 档有界失败；HTTP 档行为见架构文档 |
| 拆线瞬间并发 End | `callsettled` SETNX → 单次结算 |

## 演练 D：与 AI / 转接交叉

- **Pipecat 通话**：余额耗尽应拆掉边缘 dialog，worker 侧会话结束；CDR 完整  
- **转人工过程中**触发 teardown：允许 AI 段或人工段被拆，但 **禁止两段双扣**——见 [转人工](/guide/transfer-human)

## 通过标准

- [ ] 余额耗尽后通话在约定 SLA 内结束（建议先记实测，再定 &lt;1s / &lt;interim 周期上界）
- [ ] 仅一条有效结算；ledger ↔ CDR 零漂移
- [ ] Webhook / 日志可追溯 reason
- [ ] 多副本与单副本各跑一轮
- [ ] 故障注入后无「僵尸计费」（长期占用并发槽）——必要时查 admission / zombie 告警

## 常见失败

| 现象 | 可能原因 |
|---|---|
| 余额为 0 仍继续通话 | interim 未跑；粘性丢到无 meta 的副本；Redis 未配却多副本 |
| 有 TEARDOWN 日志但未挂断 | 非持有节点；dialog 标签不匹配；`dlg.terminate_dlg` RPC 失败（看 Kamailio WARN） |
| 双扣 | End 与 remote-settle 竞态未走 SETNX；重复人工结算 |
| 低余额事件刷屏 | 未理解 hourly 节流；或充值未解除武装 |

## 深入阅读

- [架构 · 计费与拆线](https://github.com/gvos-io/gvos-core/blob/main/docs/02-architecture.md)
- [部署规划 · 强制拆线](https://github.com/gvos-io/gvos-core/blob/main/docs/deployment-plan.md)
- [运营与运维](/guide/operations)
- [容量与媒体端口池](/guide/capacity-media-ports)
