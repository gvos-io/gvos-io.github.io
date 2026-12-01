# 运营与运维

日常运营在控制台完成，深度运维以 gvos-core 运维手册为准。本页是两者的导览。

## 日常运营：控制台

- **运营台 `/ops`**：账户充值、费率维护、网关/LCR、CDR 检索、录音、风控规则、黑名单、IP 准入、报表、Webhook、AXB、API Key、操作员、审计——20+ 模块覆盖运营全流程（详见[控制台介绍](/product/console.md)）
- **租户台 `/portal`**：子账户、话单、Webhook 自助，租户数据严格隔离
- **实时看板**：NATS 只读订阅 → SSE 推送；Alertmanager 告警入库到告警中心

运营台权限按操作员角色分配，`meta.permission` 与 BFF 权限码一一对应；未授权深链被结构性拦到 `/403`。

## 深度运维：运维手册八章

gvos-core [运维手册](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)目录：

1. **日常运维** —— 健康检查、关键日志
2. **备份与恢复** —— 含 compose-ha 双机
3. **升级** —— 滚动升级、SQL 迁移、冒烟测试
4. **常见故障排查**
5. **安全加固清单** —— 生产必读
6. **多副本 gv-core** —— Call-ID 粘性 + 远程结算操作细节
7. **容量规划参考**
8. **支持与升级通道**

附录：IP 白名单（源准入）、时钟纪律（ADR-0004，NTP ±50ms）。

## 可观测

开箱即用的观测栈（`deploy/observability/`）：

- **Prometheus**：`/metrics` 暴露呼叫 / RPC 直方图 / 账务写入 / 总线健康
- **Grafana**：预置面板
- **告警规则**：计费停滞 / zombie 通话 / 总线故障

## 回归测试

```bash
cd gvos-console && python test/loop_tests.py   # 17 域 × 10 轮回归（需本地栈在运行）
```

## 支持通道

Issue / PR 均欢迎——计费语义变更请先写失败测试（见 [CONTRIBUTING](https://github.com/gvos-io/gvos-core/blob/main/CONTRIBUTING.md)）。

## 深入阅读

- [运维手册全文](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
- [部署形态](/guide/deployment.md) —— 生产加固清单
- [生产环境网络规划](/guide/network-planning.md) —— 分区与开墙原则
- [多 Trunk 与 ipallow](/guide/ipallow-multi-trunk.md) · [Teardown 强拆演练](/guide/teardown-drill.md)
- [容量与媒体端口池](/guide/capacity-media-ports.md)
