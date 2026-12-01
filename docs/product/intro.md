# 产品体系

gvos 是一组围绕同一套话务运营内核构建的产品家族：**gvos-core** 是计费与控制的大脑，**gvos-console** 是运营与租户的界面，SDK 与配套工具补齐接入与迁移。所有组件围绕 NATS 事件总线协作，API-first。

![gvos 产品家族](/images/product-family.svg)

## 产品家族

| 组件 | 语言/形态 | 职责 |
|---|---|---|
| **gvos-core** | Go 单二进制 | 控制面内核：账户/计费/风控/套餐/CDR 管道，管理 API 与租户 API，事件总线生产者 |
| **gvos-console** | Vue 3 + Go BFF | Web 管理台：运营台 `/ops` 与租户台 `/portal`，实时 SSE 看板 |
| **gvos-asr** | Go | DashScope ASR 桥接：通话媒体流出站 WebSocket + 实时转写 |
| **gvos-migrate** | Go | 迁移工具：四步流水线（extract/validate/plan/load）从旧系统 CSV 导入账户/费率 |
| **gvos-loadgen** | Go | 压测负载生成器：模拟呼叫建立/结束驱动容量验证 |
| **SDK** | Go / Python | 租户面 API 客户端，Bearer API Key 鉴权 |

开源信令/媒体组件（Kamailio 6.0 + RTPengine）由 deploy/ 编排，不在产品家族内但属交付栈的一部分。

## 核心能力矩阵

| 域 | 能力 |
|---|---|
| **计费引擎** | 前缀最长匹配（10 万条费率 133ns/次）、时段窗口（节假日/夜间）、步长 60+6 / 6+6 / 1+1 / N+M、首步价/增量价 |
| **账户体系** | 租户→多级代理→账户树；**Mode A 叶子扣款**（只预锁/结算主叫叶子，上级仅并发/CPS）；后付账户 |
| **实时风控** | 频次/日成本/地区准入规则（block/alert）、黑白名单（前缀索引 220ns/次）、余额耗尽强制拆线 |
| **信令边缘** | Kamailio 6.0 + nats 模块：鉴权 htable 缓存、IP 准入、异步 bill-lock RPC、重传吸收、网关门限故障切换 |
| **媒体面** | RTPengine 用户态转发（端口池 30k）、录音管道（pcap→MP3→OSS）；公开大规模并发数字多为**无真实媒体/无录音负载**口径，见 [实测基准](/product/benchmarks) |
| **事件总线** | NATS JetStream 3 节点 R3：CDR 流、审计流、拆线指令队列、Webhook 分发、多副本配置广播 |
| **租户自助面** | `/v1/tenant/*`：me / accounts / cdrs / stats / packages / webhooks——API key 按 tenant_id 强制过滤（逃逸测试覆盖） |
| **Webhook 契约** | v1 版本化信封、Stripe 风格 HMAC 签名、at-least-once + 幂等键、SSRF 门（https + 公网强制） |
| **可观测** | Prometheus `/metrics` + Grafana 预置面板 + 告警规则（计费停滞 / zombie / 总线故障） |
| **套餐引擎** | 日/月免费额度、折扣、最低消费，按周期计数 |
| **AI 语音** | 通话媒体流 WebSocket 出站 + DashScope ASR 桥接（实时转写） |
| **迁移工具** | `gvos-migrate` 四步流水线，从旧系统 CSV 导入账户/费率 |

## 为什么是 gvos

传统话务运营系统把信令、媒体、计费塞在一个"一体化大盒子"里：扩展靠换大机器、计费语义是黑盒、出了问题无从对账。gvos 反其道而行：

- **控制面自研（Go）**：计费、路由决策、租户/代理链、风控全部代码透明，测试先行
- **事件驱动**：计费应答永不等待数据库——写失败进重投队列而非丢失
- **多副本即时同步**：配置变更经总线广播，副本零重启生效，重启后从 `settings` 表恢复
- **对账优先**：CDR 与账本逐分对账是持续验证的不变量

## 深入阅读

- [gvos-core 仓库](https://github.com/gvos-io/gvos-core) —— README 与完整文档目录
- [gvos-console 仓库](https://github.com/gvos-io/gvos-console) —— PRD、功能规格与技术方案
- [实测基准](/product/benchmarks.md)
