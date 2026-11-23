# SDK 与 Webhook

gvos-core 仓库自带 Go 与 Python 租户面客户端（`sdk/`），覆盖"读自己数据"的核心场景：账户信息、话单、统计。鉴权统一为 Bearer API Key，15s 默认超时。

## Go

```go
import "path/to/gvos-core/sdk"

c := gvos.New("https://gvos.example", apiKey)

me, err := c.Me()          // GET /v1/tenant/me
stats, err := c.Stats()    // GET /v1/tenant/stats
```

包：`sdk/gvos_client.go`（package `gvos`）。方法面：`Me` / `Accounts` / `Cdrs(cursor)` / `Stats`。

## Python

```python
from gvos_client import GvosClient

c = GvosClient("https://gvos.example", api_key)

me = c.me()                 # GET /v1/tenant/me
cdrs = c.cdrs(cursor=0)     # GET /v1/tenant/cdrs?cursor=0
```

包：`sdk/gvos_client.py`（class `GvosClient`，基于 `requests.Session`）。

两个客户端目前是轻量手写实现，接口面即[租户自助面](/guide/api.md)的稳定契约；后续计划由 OpenAPI 生成（oapi-codegen）替换，调用方代码不变。

## Webhook 契约（v1）

客户系统不碰 NATS 也能订阅事件——Webhook 是事件总线的 HTTP 投影：

- **版本化信封**：`{"v":1,"event":"...","occurred_at":"...","tenant":"...","seq":123,"data":{...}}`
- **HMAC 签名**：Stripe 风格签名头，防伪造
- **投递语义**：at-least-once + 幂等键（`seq` 去重由消费方实现）
- **安全门**：仅 https + 公网地址（SSRF 防护强制）

事件源覆盖 CDR 完成、风控告警、账户/余额变更等总线主题（详见 [API 横切规范 §6](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)）。

## 深入阅读

- [sdk 源码](https://github.com/gvos-io/gvos-core/tree/main/sdk) —— Go / Python 客户端实现
- [API 体系](/guide/api.md) —— 五平面与横切规范
