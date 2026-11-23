# 快速开始

两条路径：**一键演示**（拉起完整栈并打一通真实计费电话）或**纯内存模式**（无 Docker，30 秒看到计费结果）。

## 一键演示

```bash
git clone https://github.com/gvos-io/gvos-core.git
cd gvos-core
bash scripts/demo-up.sh
```

脚本会依次：检查 Docker 前置 → `docker compose -p gvos up -d --build`（gv-core + Kamailio + RTPengine + 演示 SIP 网关 + PostgreSQL + NATS）→ 等待健康检查 → 给账户 `1000` 播种演示余额 → **SIPp 打一通经过完整计费链路的认证电话** → 打印摘要。

### 拉起后的地址

| 服务 | 地址 |
|---|---|
| 管理台（内置单页） | `http://127.0.0.1:8080/ui` |
| 管理令牌 | `dev-admin-token`（演示默认值；正式密钥用 `POST /v1/admin/keys` 创建） |
| SIP 端点 | `udp/tcp 127.0.0.1:5060` |
| SIP over WSS | `wss://127.0.0.1:4444`（自签证书） |
| API 健康检查 | `http://127.0.0.1:8080/healthz` |
| 演示账户 | 用户 `1000` / 密码 `demo1000` |

回收：`docker compose -p gvos down`。

### 下一步

- 想看更完整的管理界面 → 拉起 [gvos-console](https://github.com/gvos-io/gvos-console)
- 想接 API → [API 体系](/guide/api.md)；想用 SDK → [SDK 与 Webhook](/guide/sdk.md)

## 纯内存模式（无 Docker）

只起控制面，两行 curl 看到计费结果：

```bash
go run ./cmd/gvos-core -listen :8080
curl -s -X POST -d '{"call_id":"c1","from_user":"1000","to_user":"8613800138000"}' :8080/v1/call/start
curl -s -X POST -d '{"call_id":"c1","duration":66}' :8080/v1/call/end
```

应答：

```json
{"CallID":"c1","BilledSecs":66,"Cost":0.055,"RatePrefix":"8613"}
```

## 全量测试

```bash
go test ./...
```

PG / NATS 集成测试按环境变量门控（见 `internal/store/pg_test.go` 头注释），无外部依赖时跑纯内存语义。

## 深入阅读

- [gvos-core README](https://github.com/gvos-io/gvos-core) —— CI 徽章与完整快速开始
- [部署形态](/guide/deployment.md) —— 从单机演示到生产 HA
