# API 体系

gvos 的对外 HTTP/NATS 契约按**五平面模型**组织——不同消费者、不同鉴权、不同信任级别。API-first 是 gvos 对传统软交换（桌面客户端、无公开 API）的代际差异点。

## 五平面模型

| 平面 | 路径前缀 | 消费者 | 鉴权 |
|---|---|---|---|
| 信令事件面 | `/v1/call/*` | Kamailio → core | `X-GVOS-Internal` token（fail-closed） |
| 内部控制面 | `/v1/internal/*` | SIP 边缘轮询快照 | 同上 |
| 运营管理面 | `/v1/admin/*` | 部署方运营 | API Key（角色 = admin） |
| 租户自助面 | `/v1/tenant/*` | 下级代理/企业客户 | API Key（限本租户） |
| 出站事件面 | Webhook + WS | 客户系统 | HMAC 签名 |

信令/内部面是"给自己的机器用的"；自助面 + 出站面才是粘性来源——客户把余额/话单/告警接进自己的系统后，迁移成本陡增。

## 横切规范

所有端点继承以下约定（全文见 [api-conventions](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)）：

- **鉴权**：`Authorization: Bearer gvos_<scope>_<random>`；库表存 hash，响应只回前缀 + 尾 4 位；key 绑定 `(tenant_id, role)`，吊销即删行
- **幂等**：动钱接口（topup / 套餐分配 / 账户创建）要求 `Idempotency-Key` 头，重复请求返回首次结果，TTL 24h
- **错误包络**：`{"error":{"code":"INSUFFICIENT_CREDIT","message":"..."}}`——code 全大写蛇形、只增不改，调用方可编程化处理
- **分页**：cursor 式 `?cursor=&limit=`（默认 50，上限 500），响应带 `next_cursor`
- **版本策略**：`/v1` 冻结语义；破坏性变更进 `/v2`；弃用期响应带 `Deprecation` + `Sunset` 头

## 示例

```bash
# 健康检查（无鉴权，只读）
curl http://127.0.0.1:8080/healthz

# 租户自助面：本租户统计
curl -H "Authorization: Bearer $GVOS_KEY" \
  http://127.0.0.1:8080/v1/tenant/stats

# 运营管理面：充值（幂等键必带）
curl -X POST -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Idempotency-Key: topup-20261123-001" \
  -d '{"account_id":"1000","amount":100.00}' \
  http://127.0.0.1:8080/v1/admin/accounts/1000/topup
```

## 计费门错误细分

| 场景 | HTTP | code |
|---|---|---|
| 余额不足 | 403 | `INSUFFICIENT_CREDIT` |
| 并发/CPS/套餐限流 | 429 | `RATE_LIMITED` |
| 黑名单/风控拦截 | 403 | `FORBIDDEN` |
| 计费 Redis 故障 | 503 | `BILLING_UNAVAILABLE`（fail-closed） |

## OpenAPI

OpenAPI 3.1 从代码生成，运行时 `GET /openapi.json` 获取——它是唯一可信的接口文档；本页仅为导览。

## 深入阅读

- [API 横切规范全文](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md) —— 含 NATS 事件载荷约定
- [API 体系规划](https://github.com/gvos-io/gvos-core/blob/main/docs/api-roadmap.md) —— 五平面演进路线
- [SDK 与 Webhook](/guide/sdk.md)
