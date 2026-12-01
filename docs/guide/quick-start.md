# 快速开始

两条路径：**一键演示**（拉起完整栈并打一通真实计费电话）或**纯内存模式**（无 Docker，30 秒看到计费结果）。

## 一键演示

```bash
git clone https://github.com/gvos-io/gvos-core.git
cd gvos-core
bash scripts/demo-up.sh
```

脚本会依次：检查 Docker 前置 → `docker compose -p gvos up -d --build` → **轮询 `/healthz` 直到健康** → 应用迁移 → 给账户 `1000` 播种演示余额 → **SIPp 打一通经过完整计费链路的认证电话**（smoke call 1/1）→ 打印 `/v1/stats` 摘要。任何一步失败即中止，不会留半截栈。

### 拉起后的地址

| 服务 | 地址 |
|---|---|
| 管理令牌 | `dev-admin-token`（演示默认值；正式密钥用 `POST /v1/admin/keys` 创建） |
| SIP 端点 | `udp/tcp 127.0.0.1:5060` |
| SIP over WSS | `wss://127.0.0.1:4444`（自签证书） |
| API 健康检查 | `http://127.0.0.1:28080/healthz` |
| 话务统计 | `http://127.0.0.1:28080/v1/stats` |
| 演示账户 | 用户 `1000` / 密码 `demo1000` |

> 人机界面在 [gvos-console](https://github.com/gvos-io/gvos-console)（运营台 + 租户台）——core 自 2026-11-28 起不再内嵌任何页面（ADR-0006）。

演示栈包含 12 个服务：gv-core、postgres、redis、nats-1/2/3（JetStream R3）、kamailio、rtpengine、rustfs、recording、demo-gw。录音对象存储走 RustFS（S3 兼容）；`--profile recording` 拉起。回收：`docker compose -p gvos down`。

### 验证计费闭环

```bash
# 查刚才那通 smoke call 的话单与扣费
curl -s -H "Authorization: Bearer dev-admin-token" \
  http://127.0.0.1:28080/v1/stats
```

### 下一步

- 想看完整管理界面 → 拉起 [gvos-console](https://github.com/gvos-io/gvos-console)（BFF + 前端各一条命令）
- 想接 API → [API 体系](/guide/api.md)；想用 SDK → [SDK 与 Webhook](/guide/sdk.md)
- 想上生产 → [部署形态](/guide/deployment.md)（单机 / 双机 HA / K8s 选型）· [生产环境网络规划](/guide/network-planning.md)
- 想接 AI / 房间 / IVR → [Voice Agent 选型](/guide/voice-agents.md)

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
- [生产环境网络规划](/guide/network-planning.md) · [Pipecat](/guide/pipecat.md) · [LiveKit](/guide/livekit.md) · [FreeSWITCH](/guide/freeswitch.md)
