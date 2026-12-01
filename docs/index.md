---
layout: home

hero:
  name: gvos
  text: 控制面与数据面清晰分离
  tagline: 基于 NATS 总线的控制面轻量化计费，媒体面高效转发，风险隔离在边缘。Go 控制面 + 开源信令/媒体面，一条命令拉起可用的完整栈。
  actions:
    - theme: brand
      text: 快速开始
      link: /guide/quick-start
    - theme: alt
      text: 架构总览
      link: /architecture/overview

features:
  - icon:
      src: /icons/billing.svg
      alt: 计费引擎
    title: 计费引擎
    details: 前缀最长匹配 10 万条费率 133ns/次；时段窗口、60+6 / 6+6 / 1+1 步长；金额定点化 7 位小数第 8 位进一。
  - icon:
      src: /icons/event-bus.svg
      alt: 事件驱动
    title: 事件驱动
    details: CDR、审计、强制拆线、Webhook 全是 NATS durable 消费者——计费应答不等待数据库，写失败进重投队列。
  - icon:
      src: /icons/replication.svg
      alt: 多副本同步
    title: 多副本即时同步
    details: 费率/黑名单/余额/风控变更经总线广播，副本零重启生效；Call-ID 粘性为主路径，Redis callmeta 兜底。
  - icon:
      src: /icons/risk-control.svg
      alt: 实时风控
    title: 实时风控
    details: 频次/日成本/地区准入，黑白名单前缀索引 220ns/次；余额耗尽强制拆线——规则下压到信令边缘。
  - icon:
      src: /icons/console.svg
      alt: 双控制台
    title: 双控制台
    details: gvos-console 运营台（20+ 模块）与租户自助台（严格隔离），实时 SSE 看板直连 NATS。
  - icon:
      src: /icons/reconciliation.svg
      alt: 对账优先
    title: 对账优先
    details: CDR 与账本逐分对账是持续验证的不变量——1 万通级多轮验证零漂移，实测数据公开。
---

## 一条命令看到一通真实计费电话

```bash
git clone https://github.com/gvos-io/gvos-core.git && cd gvos-core
bash scripts/demo-up.sh        # 拉起 12 服务完整栈 + 打一通计费电话
```

脚本依次完成——健康检查通过前不会继续：

<ol class="gvos-steps">
<li><code>docker compose up</code> 拉起完整栈（见下表）并等待 <code>/healthz</code> 就绪</li>
<li>应用数据库迁移</li>
<li>给账户 <code>1000</code> 播种演示余额</li>
<li>SIPp 打一通经过完整计费链路的认证电话（smoke call 1/1）</li>
<li>打印 <code>/v1/stats</code> 与管理台地址摘要</li>
</ol>

<details>
<summary><b>演示栈的 12 个服务</b>（点击展开）</summary>

| 服务 | 角色 |
|---|---|
| gv-core | 自研 Go 控制面（计费/账户/风控/API），API `:28080` |
| postgres | 配置/账务/CDR 权威（PG 16） |
| redis | 运行时权威（余额/准入/callmeta） |
| nats-1/2/3 | JetStream 事件总线 3 节点全互联 R3 |
| kamailio | 信令边缘（SIP `:5060` / WSS `:4444`） |
| rtpengine | 媒体转发（端口池 30k） |
| rustfs | 演示用对象存储（录音归档，S3 兼容） |
| recording | 录音管道（pcap→MP3→OSS） |
| demo-gw | SIPp UAS 演示网关（应答 INVITE） |

</details>

接下来：

- [产品体系](/product/intro.md) —— gvos-core / gvos-console / SDK 组成的产品家族
- [核心架构](/architecture/overview.md) —— 控制面/数据面分离、状态权威矩阵、事件总线
- [使用指南](/guide/quick-start.md) —— 从一键演示到生产部署形态选型
- [生产环境网络规划](/guide/network-planning.md) · [Voice Agent 选型](/guide/voice-agents.md) —— 内外网分区与 Pipecat / LiveKit / FreeSWITCH
- [开墙端口清单](/guide/firewall-ports.md) · [多 Trunk / ipallow](/guide/ipallow-multi-trunk.md) · [DID 呼入口径](/guide/did-inbound.md)
- [容量与媒体端口池](/guide/capacity-media-ports.md) · [转人工](/guide/transfer-human.md) · [录音合规](/guide/recording-compliance.md) · [Teardown 演练](/guide/teardown-drill.md)
