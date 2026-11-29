# API 接口参考

gvos 的对外 HTTP 契约按**五平面模型**组织——不同消费者、不同鉴权、不同信任级别。API-first 是 gvos 对传统软交换（桌面客户端、无公开 API）的代际差异点。

本文是**全量参考**：v1 共 **99 条路由**（信令 3 / 内部 4 / 客户发起 4 / 管理 68 / 租户 9 / 录音 3 / 公开 3 / 内部钩子等 5），全部示例为实测真实响应。机器可读契约在运行实例的 `GET /openapi.json`（注册表驱动生成，含路由一致性回归测试守护）。

::: tip 快速导航
[认证与密钥](#认证) · [错误与重试](#错误包络) · [分页遍历](#分页) · [对接指南（五分钟跑通）→ sdk.md](/guide/sdk)
:::

## 五平面模型

| 平面 | 路径前缀 | 消费者 | 鉴权 |
|---|---|---|---|
| 信令事件面 | `/v1/call/*` | Kamailio → core | `X-GVOS-Internal` token（fail-closed） |
| 内部控制面 | `/v1/internal/*` | SIP 边缘轮询快照 | 同上 |
| 客户发起面 | `/v1/calls` | 客户系统 / AI 平台 | API Key |
| 运营管理面 | `/v1/admin/*` | 部署方运营 | API Key（admin/operator） |
| 租户自助面 | `/v1/tenant/*` | 下级代理/企业客户 | API Key（限本租户） |
| 录音查询面 | `/v1/recording/*` | 运营 | API Key（admin） |
| 出站事件面 | Webhook + WS | 客户系统 | HMAC 签名 |
| 公开探活 | `/healthz` `/v1/stats` `/openapi.json` | 监控 | 无 |

信令/内部面是"给自己的机器用的"；自助面 + 出站面才是粘性来源——客户把余额/话单/告警接进自己的系统后，迁移成本陡增。

## 横切规范

所有端点继承以下约定（全文见 [api-conventions](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)）：

- **鉴权**：`Authorization: Bearer gvos_<scope>_<random>`；库表存 hash，响应只回前缀；key 绑定 `(tenant_id, role)`，吊销即生效
- **幂等**：动钱接口要求 `Idempotency-Key` 头，重复请求返回首次响应（TTL 24h，回放带 `X-Idempotent-Replay: true`），键按 `方法+路径` 命名空间隔离
- **错误包络**：`{"error":{"code":"INSUFFICIENT_CREDIT","message":"..."}}`——code 全大写蛇形、只增不改，调用方可编程化处理
- **分页**：cursor 式 `?cursor=&limit=`（默认 50，上限 500），响应带 `next_cursor`（空 = 末页）；行体同时出现在领域键（`accounts`/`cdrs` 等）与 `items` 键下
- **限流**：admin/tenant 面按 key 令牌桶（默认 100 突发 / 20 rps；429 带 `Retry-After`）
- **版本策略**：`/v1` 冻结语义；字段只增不改；破坏性变更进 `/v2`

## 认证

密钥**只显一次**（创建响应里），库表存 SHA-256，角色绑定 `(tenant, role)`。

```bash
# ① 运营铸造 key（首把来自启动日志里的 BOOTSTRAP 行或 GVOS_ADMIN_TOKEN）
curl -X POST http://127.0.0.1:8080/v1/admin/keys \
  -H "Authorization: Bearer $ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"role":"tenant","tenant_id":"00000000-0000-0000-0000-0000000000a2"}'
```

实测响应（**key 只在这一次出现**）：

```json
{
  "key": "gvos_admin_9c4571dde692a9234dad969d23eada19",
  "note": "store this key now; it is not retrievable later",
  "prefix": "gvos_admin_9c45",
  "role": "operator",
  "tenant_id": "00000000-0000-0000-0000-000000000001"
}
```

角色矩阵：`admin`（全量）> `operator`（运营面）> `tenant`（本租户读写，含划拨充值/建下级）> `agent`（本租户只读）。信令面不接受 Bearer——只认 `X-GVOS-Internal`。

## 错误包络

全部非 2xx 返回稳定 code（可编程分支）：

```json
{ "error": { "code": "NOT_FOUND", "message": "no account none" } }
```

| code | HTTP | 场景 |
|---|---|---|
| `UNAUTHORIZED` | 401 | 未知/吊销 key |
| `FORBIDDEN` | 403 | 角色不足 / 余额不足 / 黑名单 / 风控 / 账户禁用（`DISABLED`） |
| `NOT_FOUND` | 404 | 资源不存在（租户面对越权统一 404 隐藏） |
| `DUPLICATE` | 409 | 用户名/租户名重复 |
| `HAS_CHILDREN` / `IN_USE` / `PROTECTED` | 409 | 删除守卫（账户有子 / 组被引用 / demo 组兜底） |
| `INVALID_STATE` | 409 | 终态呼叫再取消 |
| `DUP_ORIGINATION` | 409 | 5 秒同对防风暴（请用幂等键而非裸重试） |
| `CONFIRM_REQUIRED` | 409 | ipallow 清空二次确认 |
| `BAD_REQUEST` / `BAD_AMOUNT` / `BAD_CURSOR` | 400 | 参数校验 |
| `RATE_LIMITED` | 429 | 令牌桶限流（带 `Retry-After`） |
| `UNAVAILABLE` | 503 | 内存模式无此数据面 / 计费权威不可用（fail-closed） |
| `NO_LIVE_KEYS` | 503 | 全部 key 吊销后常量后门已封死——需重新 bootstrap |

## 分页

CDR/审计/账本/发起呼叫用 PG keyset 游标（base64 不透明，空 = 末页）；registrations/DIDs/账户列表用 offset 数字游标。全部统一参数名 `cursor`+`limit`。

```bash
curl -H "Authorization: Bearer $KEY" \
  "http://127.0.0.1:8080/v1/admin/cdrs?limit=1&cursor=$CURSOR"
```

---

## 信令事件面 `/v1/call/*`（内部 token）

Kamailio 通话事件的计费面。**不属于对外契约**，仅供自用/排障。

| 方法/路径 | 说明 |
|---|---|
| `POST /v1/call/start` | INVITE 计费预锁（403 拒因 / 429 限额 / 503 权威不可用） |
| `POST /v1/call/answer` | 标记应答 |
| `POST /v1/call/end` | 结算 + CDR + 账本（billing 权威路径） |

## 内部控制面 `/v1/internal/*`（内部 token）

SIP 边缘冷启动快照轮询：`gateway-snapshot` / `did-snapshot` / `ipallow-snapshot` / `reg-lookup`。不属于对外契约。

---

## 客户发起面 `/v1/calls`（API Key）

点击拨（click-to-call）与 AI 外呼。202 异步 + `call.state` webhook 推生命周期；**幂等键必带**。

### POST /v1/calls

```bash
curl -X POST http://127.0.0.1:8080/v1/calls \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: uniq-20261129-001" \
  -d '{"caller":"13800001234","callee":"13900005678","account_id":"1000","max_duration_s":600}'
```

实测响应（202 Accepted）：

```json
{ "call_id": "172554bf-684e-430f-b5e4-7951ef4c0cc7", "state": "pending" }
```

状态机 `pending → dialing → answered → ended`（终态另含 `cancelled`/`failed`）。准入：双号黑名单 + 费率存在 + 风控 + 60 秒预锁余额 + 5 秒同对防风暴。`to_agent` 与 `callee` 二选一（AI 外呼走 `to_agent`）。

| 方法/路径 | 说明 |
|---|---|
| `GET /v1/calls` | 列表（`?state=&account_id=&limit=&cursor=`；tenant key 自动限域） |
| `GET /v1/calls/{id}` | 单条状态（实测见下） |
| `DELETE /v1/calls/{id}` | 取消（pending/dialing）/ 拆线（answered）；终态 409 |

`GET /v1/calls/{id}` 实测响应：

```json
{
  "call": {
    "id": "172554bf-684e-430f-b5e4-7951ef4c0cc7",
    "tenant_id": "00000000-0000-0000-0000-000000000001",
    "account_id": "00000000-0000-0000-0000-0000000000a3",
    "caller": "13800001234", "callee": "13900005678",
    "state": "pending", "max_duration_s": 600,
    "created_at": "2026-11-29T03:59:17.317723Z"
  },
  "item": { "…同上…" }
}
```

---

## 运营管理面 `/v1/admin/*`（admin/operator key）

### 账户（9 条）

| 方法/路径 | 说明 |
|---|---|
| `GET /v1/admin/accounts` | 分页列表（`?q=&parent_id=&roots=1&limit=&cursor=`，用户名稳定序） |
| `POST /v1/admin/accounts` | 创建（幂等；**SIP 密码只显一次**；body：`username/credit/rate_group/parent_id/postpaid`） |
| `GET /v1/admin/accounts/{id}` | 单条（id 或 username） |
| `PATCH /v1/admin/accounts/{id}` | 管理旋钮：`name/rate_group/postpaid/max_debt/max_concurrent/max_cps/low_balance/enabled`——**credit 不可 PATCH**（只走 topup/结算，账本唯一性） |
| `DELETE /v1/admin/accounts/{id}` | 软删（有子账户 409 `HAS_CHILDREN`；重启用单 PATCH 即恢复） |
| `POST /v1/admin/accounts/{id}/topup` | 充值（幂等；`{"delta":1,"reason":"..."}` 正负皆可） |
| `GET /v1/admin/accounts/{id}/ledger` | 账本流水（call-settle/topup/transfer-in/out/refund） |
| `GET /v1/admin/accounts/{id}/tree` | 计费链（叶子→各级代理→租户根） |
| `GET /v1/admin/accounts/{id}/live` | 实时并发 vs 该账户限额 |

`POST /v1/admin/accounts` 实测（201）：

```json
{
  "id": "8503d1f7-8a07-4602-bb98-e8730c5b88b4",
  "username": "enb-1", "credit": 5,
  "sip_password": "UCKS8F8kF5qP", "sip_realm": "gvos.local",
  "note": "sip password is shown once; store it now"
}
```

`POST .../topup` 实测（200）：

```json
{ "account_id": "00000000-0000-0000-0000-0000000000a3", "balance": "1291939.8800" }
```

`GET .../ledger` 实测（节选）：

```json
{
  "count": 2,
  "items": [{
    "id": 155297,
    "account_id": "00000000-0000-0000-0000-0000000000a3",
    "delta": "-0.0550000", "balance": "1291727.4600000",
    "reason": "call-settle",
    "call_id": "120-L2C20000-200-1795890979@172.19.0.81",
    "created_at": "2026-11-28T18:38:21.627993Z"
  }]
}
```

### 租户与费率（8 条）

| 方法/路径 | 说明 |
|---|---|
| `GET/POST /v1/admin/tenants` | 租户列表/创建（重名 409 `DUPLICATE`；`?deleted=1` 含软删） |
| `PATCH /v1/admin/tenants/{id}` | 改名/换币种 |
| `DELETE /v1/admin/tenants/{id}` | 软删（有活跃账户 409 `IN_USE`） |
| `GET /v1/admin/rates` · `PUT` | 费率表（行带 `group`；`?group=` 过滤；PUT 可带 `group` 定组） |
| `DELETE /v1/admin/rates/{prefix}` | 退役（不带 `?group=` 则跨全部组；PG 保历史 ended_at） |
| `GET/POST /v1/admin/rate-groups` | 费率组 CRUD（demo 组 409 `PROTECTED`；空且无引用才可删） |
| `DELETE /v1/admin/rate-groups/{name}` | 同上 |
| `POST /v1/admin/rates/quote` | 试算（`dest/seconds/account_id?`）——列表价，套餐额度只在结算生效 |

`POST /v1/admin/rates/quote` 实测：

```json
{
  "dest": "8613800138000", "group": "demo",
  "prefix": "8613", "price_per_min": "0.0500",
  "init_dur": 60, "step_dur": 6, "min_dur": 0,
  "seconds": 60, "est_cost": "0.0500"
}
```

### 话单、审计与报表（3 条）

| 方法/路径 | 说明 |
|---|---|
| `GET /v1/admin/cdrs` | **CDR 历史权威**（keyset 分页；过滤器 `account_id/dest/call_id/from/to`——from/to 收 RFC3339 或 YYYY-MM-DD） |
| `GET /v1/admin/audit` | 审计回溯（`entity/entity_id/tenant_id` + keyset；内存模式诚实 503） |
| `GET /v1/admin/reports` · `GET /reports/views` · `POST /reports/rollup` | 报表（`?from=&to=` 范围 / `?day=` 单日；rollup 触发日汇总） |

CDR 行（租户投影同形）实测：

```json
{
  "call_id": "120-L2C20000-200-1795890979@172.19.0.81",
  "account_id": "00000000-0000-0000-0000-0000000000a3",
  "dest": "8613800138000",
  "start_time": "2026-11-28T18:37:21Z",
  "duration": 61, "billed_secs": 66,
  "cost": "0.0550", "currency": "CNY",
  "release": "normal", "sip_code": 200
}
```

### 路由与熔断（8 条）

| 方法/路径 | 说明 |
|---|---|
| `GET/PUT /v1/admin/gateways` | 网关目录（PUT 全量替换，落库跨重启不复活；LCR 排序） |
| `DELETE /v1/admin/gateways/{id}` | 删除 |
| `GET /v1/admin/gateways/{id}/breaker` | 熔断观测（state/consecutive/window/trips_until） |
| `POST /v1/admin/gateways/{id}/unlock` | 手动复位（审计 + 路由重广播） |
| `GET/PUT /v1/admin/gateways-breaker/config` | 熔断参数（settings 持久 + live 生效） |
| `POST /v1/admin/routes/preview` | LCR 预演（dry-run：每跳成本 + 熔断状态，不发任何呼叫） |

### 风控与策略（13 条）

| 方法/路径 | 说明 |
|---|---|
| `GET/PUT /v1/admin/risk-rules` | 风控规则全集（响应含 `counters.tracked_accounts`） |
| `GET/POST /v1/admin/blocklist-entries` | 黑白名单（POST 加条目） |
| `DELETE /v1/admin/blocklist-entries/{id}` | 删除（三段式 `[black|white:]<src|dest>:<pattern>`） |
| `GET/PUT/DELETE /v1/admin/blocklist-sources` | 动态源管理（spec 持久化，boot 覆盖 env，热重启 feed） |
| `GET/POST /v1/admin/ipallow/rules` · `DELETE /{id}` | IP 白名单（清空需 `confirm_empty:true`） |
| `GET/POST/DELETE /v1/admin/dids/{number}` | DID 登记（enabled 缺省 true；被叫计费） |
| `GET /v1/admin/registrations` | SIP 注册镜像（最新活动优先 + 分页） |

### 套餐、密钥、Webhook、AXB、录音（22 条）

| 方法/路径 | 说明 |
|---|---|
| `GET/PUT /v1/admin/packages` | 套餐定义 + `assign_account`/`unassign_account` |
| `GET /v1/admin/packages/usage` | 用量（`?account=` 收 username） |
| `POST/GET/DELETE /v1/admin/keys` | API key 管理（POST 幂等；吊销全量后 fail-closed） |
| `POST/GET/PATCH/DELETE /v1/admin/webhooks` | 订阅管理（POST 幂等；**secret 不可变**——轮换走删+建） |
| `GET /v1/admin/webhooks/{id}/deliveries` | 投递日志（keyset 分页） |
| `POST /v1/admin/webhooks/deliveries/{id}/replay` | 重放单次投递 |
| `GET/PUT /v1/admin/webhooks/retry-policy` | 重试时刻表（分钟步长，live 生效） |
| `POST/GET /v1/admin/axb/bindings` · `DELETE /{x}` · `GET axb/stats` | 隐私号绑定（PG 持久 + 跨重启 + 副本广播） |
| `GET/POST /v1/admin/recording` | 录音全局开关 |
| `GET /v1/recording/{call_id}` | 轨道列表 |
| `GET /v1/recording/{call_id}/{track}` | 播放（LocalFS 流式 / S3 预签名 302） |
| `DELETE /v1/recording/{call_id}/{track}` | 删除（行 + 存储对象） |
| `GET /v1/admin/media/stats` | 媒体流统计（全局或 `?call_id=` RTT/预算） |
| `GET /v1/admin/settings` | 运行时设置只读巡检（**无通用写面**——写走各专属 API） |
| `POST /v1/admin/calls/{call_id}/teardown` | 强制拆线（202） |

`POST /v1/admin/webhooks` 实测（**secret 只显一次**）：

```json
{
  "id": "wh-cc097b91",
  "url": "https://8.8.8.8/hook",
  "events": ["gvos.cdr.completed"],
  "secret": "whsec_cc097b91eef9d2cb7772136d71f8b6339c4262a99c88f8e7",
  "note": "store this secret now; it is not retrievable later"
}
```

`POST /v1/admin/axb/bindings` 实测：

```json
{
  "id": "axb-1", "x_number": "9000000977",
  "a_number": "13800001111", "b_number": "13900002222",
  "expire_at": "2026-11-29T06:01:12.785279156Z", "active": true
}
```

---

## 租户自助面 `/v1/tenant/*`（tenant/agent key）

只读自助 + 划拨建户（tenant 角色可写；agent 只读 403）。**越权资源一律 404 隐藏**（不泄露存在性）。

| 方法/路径 | 说明 |
|---|---|
| `GET /v1/tenant/me` | 本租户根账户 + 限额 + 子账户数 |
| `GET /v1/tenant/accounts` | 子账户投影（无 secret/内部字段） |
| `POST /v1/tenant/accounts` | 建子账户（**初始额度从租户余额划拨**，非凭空；SIP 密码只显一次） |
| `POST /v1/tenant/accounts/{id}/topup` | 划拨充值（正 delta；双方账本记 transfer-out/in——租户不能凭空造钱） |
| `GET /v1/tenant/cdrs` | 本租户话单（服务端过滤同 admin；越权 account_id 403） |
| `GET /v1/tenant/stats` | 实时并发 + 今日消费（PG 走 usage_daily 权威） |
| `GET /v1/tenant/packages/usage` | 套餐用量（限域） |
| `GET/POST/DELETE /v1/tenant/webhooks` | 订阅自助（URL 强制 https+公网） |
| `GET /v1/tenant/cdr-stream` | WebSocket 实时话单流（见下节） |

`GET /v1/tenant/me` 实测：

```json
{
  "tenant_id": "00000000-0000-0000-0000-0000000000a2",
  "role": "tenant", "key_prefix": "gvos_tenant_xxxx",
  "account": {
    "id": "00000000-0000-0000-0000-0000000000a2",
    "username": "agent1", "credit": "1000.0000",
    "postpaid": false, "enabled": true
  },
  "child_accounts": 23526
}
```

### CDR 实时流（WebSocket）

`GET /v1/tenant/cdr-stream`（Bearer key 升级握手）。数据帧 = `cdr.completed` 投影（与 webhook data 同形）；控制帧为 `{"ctrl":...}` 对象：

- `{"ctrl":"resume","replayed":N,"partial":bool}` — `?since=RFC3339` 补发窗口确认（partial=true 表示窗口超限需重新对账）
- `{"ctrl":"dropped","n":N}` — 慢消费丢帧计数

协议：双向 ping/pong（客户端 ping 会得到 pong）、30 秒服务端心跳（LB 友好）、断线用 `?since=` 补偿（PG 翻历史页 / 内存走环）。

---

## 公开面

| 方法/路径 | 说明 |
|---|---|
| `GET /healthz` | 探活（无鉴权，恒 `ok`） |
| `GET /v1/stats` | 公开两数字；完整拓扑（counts/workers/NATS/Redis 状态）需 internal token 或 admin/operator key |
| `GET /openapi.json` | 机器可读契约（51+ 路径，路由一致性测试守护） |

`GET /v1/stats` 公开形态实测：

```json
{ "live_calls": 0, "cdrs": 0, "note": "full snapshot requires the internal token or an admin/operator key" }
```

---

## 出站事件：Webhook 契约（v1 信封）

事件为**封闭枚举**（6 个，运行时从 `webhook.ContractSubjects()` 单源派生——代码/spec/文档不会漂移）：

| 事件 | 触发 | data 关键字段 |
|---|---|---|
| `cdr.completed` | 通话结算 | call_id / dest / cost / duration / billed_secs / release / sip_code |
| `call.teardown` | 强制拆线 | call_id / reason（balance-exhausted \| zombie-timeout \| admin） |
| `account.low_balance` | 余额首跌破阈值（每小时最多一次，充值重臂） | account_id / balance / threshold / currency |
| `risk.blocked` | 风控拦截呼叫 | account_id / username / dest / rule_id / reason |
| `package.exhausted` | 套餐额度跨尽 | account_id / package_id / free_minutes |
| `call.state` | 发起呼叫生命周期跃迁 | call_id / state / reason / caller / callee |

信封：

```json
{
  "v": 1, "event": "cdr.completed",
  "occurred_at": "2026-11-29T03:59:17Z",
  "tenant": "00000000-…", "seq": 4213,
  "data": { "call_id": "…", "cost": "0.0550", "…": "…" }
}
```

`seq` 按订阅单调（重投递同 seq）；**缺口 = 丢事件**，客户该走 CDR API 对账。签名 Stripe 风格：

```
X-GVOS-Signature: t=<unix>,v1=<hex(hmac-sha256(secret, "<t>.<body>"))>
```

重试时刻表默认 `[1,5,30,120,360]` 分钟后死信（投递日志可查/可重放）；`PUT /v1/admin/webhooks/retry-policy` 可调。**订阅 URL 强制 https+公网**（SSRF 门）。

Webhook 对接完整代码（验签/幂等/重放安全/缺口对账）见 [对接指南](/guide/sdk#webhook-对接)。

---

## 变更与版本

`/v1` 语义冻结：字段只增不删不改型；破坏性变更走 `/v2` 并行至少 6 个月。事件枚举新增视为 v1 加法（CHANGELOG 公告）。实现变更史与设计裁决：

- [gvos-core CHANGELOG](https://github.com/gvos-io/gvos-core/blob/main/CHANGELOG.md)
- [API 审计 2026-11-29](https://github.com/gvos-io/gvos-core/blob/main/docs/api-audit-2026-11-29.md)（v1 成熟度 7/10，P2 项治理中）
- [API 横切规范全文](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)
