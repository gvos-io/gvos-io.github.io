# 对接指南（SDK · Webhook · MCP）

从零到跑通 gvos 的最短路径：**拿 key → 第一通 API → 遍历话单 → 接收事件 → （可选）发起呼叫与 AI 外呼**。所有示例响应均为实测。完整路由参考见 [API 接口参考](/guide/api)。

## 五分钟跑通

### ① 拿到你的 key

向部署方运营索取（或部署方按 [API 参考·认证](/guide/api#认证) 铸造）。key 形如 `gvos_tenant_ab12…`，**只显一次**。

```bash
export GVOS=https://gvos.example.com
export KEY=gvos_tenant_xxxxxxxx
```

### ② 第一通 API：我是谁

```bash
curl -H "Authorization: Bearer $KEY" $GVOS/v1/tenant/me
```

```json
{
  "tenant_id": "00000000-0000-0000-0000-0000000000a2",
  "role": "tenant",
  "account": { "id": "…", "username": "agent1", "credit": "1000.0000", "enabled": true },
  "child_accounts": 23526
}
```

### ③ 遍历话单（分页模式，所有列表同构）

```bash
# 第一页
curl -H "Authorization: Bearer $KEY" "$GVOS/v1/tenant/cdrs?limit=100"
# 响应里取 next_cursor，非空则继续：
curl -H "Authorization: Bearer $KEY" "$GVOS/v1/tenant/cdrs?limit=100&cursor=$NEXT"
# next_cursor 为空串 = 末页
```

支持服务端过滤：`?dest=&from=2026-11-01&to=2026-11-30`（from 含 / to 不含，收 RFC3339 或 YYYY-MM-DD）。

### ④ 接收事件（推荐，粘性所在）

见下文 [Webhook 对接](#webhook-对接)——余额、话单、风控告警实时推到你的系统。

## Go SDK

`gvos-core` 仓库自带（`sdk/`），覆盖租户读面 + 划拨 + 发起呼叫：

```go
import "github.com/gvos-io/gvos-core/sdk"

c := gvos.New("https://gvos.example", apiKey)

me, _ := c.Me()                                  // GET /v1/tenant/me
accs, _ := c.Accounts()                          // 子账户
stats, _ := c.Stats()                            // 今日消费/并发

// 建下级（初始额度从租户余额划拨；SIP 密码只显一次）
cred, _ := c.ProvisionChild("child-1", "Child One", 2.0)

// 划拨充值
_ = c.Allocate(cred.ID, 1.0)

// 发起呼叫（幂等键防重试双拨）
call, _ := c.Originate("13800001234", "13900005678", "1000", "uniq-key-1")
// call.CallID → 状态查询 / 取消
_, _ = c.CallStatus(call.CallID)
_ = c.CancelCall(call.CallID)
```

错误处理：SDK 返回类型化 `*gvos.APIError`（含稳定 code）：

```go
_, err := c.Allocate(accID, 100)
if gvos.IsCode(err, "INSUFFICIENT_CREDIT") { /* 提示充值 */ }
if gvos.IsCode(err, "FORBIDDEN") { /* 角色不足 */ }
```

分页遍历（泛型游标走查器，任何列表面可用）：

```go
for cdr := range gvos.Pager[map[string]any](c,
    func(cursor string) string { return "/v1/tenant/cdrs?limit=100&cursor=" + cursor },
    func(out map[string]any) []map[string]any { rows, _ := out["items"].([]map[string]any); return rows },
) {
    fmt.Println(cdr["call_id"], cdr["cost"])
}
```

## Python SDK

`sdk/gvos_client.py`（`requests.Session`）：

```python
from gvos_client import GvosClient

c = GvosClient("https://gvos.example", api_key)

me    = c.me()                       # GET /v1/tenant/me
cdrs  = c.cdrs(cursor=0)             # GET /v1/tenant/cdrs
stats = c.stats()                    # 今日消费/并发
```

## MCP（AI 代理接入）

`gvos-mcp` 把 API 面暴露为 [Model Context Protocol](https://modelcontextprotocol.io) 工具集，AI 代理用自然语言管话务（查询余额/检索话单/试算费率/发起外呼）。两种传输：

```bash
# HTTP（远程代理宿主）
GVOS_CORE_URL=http://127.0.0.1:8080 gvos-mcp            # :8090

# stdio（本地代理——宿主 spawn 本进程并逐行管道 JSON-RPC）
gvos-mcp -stdio
```

**鉴权模型**：MCP 进程**零凭据**。代理宿主每次工具调用在 `_meta.gvos_key` 里传 Bearer key——ACL/限流/租户隔离全部留在 core（无新增鉴权面）：

```json
{ "jsonrpc": "2.0", "id": 1, "method": "tools/call",
  "params": { "name": "get_balance", "arguments": {},
              "_meta": { "gvos_key": "gvos_tenant_…" } } }
```

工具集（9 个）：`get_balance` / `list_accounts` / `query_cdrs` / `get_usage` / `rate_quote` / `route_preview` / `originate_call`（强制幂等键 `mcp-<n>`——**代理重试永不双拨**）/ `call_status` / `cancel_call`。

动钱工具（`allocate_credit`）采用**两阶段确认**：首调返回预览 + `confirm_token`（10 分钟、单次、绑定参数），带 token 重调才执行——提示注入拿到的是预览文本，不是转账。

## Webhook 对接

### 订阅

```bash
curl -X POST $GVOS/v1/tenant/webhooks \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"url":"https://your.system/hook","events":["gvos.cdr.completed","gvos.account.low_balance"]}'
```

响应（**secret 只显一次**；URL 强制 https+公网）：

```json
{
  "id": "wh-cc097b91",
  "secret": "whsec_cc097b91eef9d2cb7772136d71f8b6339c4262a99c88f8e7",
  "url": "https://your.system/hook",
  "events": ["gvos.cdr.completed", "gvos.account.low_balance"]
}
```

可订阅事件（封闭枚举 6 个，详见 [API 参考·Webhook](/guide/api#出站事件-webhook-契约-v1-信封)）：`cdr.completed` / `call.teardown` / `account.low_balance` / `risk.blocked` / `package.exhausted` / `call.state`。

### 验签（Python 生产实现）

```python
import hmac, hashlib, time

def verify(secret: str, header: str, body: bytes, tolerance: int = 300) -> bool:
    # header: "t=<unix>,v1=<hex>"
    parts = dict(p.split("=", 1) for p in header.split(","))
    t, v1 = parts["t"], parts["v1"]
    if abs(time.time() - int(t)) > tolerance:
        return False                                    # 重放窗口
    expected = hmac.new(secret.encode(), f"{t}.".encode() + body,
                        hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, v1)

# Flask 示例
# raw = request.get_data()  ← 必须用原始字节，不要 get_json()
# if not verify(secret, request.headers["X-GVOS-Signature"], raw):
#     return "", 400
```

三个纪律：

1. **验签用原始请求体字节**——先 `get_json()` 再序列化会因键序/空白不一致而校验失败
2. **幂等消费**：按 `(tenant, event, seq)` 去重——重投递携带同 seq，重复入库会双计费
3. **快速 2xx**：先落队列再 200。投递失败按 `[1,5,30,120,360]` 分钟退避，全部失败死信（运营可查/重放）

### 缺口对账

`seq` 按订阅单调。收到 seq=41 后下一笔是 44 → 中间丢了 2 笔（重启/网络），**主动拉**：

```bash
curl -H "Authorization: Bearer $KEY" \
  "$GVOS/v1/tenant/cdrs?from=<缺口时刻>&limit=500"
```

### 实时流（WebSocket）

比 webhook 更低延迟：`GET /v1/tenant/cdr-stream`（Bearer key 升级）。断线重连带 `?since=<断开时刻RFC3339>` 补发窗口；控制帧 `{"ctrl":"dropped","n":N}` 提示消费过慢丢帧。适合自建仪表盘；webhook 适合可靠集成。

## 发起呼叫（click-to-call / AI 外呼）

```bash
curl -X POST $GVOS/v1/calls \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-20261129-0001" \
  -d '{"caller":"13800001234","callee":"13900005678","account_id":"1000","max_duration_s":600}'
# 202 → {"call_id":"…","state":"pending"}
```

- **幂等键必带**：代理/网络重试命中同一呼叫，绝不双拨。裸重试会撞 5 秒同对防风暴（409 `DUP_ORIGINATION`）
- 生命周期经 `GET /v1/calls/{id}` 轮询或订阅 `gvos.call.state` 事件：`pending → dialing → answered → ended`
- 取消/拆线：`DELETE /v1/calls/{id}`
- AI 外呼：`{"caller": "…", "to_agent": "bot-name"}`（与 `callee` 互斥），媒体流走 media_agent

## 划拨语义（租户面资金模型）

租户面充值不是"充钱"而是**划拨**——从租户余额向下转移，双方账本各记一笔（`transfer-out` / `transfer-in`）：

```bash
# 建子账户并划初始额度
curl -X POST $GVOS/v1/tenant/accounts \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"username":"child-1","name":"华东代理","initial_credit":100}'
# → SIP 密码只显一次

# 后续划拨（正数，向下）
curl -X POST $GVOS/v1/tenant/accounts/$CHILD_ID/topup \
  -H "Authorization: Bearer $KEY" -H "Idempotency-Key: alloc-0002" \
  -H "Content-Type: application/json" -d '{"delta":50}'
```

租户余额不足 → 403 `INSUFFICIENT_CREDIT`。回抽（负 delta）是运营面动作（admin topup），租户不能自抽。

## 常见对接错误清单

| 症状 | 原因 | 处理 |
|---|---|---|
| 401 `UNAUTHORIZED` | key 错/被吊销 | 找运营；吊销后不可恢复（需新 key） |
| 403 `DISABLED` | 账户被禁用 | 找运营 PATCH enabled=true |
| 404（确认资源存在） | 租户面越权隐藏 | 检查 account_id 是否在自己子树内 |
| 409 `DUP_ORIGINATION` | 裸重试同对呼叫 | 改带 `Idempotency-Key` |
| 429 `RATE_LIMITED` | 令牌桶 | 按 `Retry-After` 退避；读 `Retry-After` 头而非盲试 |
| webhook 验签恒失败 | 用了 get_json 而非原始字节 | 用 `request.get_data()` |
| `next_cursor` 死循环 | 手工拼接时丢失 limit 参数 | 透传完整查询串 |

## 深入阅读

- [API 接口参考（99 路由全量）](/guide/api)
- [API 横切规范](https://github.com/gvos-io/gvos-core/blob/main/docs/api-conventions.md)
- [MCP 设计（安全模型/确认流）](https://github.com/gvos-io/gvos-core/blob/main/docs/mcp-interface-design.md)
- [click-to-call 设计](https://github.com/gvos-io/gvos-core/blob/main/docs/click-to-call-design.md)
