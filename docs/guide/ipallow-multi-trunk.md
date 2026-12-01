# 多 Trunk 与 IP 准入（ipallow）实操

运营商 / 网关 / 坐席源地址的第一道闸是 **ipallow（源 IP CIDR 准入）**：默认拒绝，未命中 allow 即边缘 403。多 trunk 靠 **CIDR 分段 + DID 号段不重叠** 组合，而不是在 DID 表里存「哪条 trunk」。

## 语义速记

| 规则 | 行为 |
|---|---|
| 默认 | **deny**：空表或未命中 allow → 403 |
| deny vs allow | **deny 优先**（例外语义） |
| 清空规则集 | 必须 `confirm_empty:true`，否则 **409 CONFIRM_REQUIRED**（防手滑全网断话） |
| 持久化 | PG `settings.ip_allowlist` |
| 边缘同步 | NATS `gvos.cfg.reload` 广播 + 每 ~30s `GET /v1/internal/ipallow-snapshot` |
| 冷启动 | `GVOS_IPALLOW_BOOT_GRACE` 默认 **90s fail-open**，超时翻 **fail-closed** 并周期性打 L_ERR |

边缘环境变量：`GVOS_CORE_HOST`、`GVOS_INTERNAL_TOKEN`（须与 gv-core 一致）。

## 管理 API

```bash
# 全量替换
curl -X POST -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"rules":[
    {"id":"carrier-a","cidr":"203.0.113.0/28","action":"allow"},
    {"id":"carrier-b","cidr":"198.51.100.0/27","action":"allow"},
    {"id":"bad-host","cidr":"203.0.113.66/32","action":"deny"}
  ]}' \
  http://<gv-core>:8080/v1/admin/ipallow

# 查看
curl -H "Authorization: Bearer <token>" http://<gv-core>:8080/v1/admin/ipallow

# 删单条
curl -X POST -H "Authorization: Bearer <token>" \
  -d '{"remove_id":"bad-host"}' \
  http://<gv-core>:8080/v1/admin/ipallow

# 有意清空（全拒）
curl -X POST -H "Authorization: Bearer <token>" \
  -d '{"rules":[],"confirm_empty":true}' \
  http://<gv-core>:8080/v1/admin/ipallow
```

演示 / compose 内网冒烟常需先放行 Docker 网段，例如 `172.19.0.0/16`，否则新库空表 = 全 403。

## 多 Trunk 规划模板

| Trunk | 信令 CIDR | 媒体网段（防火墙） | DID 号段 | 备注 |
|---|---|---|---|---|
| 运营商 A 主 | `a.a.a.0/28` | 与 RTPengine 池对开 | `8621…` | ipallow allow |
| 运营商 A 备 | `a.a.a.16/28` | 同上 | 同号段或灾备号 | 可共用 DID |
| 运营商 B | `b.b.b.0/27` | 独立媒体 CIDR | **不重叠** 号段 | 避免串账争议 |
| 办公 / 坐席 VPN | `c.c.c.0/24` | 坐席 RTP | 分机域 | 勿与运营商混淆 |
| 攻击隔离 | 单 IP `/32` | — | — | `action:deny` |

原则：

1. **信任在 ipallow，路由在 DID / 网关**——DID 表不区分 trunk 来源
2. 不同运营商 **DID 前缀尽量不重叠**，便于账务与投诉定位
3. 防火墙开墙与 ipallow **双写同一 CIDR 表**（见 [开墙端口清单](/guide/firewall-ports)）
4. 临时封禁用 `/32 deny`，不要直接清空全表

## 与 DID / Agent 的配合

```
运营商 A CIDR ──allow──► DMZ Kamailio ──DID Resolve──► user / external / media_agent
运营商 B CIDR ──allow──┘
```

- 呼入计费仍按 [DID 呼入口径](/guide/did-inbound) 锁 `did.account_id`
- Pipecat / LiveKit 作为 `external` + `gw_id` 时，**源准入仍是运营商 CIDR**，不是 worker IP
- 坐席注册源也应在 allow 中（或仅内网监听、不经公网）

## 故障排查

| 现象 | 排查 |
|---|---|
| 全呼叫 403 | `GET /v1/admin/ipallow` 是否空；源 IP 是否在 allow；冷启动是否已过 90s 仍无快照 |
| 单运营商不通 | 信令实 IP（NAT 后）是否与登记 CIDR 一致；抓包确认 Via/源地址 |
| 改规则不生效 | 查 NATS / `GVOS_INTERNAL_TOKEN`；等 snapshot 轮询；Kamailio 日志 IPALLOW |
| 启动后短暂全通再拒 | 符合 boot grace → fail-closed；确认快照已加载 |
| 想清空测 default-deny | 必须带 `confirm_empty:true` |

## 上线检查清单

- [ ] 每条 trunk 信令 CIDR 已 allow，媒体 CIDR 已在安全组
- [ ] 存在至少一条 deny 演练记录（隔离 IP）
- [ ] 清空守卫在预发验证过（无 confirm → 409）
- [ ] 边缘 `GVOS_INTERNAL_TOKEN` 非演示默认值
- [ ] DID 号段与 trunk 映射表归档（运维 runbook）
- [ ] 与 [网络规划](/guide/network-planning) 四区图一致

## 深入阅读

- [运维手册 · IP 白名单](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
- [开墙端口清单](/guide/firewall-ports)
- [DID 呼入口径](/guide/did-inbound)
