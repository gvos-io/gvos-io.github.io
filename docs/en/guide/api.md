# API Reference

gvos 的对外 HTTP 契约按**五平面模型**组织。This is the **full endpoint-level reference**: all 99 routes, each with a **parameter table, response table, error branches, and request/response examples** (every example from live testing). Machine-readable contract: `GET /openapi.json` on any running instance.

::: tip Navigation
[认证](#authentication) · [错误码](#error-codes) · [分页](#pagination) · [idempotent](#idempotency) · Jump to a plane: [客户发起](#origination) · [账户](#accounts) · [租户](#tenants) · [费率](#rates) · [话单/审计/报表](#cdrs) · [网关/熔断/路由](#gateways) · [风控/黑白名单](#risk) · [DID/注册](#did) · [套餐](#packages) · [API Key](#keys) · [Webhook](#webhook-admin) · [AXB](#axb) · [录音/媒体](#recording) · [租户自助](#tenant-plane) · [Webhook 事件](#events) · [Integration guide → sdk.md](/guide/sdk)
:::

## Conventions {#conventions}

### Authentication {#authentication}

| 面 | 头 | 值 |
|---|---|---|
| admin / tenant / calls / recording | `Authorization` | `Bearer gvos_<scope>_<hex>` |
| 信令（call/\*）与内部（internal/\*） | `X-GVOS-Internal` | 部署密钥（fail-closed） |

key 只显一次（创建响应）；角色：`admin` > `operator` > `tenant` > `agent`。**钱和密码类接口**用 `Idempotency-Key` 头（see[idempotent](#idempotency)）。

### Error codes {#error-codes}

all非 2xx：`{"error":{"code","message"}}`。

| code | HTTP | 语义 |
|---|---|---|
| `UNAUTHORIZED` | 401 | key 未知/已吊销 |
| `FORBIDDEN` | 403 | 角色不足/余额不足/黑名单/风控/账户禁用 |
| `DISABLED` | 403 | 账户被禁用（重启用 PATCH enabled） |
| `INSUFFICIENT_CREDIT` | 403 | 计费预锁不足/租户余额不足 |
| `NOT_FOUND` | 404 | 资源不存在（租户面对越权统一 404） |
| `DUPLICATE` | 409 | 用户名/租户名重复 |
| `HAS_CHILDREN` | 409 | 删除账户仍有子账户 |
| `IN_USE` | 409 | 删除守卫（组被引用/租户有账户/网关熔断中） |
| `PROTECTED` | 409 | demo 费率组不可删 |
| `INVALID_STATE` | 409 | 对终态呼叫取消 |
| `DUP_ORIGINATION` | 409 | 5 秒same as对防风暴 |
| `CONFIRM_REQUIRED` | 409 | ipallow 清空需 confirm_empty |
| `BAD_REQUEST` / `BAD_AMOUNT` / `BAD_CURSOR` | 400 | 参数校验 |
| `RATE_LIMITED` | 429 | 令牌桶（带 `Retry-After` 头） |
| `UNAVAILABLE` | 503 | 该面需 PG 模式 / 计费权威不可用 |
| `NO_LIVE_KEYS` | 503 | all key 已吊销（fail-closed） |

### Pagination {#pagination}

列表统一 `?limit=&cursor=`（默认 50，上限 500），响应 `next_cursor`（空串=末页），行在领域键与 `items` 双键下。CDR/audit/ledger/calls/deliveries 用 keyset 游标（base64 不透明）；accounts/registrations/DIDs 用 offset 数字。

### Idempotency {#idempotency}

带 `Idempotency-Key` 的接口（24h）：重复请求**逐字节回放首次响应** + `X-Idempotent-Replay: true` 响应头。键按 `METHOD+路径` 隔离——same as键不same as路径不互串。覆盖：账户/topup/租户建户/划拨/套餐/keys/webhooks/calls/retry-policy。

### Money representation {#money}

all金额为**string十进制**（`"100.0000"`，4 位小数）——请求侧收 number，响应侧出 string（避免 IEEE754 精度丢失）。

---

## 客户发起面 `/v1/calls`(API key) {#origination}

### POST /v1/calls {#post-v1-calls}

发起平台外呼（点击拨 / AI 外呼）。**202 异步**——生命周期经 `GET` 或 `call.state` 事件。**idempotent键必带**。

**Parameters**(body, JSON)：

| Field | Type | Required | Notes |
|---|---|---|---|
| `caller` | string | ✓ | 平台先拨的一侧（**计费账户挂这里**） |
| `callee` | string | 与 to_agent 二选一 | 第二腿号码 |
| `to_agent` | string | 与 callee 二选一 | AI 代理目标（媒体走 media_agent） |
| `account_id` | string | ✓ | 计费账户（id 或 username；tenant key 限本树） |
| `max_duration_s` | int | optional | 保护上限，默认 1800，范围 30–7200 |
| `custom` | object | optional | 透传元数据（进 CDR custom 字段） |

**Response**(202)：

| Field | Type | Notes |
|---|---|---|
| `call_id` | string(uuid) | 呼叫资源 id（即 SIP Call-ID） |
| `state` | string | 恒 `pending` |

```bash
curl -X POST $GVOS/v1/calls -H "Authorization: Bearer $KEY" \
  -H "Idempotency-Key: order-001" -H "Content-Type: application/json" \
  -d '{"caller":"13800001234","callee":"13900005678","account_id":"1000","max_duration_s":600}'
```

```json
{ "call_id": "172554bf-684e-430f-b5e4-7951ef4c0cc7", "state": "pending" }
```

**Errors**：403 `DISABLED`/`FORBIDDEN`/`INSUFFICIENT_CREDIT`；404 `NOT_FOUND`（账户/费率不存在）；409 `DUP_ORIGINATION`；400（caller/callee/to_agent 校验）。

### GET /v1/calls {#get-v1-calls}

**Parameters**(query)：`state`（pending|dialing|answered|ended|cancelled|failed）、`account_id`、`limit`、`cursor`。

**Response**：`calls`/`items` array（same as单条 `call` object）+ `count` + `next_cursor`（PG）/`total`（内存）。

### GET /v1/calls/{id} {#v1-calls-id}

**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `call.id` | uuid | |
| `call.tenant_id` / `call.account_id` | uuid | |
| `call.caller` / `call.callee` / `call.to_agent` | string | |
| `call.state` | string | 状态机 |
| `call.fail_reason` | string | ended/failed 时的原因 |
| `call.max_duration_s` | int | |
| `call.custom` | object | 透传元数据 |
| `call.created_at` / `call.updated_at` | RFC3339 | |
| `item` | same as `call` | 别名 |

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
  "item": { "…same as上…" }
}
```

### DELETE /v1/calls/{id} {#v1-calls-id-2}

取消（pending/dialing）或拆线（answered → 内部发 teardown）。**Response**(200)：`{"cancelled":"<id>"}`。**Errors**：409 `INVALID_STATE`（终态）；404（不存在/越权隐藏）。

---

## 账户管理 `/v1/admin/accounts`(admin/operator) {#accounts}

### GET /v1/admin/accounts {#get-v1-admin-accounts}

**Parameters**(query)：

| Param | Type | Notes |
|---|---|---|
| `q` | string | 模糊搜索（id+name+username） |
| `parent_id` | string(uuid/username) | 按父过滤 |
| `roots` | bool(1/true) | 仅根账户 |
| `limit` / `cursor` | int/string | 分页（用户名稳定序） |

**Response**(200)：`accounts`/`items` array（每行=账户object，see下）+ `count`（本页）+ `total` + `next_cursor`。

**账户object**（所有账户响应共用）：

| Field | Type | Notes |
|---|---|---|
| `id` | uuid | PG 模式 |
| `username` | string | SIP 鉴权用户名（唯一键） |
| `name` | string | 显示名 |
| `parent_id` | uuid | 空=根 |
| `rate_group` | string | 计费组（缺省 demo） |
| `postpaid` | bool | 后付费（跳过预锁） |
| `credit` | string(十进制) | 余额 |
| `max_debt` | string | 允许透支 |
| `concurrent` / `cps` | int | 并发/CPS 上限（0=不限） |
| `low_balance` | string | 低余额告警阈值（0=关） |
| `enabled` | bool | 禁用=拒呼叫（403 DISABLED） |

### POST /v1/admin/accounts {#post-v1-admin-accounts}

**idempotent**。**Parameters**（body）：

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `username` | string | ✓ | — | 全局唯一；409 `DUPLICATE` |
| `name` | string | optional | "" | |
| `parent_id` | string | optional | 种子代理 | 计费链父 |
| `rate_group` | string | optional | `demo` | 须为已存在组 |
| `postpaid` | bool | optional | false | |
| `credit` | number | optional | 0 | 初始余额（元） |

**Response**(201)：

| Field | Type | Notes |
|---|---|---|
| `id` | uuid | 新账户 |
| `username` / `credit` | — | echoed |
| `sip_password` | string | **一次性**（SIP Digest 明文密码） |
| `sip_realm` | string | 恒 `gvos.local` |
| `note` | string | 提示 |

```json
{
  "id": "8503d1f7-8a07-4602-bb98-e8730c5b88b4",
  "username": "enb-1", "credit": 5,
  "sip_password": "UCKS8F8kF5qP", "sip_realm": "gvos.local",
  "note": "sip password is shown once; store it now"
}
```

### GET /v1/admin/accounts/{id} {#v1-admin-accounts-id}

`{id}` 收 **uuid 或 username**。**Response**(200)：`{"account": <账户object>, "item": <same as>}`。

### PATCH /v1/admin/accounts/{id} {#v1-admin-accounts-id-2}

**Parameters**（body，全optional——只传要改的）：

| 字段 | 类型 | 校验 |
|---|---|---|
| `name` | string | 非空 |
| `rate_group` | string | 须存在组（PG 模式） |
| `postpaid` | bool | |
| `max_debt` | number | ≥0 |
| `max_concurrent` | int | ≥0 |
| `max_cps` | int | ≥0 |
| `low_balance` | number | ≥0（充值重臂低余额告警） |
| `enabled` | bool | false → 呼叫 403 `DISABLED`；true 立即恢复 |

**注**：`credit` **不可 PATCH**——余额只经 topup/结算/划拨变动（账本唯一性）。

**Response**(200)：`{"account": <更新后object>}`。**Errors**：404（账户不存在）；400（校验）；503（内存模式改 rate_group 无组表）。

### DELETE /v1/admin/accounts/{id} {#v1-admin-accounts-id-3}

软删（`deleted_at`；数据/余额保留，重启用 PATCH 不可恢复——须运营介入）。**Response**(200)：`{"deleted":"<id>"}`。**Errors**：409 `HAS_CHILDREN`。

### POST /v1/admin/accounts/{id}/topup {#v1-admin-accounts-id-4}

**idempotent**。**Parameters**（body）：

| Field | Type | Required | Notes |
|---|---|---|---|
| `delta` | number | ✓（≠0） | 正=充值 负=回抽（元） |
| `reason` | string | optional | 缺省 "topup"；进审计与账本 |

**Response**(200)：`{"account_id":"<uuid>", "balance":"1291939.8800"}`（新余额）。

```bash
curl -X POST $GVOS/v1/admin/accounts/1000/topup \
  -H "Authorization: Bearer $ADMIN" -H "Idempotency-Key: topup-001" \
  -H "Content-Type: application/json" -d '{"delta":1,"reason":"doc"}'
```

```json
{ "account_id": "00000000-0000-0000-0000-0000000000a3", "balance": "1291939.8800" }
```

**Errors**：400（delta=0/格式）；404（账户不存在，**username 也收**——与 GET same as解析）。

### GET /v1/admin/accounts/{id}/ledger {#v1-admin-accounts-id-5}

**Parameters**：`limit`/`cursor`（keyset）。**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `items[].id` | int | 流水号（降序） |
| `items[].delta` | string(十进制) | 本笔变动（负=扣） |
| `items[].balance` | string | 变动后余额 |
| `items[].reason` | string | `call-settle` / `topup` / `transfer-in` / `transfer-out` / `refund` |
| `items[].call_id` | string | 话单关联（settle 时） |
| `items[].operator` | string | 操作者 key 前缀 |
| `items[].created_at` | RFC3339 | |
| `count` / `next_cursor` | — | |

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

**Errors**：503 `UNAVAILABLE`（内存模式无账本历史）。

### GET /v1/admin/accounts/{id}/tree {#v1-admin-accounts-id-6}

**Response**(200)：`chain`/`items` = 账户objectarray，**计费顺序**（叶子→各级代理→租户根）+ `count`。

### GET /v1/admin/accounts/{id}/live {#v1-admin-accounts-id-7}

**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `account_id` | uuid | |
| `live_calls` | int | 当前并发 |
| `max_concurrent` | int | 上限（0=不限） |
| `max_cps` | int | CPS 上限 |

---

## 租户管理 `/v1/admin/tenants`(admin) {#tenants}

### GET /v1/admin/tenants {#get-v1-admin-tenants}

**Parameters**：`deleted=1`（incl.软删）。**Response**(200)：`tenants`/`items` array：

| Field | Type | Notes |
|---|---|---|
| `id` | uuid | |
| `name` | string | |
| `currency` | string(3) | |
| `accounts` | int | 活跃账户数 |
| `created_at` | RFC3339 | |
| `deleted_at` | RFC3339 | 仅 deleted=1 时 |

### POST /v1/admin/tenants {#post-v1-admin-tenants}

**Parameters**：`name`（required，≤128）、`currency`（3 字母，缺省 CNY）。**Response**(201)：`{"id","name","currency"}`。**Errors**：400；409 `DUPLICATE`；503（内存模式——demo 租户只读）。

### PATCH /v1/admin/tenants/{id} {#v1-admin-tenants-id}

**Parameters**：`name`（required）、`currency`。**Response**(200)：`{"updated":"<id>"}`。**Errors**：404；503。

### DELETE /v1/admin/tenants/{id} {#v1-admin-tenants-id-2}

**Response**(200)：`{"deleted":"<id>"}`。**Errors**：409 `IN_USE`（仍有活跃账户）；404；503。

---

## 费率管理 {#rates}

### GET /v1/admin/rates {#get-v1-admin-rates}

**Parameters**：`group`（optional过滤）。**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `rates`/`items[].group` | string | 所属组 |
| `items[].prefix` | string | 目的地前缀 |
| `items[].price` | string | 每分钟价 |
| `items[].init_dur` | int | 首段秒数 |
| `items[].step_dur` | int | 计费步长 |
| `items[].min_dur` | int | 最少计费秒 |
| `count` | int | |

### PUT /v1/admin/rates {#put-v1-admin-rates}

**Parameters**（body）：

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `prefix` | string | ✓ | — | 前缀 |
| `price` | number | ✓ | — | 每分钟价（≥0） |
| `init_dur` | int | optional | 60 | 首段秒 |
| `step_dur` | int | optional | 6 | 步长秒 |
| `min_dur` | int | optional | 0 | 最少计费 |
| `group` | string | optional | demo | 须已存在（409） |

**Response**(200)：`{"prefix":"…","price":…}`（echoed）。**语义**：PG 模式按组 upsert（旧行 ended_at 保历史）；内存模式替换行。

### DELETE /v1/admin/rates/{prefix} {#v1-admin-rates-prefix}

**Parameters**：`group`（optional——**不带则跨all组**退役该前缀）。**Response**(200)：`{"deleted":"<prefix>"}`。**Errors**：404（无 live 行）。

### GET /v1/admin/rate-groups {#get-v1-admin-rate-groups}

**Response**(200)：

```json
{ "groups": [{"name":"demo","live_rates":6}], "items": [...], "count": 1 }
```

内存模式回 `[{"name":"demo","live_rates":N}]` + `"mode":"memory"`。

### POST /v1/admin/rate-groups {#post-v1-admin-rate-groups}

**Parameters**：`{"name":"…"}`（小写化，≤64）。**Response**(201)：`{"name":"…"}`。**Errors**：400；503（仅 PG）。

### DELETE /v1/admin/rate-groups/{name} {#v1-admin-rate-groups-name}

**Response**(200)：`{"deleted":"<name>"}`。**Errors**：409 `PROTECTED`（demo 组）；409 `IN_USE`（有 live 费率或有账户引用）；404；503。

### POST /v1/admin/rates/quote {#post-v1-admin-rates-quote}

**Parameters**（body）：`dest`（required）、`seconds`（默认 60，1–86400）、`account_id`（optional——按该账户的组计价）、`group`（optional）。

**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `dest` / `group` | string | |
| `prefix` | string | 命中的费率前缀 |
| `price_per_min` | string | |
| `init_dur` / `step_dur` / `min_dur` | int | |
| `seconds` | int | echoed |
| `est_cost` | string | 列表价估算（套餐额度只在结算生效） |

```json
{
  "dest": "8613800138000", "group": "demo",
  "prefix": "8613", "price_per_min": "0.0500",
  "init_dur": 60, "step_dur": 6, "min_dur": 0,
  "seconds": 60, "est_cost": "0.0500"
}
```

**Errors**：404 `NOT_FOUND`（无费率）；400（seconds 越界）。

---

## 话单、审计与报表 {#cdrs}

### GET /v1/admin/cdrs（CDR 历史权威） {#get-v1-admin-cdrs-cdr}

**Parameters**（query，alloptional）：

| Param | Type | Notes |
|---|---|---|
| `account_id` | string(uuid/username) | 精确 |
| `dest` | string | 精确 |
| `call_id` | string | 精确 |
| `from` | RFC3339/日期 | incl. |
| `to` | RFC3339/日期 | 不incl. |
| `limit` / `cursor` | — | keyset |

**Response**(200)：`cdrs`/`items` array：

| Field | Type | Notes |
|---|---|---|
| `call_id` | string | |
| `account_id` | uuid | |
| `dest` | string | 被叫 |
| `start_time` / `answer_time` | RFC3339 | answer 空串=未接通 |
| `duration` / `billed_secs` | int | 实际/计费秒 |
| `cost` | string | 本通话费用 |
| `price` | string | 命中每分钟价 |
| `rate_prefix` | string | |
| `release` | string | normal / balance-exhausted / zombie-timeout / unratable |
| `sip_code` | int | 终态 SIP 码 |
| `recorded` | bool | |
| `mos` / `jitter_ms` / `packet_loss` / `pdd_ms` | — | QoS（rtpengine 采集） |
| `direction` | string | out / in |

+ `count` + `next_cursor`。

**Errors**：400 `BAD_REQUEST`（from/to 格式）/ `BAD_CURSOR`。

### GET /v1/admin/audit {#get-v1-admin-audit}

**Parameters**：`entity`、`entity_id`、`tenant_id`、`limit`/`cursor`（keyset）。**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `items[].id` | int | 审计号（降序） |
| `items[].operator` | string | key 前缀 / "legacy" |
| `items[].action` | string | create/update/delete/topup/transfer/unlock/… |
| `items[].entity` | string | account/rate/gateway/webhook/… |
| `items[].entity_id` | string | |
| `items[].before` / `items[].after` | object | 变更前后快照（null=无） |
| `items[].created_at` | RFC3339 | |

**Errors**：503（内存模式无审计面——诚实拒绝而非假空表）。

### GET /v1/admin/reports {#get-v1-admin-reports}

**Parameters**：`from`+`to`（范围，incl./不incl.）或 `day`（单日 YYYY-MM-DD，缺省今天）、`account`。**Response**(200)：`rows`/`items`（usage_daily 聚合行：day/account_id/calls/answered/duration/billed_secs/cost）。

### GET /v1/admin/reports/views {#get-v1-admin-reports-views}

**Response**：聚合视图（gateway/ASR/daily/cross 等，带 `view` 字段标记）。

### POST /v1/admin/reports/rollup {#post-v1-admin-reports-rollup}

触发日汇总。**Response**(200)：`{"day":"…","account_rows":N}`。

---

## 网关、熔断与路由 {#gateways}

### GET /v1/admin/gateways {#get-v1-admin-gateways}

**Response**(200)：`gateways`/`items` array：

| Field | Type | Notes |
|---|---|---|
| `id` / `name` | string | |
| `sip_addr` | string | host:port |
| `protocol` | string | udp/tcp/tls（信息性） |
| `priority` | int | 低=优选 |
| `weight` | int | 预留 |
| `enabled` | bool | |
| `prefixes` | []string | 服务前缀（LCR） |
| `cost_rate` | string | 成本计费组 |

+ `count`。

### PUT /v1/admin/gateways {#put-v1-admin-gateways}

**Parameters**（body）：`gateways`（网关objectarray，全量替换；字段校验：id/name 非空、sip_addr host:port 形、protocol enum）、`remove_id`（遗留字段，**优先用 DELETE**）。**Response**(200)：`{"gateways":N}`（收下数量）。落库跨重启。

### DELETE /v1/admin/gateways/{id} {#v1-admin-gateways-id}

**Response**(200)：`{"removed":"<id>"}`。

### GET /v1/admin/gateways/{id}/breaker {#v1-admin-gateways-id-2}

**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `breaker.state` | string | healthy / tripped / half-open |
| `breaker.consecutive_failures` | int | 连续失败 |
| `breaker.window_calls` / `window_failures` | int | 统计窗 |
| `breaker.trips_until` | RFC3339 | 冷却截止（tripped 时） |
| `breaker.cooldown_base_s` | int | |

### POST /v1/admin/gateways/{id}/unlock {#v1-admin-gateways-id-3}

手动复位。**Response**(200)：`{"gateway_id":"…","state":"healthy"}`。**Errors**：404（未跳闸——语义即"无需解锁"；网关不存在same as码）。

### GET / PUT /v1/admin/gateways-breaker/config {#get-put-v1-admin-gateways-breaker-config}

**入参/出参**（PUT body=GET 出参）：

| Field | Type | Notes |
|---|---|---|
| `consecutive_failures` | int | 连击跳闸阈（>0） |
| `window_seconds` | int | 统计窗 |
| `window_min_calls` | int | 窗内最小样本 |
| `failure_rate` | float(0,1] | 失败率阈 |
| `cooldown_s` / `cooldown_max_s` | int | 冷却基数/上限（max≥base） |

settings 持久化 + live 生效。

### POST /v1/admin/routes/preview {#post-v1-admin-routes-preview}

**Parameters**（body）：`dest`（required）、`account_id`（optional，按该账户组）。**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `dest` / `group` | string | |
| `routes`/`items[].rank` | int | 0 起 |
| `routes[].id` / `name` / `priority` | — | 网关 |
| `routes[].cost_per_min` | string | 命中价（有费率时） |
| `routes[].breaker` | object | 熔断状态 |

dry-run——不路由任何呼叫。

---

## 风控、黑白名单与 IP 白名单 {#risk}

### GET / PUT /v1/admin/risk-rules {#get-put-v1-admin-risk-rules}

**GET 出参**(200)：`rules`/`items` array + `count` + `counters`：

| Field | Type | Notes |
|---|---|---|
| `rules[].id` | string | 规则 id |
| `rules[].kind` | string | `freq`(次/分) / `cost_day`(日累计) / `dest_prefix` / `reg_freq` |
| `rules[].action` | string | block / alert |
| `rules[].limit` | int | freq 阈值 |
| `rules[].cost_limit` | number | cost_day 阈值（元） |
| `rules[].prefixes` | []string | dest_prefix 列表 |
| `rules[].account` | string | 空=全账户 |
| `rules[].enabled` | bool | |
| `counters.tracked_accounts` | int | 风控在跟账户数 |

**PUT 入参**：`{"rules":[<规则array>]}`（全量替换）。

### POST /v1/admin/blocklist-entries {#post-v1-admin-blocklist-entries}

**Parameters**（body）：

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `kind` | string | optional | black | black / white |
| `scope` | string | ✓ | — | src / dest |
| `pattern` | string | ✓ | — | 号码或前缀 |
| `is_regex` | bool | optional | false | |

**Response**(200)：`{"added":N,"kind":"…","scope":"…","pattern":"…"}`（N=生效条数，跨源去重）。

### GET /v1/admin/blocklist-entries {#get-v1-admin-blocklist-entries}

**Response**(200)：`items`（真实条目：kind/scope/pattern/is_regex）+ `count` + `rules`（int——same as count，兼容键）。

### DELETE /v1/admin/blocklist-entries/{id} {#v1-admin-blocklist-entries-id}

`{id}` 三段式：`[black|white:]<scope>:<pattern>`（black 可省略）。**Response**(200)：`{"removed":"<id>"}`。**Errors**：404。

### GET / PUT / DELETE /v1/admin/blocklist-sources {#get-put-delete-v1-admin-blocklist-sources}

动态 feed 源（GET=每源计数；PUT=换 spec `{"spec":"tag@url,…"}`——解析为 0 个 feed 时 400；DELETE=全关）。boot 时持久化 spec 覆盖 env。

### GET / POST /v1/admin/ipallow/rules · DELETE /{id} {#get-post-v1-admin-ipallow-rules-delete}

**POST 入参**（body，全量替换）：`rules`（[{cidr,deny}]）+ `remove_id`（遗留）+ `confirm_empty`（清空确认——**最后一条必须显式确认**否则 409 `CONFIRM_REQUIRED`）。**Response**：`{"rules":N}` / 删除 `{"removed":"…"}`。

### GET /v1/admin/registrations {#get-v1-admin-registrations}

**Parameters**：`limit`/`cursor`。**Response**（200，最新活动优先）：

| Field | Type | Notes |
|---|---|---|
| `items[].user` | string | SIP 用户 |
| `items[].last_reg` | int(unix) | |
| `items[].expires` | int(unix) | 0=过期 |
| `items[].src_ip` | string | |
| `items[].events` | int | 累计事件数 |
| `items[].online` | bool | |
| `online` | int | 在线总数 |
| `total` / `count` / `next_cursor` | — | |

---

## DID 与 SIP 注册 {#did}

### POST /v1/admin/dids/{number} {#v1-admin-dids-number}

upsert。**Parameters**（body）：

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `enabled` | *bool | optional | true | **缺省即开**（漏传=可路由） |
| （URL 路径段）`{number}` | string | ✓ | — | DID 号码 |
| `account_id` | — | ✓（query/body） | — | 被叫计费账户 |
| `destination_type` | string | optional | external | user / external / media_agent |
| `destination` | string | — | — | 终结目标 |

**Response**(200)：DID object。

### GET /v1/admin/dids {#get-v1-admin-dids}

**Response**(200)：`dids`/`items`（DID objectarray，号码序）+ `count`/`total`/`next_cursor`。

### DELETE /v1/admin/dids/{number} {#v1-admin-dids-number-2}

**Response**(200)：`{"deleted":"…"}`。

---

## 套餐管理 {#packages}

### GET /v1/admin/packages {#get-v1-admin-packages}

**Response**(200)：`packages`（定义array：id/name/cycle/free_minutes/discount/min_spend）+ `count`。

### PUT /v1/admin/packages {#put-v1-admin-packages}

**Parameters**（body）：

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `id` | string | ✓ | — | 套餐 id |
| `name` | string | optional | =id | |
| `cycle` | string | optional | daily | daily / monthly |
| `free_minutes` | int | optional | 0 | 免费分钟 |
| `discount` | number | optional | 1 | 折扣（1=原价） |
| `min_spend` | number | optional | 0 | 周期最低消费 |
| `assign_account` | string | optional | — | same as时指派（id/username） |
| `unassign_account` | string | optional | — | same as时取消指派 |

**Response**(200)：`{"id":"…","assigned":"…"}`。

### GET /v1/admin/packages/usage {#get-v1-admin-packages-usage}

**Parameters**：`account`（收 username 或 id）。**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `account` / `assigned` | string/bool | 是否有套餐 |
| `free_secs_used` | number | 周期已用免费秒 |
| `cycle_spend` | string | 周期消费 |
| `min_spend_shortfall` | string | 距最低消费差额 |

---

## API Key 管理 {#keys}

### POST /v1/admin/keys（idempotent） {#post-v1-admin-keys}

**Parameters**（body）：

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `role` | string | ✓ | — | admin/operator/tenant/agent |
| `tenant_id` | string(uuid) | tenant/agent required | — | 绑定租户 |

**Response**(201)——**key 明文只此一次**：

| Field | Type | Notes |
|---|---|---|
| `key` | string | 完整 key |
| `prefix` | string | 前 12 字符（列表用） |
| `role` / `tenant_id` | — | |
| `note` | string | |

```json
{
  "key": "gvos_admin_9c4571dde692a9234dad969d23eada19",
  "note": "store this key now; it is not retrievable later",
  "prefix": "gvos_admin_9c45",
  "role": "operator",
  "tenant_id": "00000000-0000-0000-0000-000000000001"
}
```

### GET /v1/admin/keys {#get-v1-admin-keys}

**Response**(200)：`keys`/`items` array（**无 key 明文**——仅 prefix/role/tenant_id/revoked_at）+ `count`。

### DELETE /v1/admin/keys/{prefix} {#v1-admin-keys-prefix}

**Response**(200)：`{"revoked":"<prefix>"}`。吊销即时生效；全量吊销后面 fail-closed（503 `NO_LIVE_KEYS`）。

---

## Webhook 订阅与投递 {#webhook-admin}

### POST /v1/admin/webhooks（idempotent）/ POST /v1/tenant/webhooks（idempotent，限本租户） {#post-v1-admin-webhooks-post-v1-tenant-webhooks}

**Parameters**（body）：

| Field | Type | Required | Validation |
|---|---|---|---|
| `url` | string | ✓ | **https + 公网**（SSRF 门；404 私网） |
| `events` | []string | ✓ | 封闭enum（6 个，see[事件契约](#events)） |

**Response**(201)——**secret 只此一次**：

| Field | Type | Notes |
|---|---|---|
| `id` | string | |
| `url` / `events` | — | echoed |
| `secret` | string | `whsec_…` HMAC 密钥 |
| `note` | string | |

```json
{
  "id": "wh-cc097b91",
  "url": "https://8.8.8.8/hook",
  "events": ["gvos.cdr.completed"],
  "secret": "whsec_cc097b91eef9d2cb7772136d71f8b6339c4262a99c88f8e7",
  "note": "store this secret now; it is not retrievable later"
}
```

### GET /v1/admin/webhooks / GET /v1/tenant/webhooks {#get-v1-admin-webhooks-get-v1-tenant-webhooks}

**Response**(200)：`webhooks`/`items`（id/url/events/active/tenant_id，**无 secret**）+ `count`。

### PATCH /v1/admin/webhooks/{id}（admin 面；secret 不可变） {#v1-admin-webhooks-id}

**Parameters**（body，全optional）：`url`（same as校验）、`events[]`（非空+enum）、`active`（暂停/恢复）。**Response**(200)：`{"updated":"<id>"}`。**Errors**：404；400。

### DELETE /v1/admin/webhooks/{id} / DELETE /v1/tenant/webhooks/{id}

**Response**(200)：`{"deleted":"<id>"}`。租户面删除带归属校验（非自己的=404 隐藏）。

### GET /v1/admin/webhooks/{id}/deliveries {#v1-admin-webhooks-id-2}

**Parameters**：`limit`/`cursor`（keyset）。**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `items[].id` | int | |
| `items[].sub_id` / `url` / `subject` | string | |
| `items[].status` | string | delivered / dead |
| `items[].attempts` | int | 重试次数 |
| `items[].last_error` | string | |
| `items[].created_at` | RFC3339 | |
| `count` / `next_cursor` | — | |

### POST /v1/admin/webhooks/deliveries/{id}/replay {#v1-admin-webhooks-deliveries-id}

重放单次投递。**Response**(200)。

### GET / PUT /v1/admin/webhooks/retry-policy {#get-put-v1-admin-webhooks-retry-policy}

**GET 出参**：`{"schedule_minutes":[1,5,30,120,360],"dead_letter_after":5}`。**PUT 入参**：`{"schedule_minutes":[…]}`（1–10 步、升序、每步 1–1440 分钟）。live 生效 + settings 持久化。

---

## AXB 隐私号 {#axb}

### POST /v1/admin/axb/bindings {#post-v1-admin-axb-bindings}

**Parameters**（body）：

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `a_number` | string | ✓ | — | A 方真实号 |
| `b_number` | string | ✓ | — | B 方真实号 |
| `ttl_hours` | number | optional | 2 | 存活小时（≤24） |

**Response**（200/201）：

```json
{
  "id": "axb-1", "x_number": "9000000977",
  "a_number": "13800001111", "b_number": "13900002222",
  "expire_at": "2026-11-29T06:01:12.785279156Z", "active": true
}
```

### GET /v1/admin/axb/bindings {#get-v1-admin-axb-bindings}

**Response**(200)：绑定array + `count`。

### DELETE /v1/admin/axb/bindings/{x} {#v1-admin-axb-bindings-x}

**Response**(200)：`{"deleted":"…"}`

### GET /v1/admin/axb/stats {#get-v1-admin-axb-stats}

**Response**(200)：`{"count":N}`

---

## 录音与媒体 {#recording}

### GET /v1/admin/recording {#get-v1-admin-recording}

**Response**(200)：`{"enabled":bool}`。### POST：`{"enabled":bool}` 切换。

### GET /v1/recording/{call_id} {#v1-recording-call-id}

**Response**(200)：`tracks` array（track/format/duration_s/size_bytes/presigned_url?）。

### GET /v1/recording/{call_id}/{track} {#v1-recording-call-id-track}

播放：LocalFS 流式（audio/mpeg）；S3 后端 302 预签名。

### DELETE /v1/recording/{call_id}/{track} {#v1-recording-call-id-track-2}

删除行+存储object。**Response**(200)：`{"deleted":"<call_id>/<track>"}`。**Errors**：503（需 PG）。

### GET /v1/admin/media/stats {#get-v1-admin-media-stats}

**Parameters**：`call_id`（optional）。**Response**(200)：

- 全局：`{"active_streams":N,"live_calls":M}`
- 单流：`{"call_id":"…","stats":{uplink_chunks,downlink_chunks,uplink_bytes,downlink_bytes,last_rtt_ms,max_rtt_ms,budget_max_ms}}`

### POST /v1/admin/calls/{call_id}/teardown {#v1-admin-calls-call-id}

强制拆线(202)。**Parameters**：`{"reason":"admin"}`。

---

## 租户自助面 `/v1/tenant/*`(tenant/agent key) {#tenant-plane}

### GET /v1/tenant/me {#get-v1-tenant-me}

**Response**(200)：

| Field | Type | Notes |
|---|---|---|
| `tenant_id` | uuid | |
| `role` | string | tenant/agent |
| `key_prefix` | string | |
| `account` | 账户object | 本租户根 |
| `currency` | string | |
| `child_accounts` | int | 子账户数 |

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

### GET /v1/tenant/accounts {#get-v1-tenant-accounts}

**Response**(200)：`accounts`/`items` = 子账户**投影**（无 secret/内部字段：id/username/name/parent_id/credit/currency/postpaid/concurrent/cps）+ `count`。

### POST /v1/tenant/accounts（tenant 角色；idempotent） {#post-v1-tenant-accounts-tenant}

**Parameters**（body）：`username`（required）、`name`、`rate_group`（缺省=租户自己的组）、`initial_credit`（≥0——**从租户余额划拨**，非凭空）。

**Response**(201)：same as admin create（**SIP 密码只显一次**）+ `from_balance`/`to_balance`。**Errors**：403 `FORBIDDEN`（agent 角色）；403 `INSUFFICIENT_CREDIT`（初始额度>租户余额）。

### POST /v1/tenant/accounts/{id}/topup（tenant 角色；idempotent） {#v1-tenant-accounts-id}

**Parameters**：`delta`（**>0**——回抽是 admin 面）、`reason`。**Response**(200)：

| 字段 | 说明 |
|---|---|
| `from_account_id` / `to_account_id` | 租户/子账户 |
| `delta` | 金额 |
| `from_balance` / `to_balance` | 双方新余额 |

**语义**：划拨——双方账本各记 transfer-out/in。**Errors**：403 `INSUFFICIENT_CREDIT`。

### GET /v1/tenant/cdrs {#get-v1-tenant-cdrs}

same as [admin CDR](#get-v1-admin-cdrs-cdr) 的过滤+分页，限本租户账户集；越权 `account_id` → 403。**Response**：`cdrs`/`items`（投影行：call_id/account_id/dest/start_time/duration/billed_secs/cost/currency/release/sip_code）+ `count`+`cursor`+`has_more`+`next_cursor`。

### GET /v1/tenant/stats {#get-v1-tenant-stats}

**Response**(200)：`{"tenant_id","live_calls","today_cdrs","today_spend","spend_source"}`（spend_source: usage_daily=PG 权威 / memory_ring）。

### GET /v1/tenant/packages/usage {#get-v1-tenant-packages-usage}

**Response**：`usage` array（per 账户：account/free_secs_used/cycle_spend/…）+ `count`。限域。

### GET /v1/tenant/cdr-stream（WebSocket） {#get-v1-tenant-cdr-stream-websocket}

Bearer key 升级。数据帧=CDR 投影（same as上）；控制帧：`{"ctrl":"resume","replayed":N,"partial":bool}`（`?since=` 补发确认）、`{"ctrl":"dropped","n":N}`（慢消费丢帧）。双向 ping/pong + 30s 心跳。

---

## Webhook 事件契约 {#events}

**封闭enum 6 个**（`webhook.ContractSubjects()` 单源，代码/spec 不会漂移）：

| 事件 | data 字段 |
|---|---|
| `cdr.completed` | call_id/account_id/dest/start_time/answer_time/end_time/duration/billed_secs/cost/currency/release/sip_code/pdd_ms/recorded |
| `call.teardown` | call_id/reason（balance-exhausted \| zombie-timeout \| admin） |
| `account.low_balance` | account_id/balance/threshold/currency |
| `risk.blocked` | account_id/username/dest/rule_id/reason |
| `package.exhausted` | account_id/package_id/free_minutes |
| `call.state` | call_id/state/reason/caller/callee/to_agent |

**信封**：

```json
{
  "v": 1, "event": "cdr.completed",
  "occurred_at": "2026-11-29T03:59:17Z",
  "tenant": "00000000-…", "seq": 4213,
  "data": { "…": "…" }
}
```

`seq` 按订阅单调——缺口=丢事件，主动拉 CDR 对账。**签名**：

```
X-GVOS-Signature: t=<unix>,v1=<hex(hmac-sha256(secret, "<t>.<body>"))>
```

重试 `[1,5,30,120,360]` 分钟→死信（deliveries 可查/重放）。生产端实现（验签/idempotent/对账）see[对接指南](/guide/sdk#webhook-对接)。

---

## 信令面与公开面 {#signaling}

### POST /v1/call/start · answer · end（X-GVOS-Internal） {#post-v1-call-start-answer-end-x-gvos-internal}

内部计费面（Kamailio 专用）——start 入参 `call_id/from_user/to_user`（+`duration`/`duration_ms` 于 end）；出参incl.计费锁信息（`rate_prefix/price/record`）。**非对外契约**，此处仅备完整性。

### GET /healthz {#get-healthz}

无鉴权。恒 `ok`。

### GET /v1/stats {#get-v1-stats}

无鉴权（公开子集）：`{"live_calls":N,"cdrs":M,"note":"…"}`。internal token 或 admin/operator key 解锁全量（counts/mode/nats/redis/workers）。

```json
{ "live_calls": 0, "cdrs": 0, "note": "full snapshot requires the internal token or an admin/operator key" }
```

### GET /openapi.json {#get-openapi-json}

机器可读契约（无鉴权）。

---

## 版本策略 {#versioning}

`/v1` 语义冻结：字段只增不删不改型；破坏性变更走 `/v2` 并行 ≥6 个月；事件enum新增=v1 加法。变更史：[CHANGELOG](https://github.com/gvos-io/gvos-core/blob/main/CHANGELOG.md) · [API 审计 2026-11-29](https://github.com/gvos-io/gvos-core/blob/main/docs/api-audit-2026-11-29.md)（成熟度 7/10）。
