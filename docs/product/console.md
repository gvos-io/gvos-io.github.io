# 控制台 gvos-console

gvos-console 是 gvos 的管理与运营平台（Web 控制台）：一个 Vue 3 + Arco Design 前端，加一个 Go `net/http` 单进程 BFF，自带独立 PostgreSQL。

![gvos-console 架构边界](/images/console-boundary.svg)

## 两个界面

### 运营台 `/ops` —— 给部署方的运营人员

20+ 功能模块覆盖日常运营全流程：

| 模块 | 说明 |
|---|---|
| 工作台 | 全局概览 |
| 客户与账户 | 账户管理、充值、账户详情 |
| 费率表 / 费率编辑 | 费率维护 |
| 网关 / LCR | 网关管理与成本路由 |
| CDR 查询 | 话单检索 |
| 录音 | 录音管理 |
| 风控规则 / 黑名单 / IP 准入 | 风险控制三件套 |
| 注册镜像 | 注册状态查看 |
| 报表 | 运营报表 |
| Webhooks | Webhook 管理 |
| AXB 隐私号 | 隐私号业务 |
| 任务中心 / 告警中心 | 异步任务与告警 |
| 实时看板 | NATS 只读订阅 → SSE 实时推送 |
| API Key / 操作员与角色 / 操作审计 | 权限与合规 |

### 租户台 `/portal` —— 给下级代理与企业客户

概览、子账户、话单、Webhook 自助，**租户数据严格隔离**——路由层结构性约束租户只能进入 `/portal`，API key 按 tenant_id 强制过滤（逃逸测试覆盖）。

## 架构边界

gvos-console 刻意保持"薄"：

- **只消费** gvos-core 的 HTTP API 与 NATS 只读订阅
- **不复制**计费语义——所有金额计算以 core 为准
- **不直连** core 的数据库——自有独立 PostgreSQL 存操作员/权限/审计

这保证了 core 升级计费逻辑时 console 无需同步变更，也让 console 可以独立演进（白标、多语言已内置：中文/English 右上角切换，品牌名可经 `window.__GVOS_BRAND__` 覆盖）。

## 快速拉起

```bash
# BFF（需 PG 与 gvos-core 可达）
cd api && cp ../deploy/.env.example .env   # 填 GVOS_CORE_* 与 CONSOLE_DB_DSN
export $(cat .env | xargs) && go run ./cmd/console-api

# 前端
cd web && npm install && npm run dev       # http://localhost:5173
```

首装 `admin` 密码由 `CONSOLE_BOOTSTRAP_PASSWORD` 指定，未设置则随机生成并仅打印一次到日志。

## 深入阅读

- [gvos-console 仓库](https://github.com/gvos-io/gvos-console) —— PRD、功能规格、数据模型、时序图
- [产品体系](/product/intro.md)
