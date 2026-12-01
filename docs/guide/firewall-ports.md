# 开墙端口清单

给网安 / 运维直接开墙用的方向表。分区定义见 [生产环境网络规划](/guide/network-planning)；端口以当前 `deploy/` 默认为准，生产可按环境变量改写。

## 总原则

1. **默认拒绝**，只开表中方向
2. 公网 / 运营商侧 **只打到 DMZ**
3. Trust 内管理口（PG、NATS、Redis、Prometheus）**不对 Untrust 开放**
4. 改端口后同步改安全组与本表

## 默认端口速查

| 组件 | 默认端口 | 协议 | 说明 |
|---|---|---|---|
| Kamailio SIP | `5060` | UDP/TCP | 生产演示映射常为宿主机 `15060` |
| Kamailio TLS/WSS | `4444` | TCP/TLS | 证书自管；生产可改 `5061` |
| RTPengine 媒体池 | `30000–60000` | UDP | `GVOS_RTPENGINE_PORT_MIN/MAX` |
| RTPengine ng 控制 | `2223` | UDP | **仅** Kamailio → RTPengine，不对公网 |
| gv-core API | `8080`（映射常 `28080`） | TCP/HTTP(S) | 管理 / 信令内部 |
| NATS | `4222` | TCP | 集群内；不对公网 |
| PostgreSQL | `5432` | TCP | Trust 内 |
| Redis | `6379` | TCP | Trust 内 |
| Pipecat worker | `5070+`（自选） | UDP/TCP SIP + RTP | 仅边缘可达 |
| LiveKit SIP（若启用） | `5060` + `10000–20000` | UDP（+SIP） | 建议 host 网络，仅内网 |

## 按方向开墙

### A. 运营商 / 公网 → DMZ

| 目的 | 端口 | 源 | 备注 |
|---|---|---|---|
| SIP 信令 | `5060/udp,tcp` 或 `5061/tcp`（TLS） | 运营商信令 IP 白名单 | 禁止 `0.0.0.0/0` 裸奔 |
| RTP / SRTP | `30000–60000/udp`（或你收窄后的池） | 运营商媒体网段 | 与 RTPengine 池一致 |
| WSS 软电话（若公网坐席） | `4444/tcp` | ZTNA / 坐席出口 | 优先 VPN 进 Trust，少开公网 |

**不开**：`2223`、`8080/28080`、`5432`、`4222`、`6379`、Grafana、SSH（除非跳板机另策）。

### B. DMZ → Trust（最小集）

| 目的 | 端口 | 源 → 目的 | 备注 |
|---|---|---|---|
| 计费锁定 / 内部 API | `8080/tcp` | Kamailio → gv-core | 或走 NATS RPC，二选一主路径 |
| NATS（若 RPC/事件出边缘） | `4222/tcp` | Kamailio → NATS | 凭证嵌入 URL；不对运营商 |
| 媒体回程到坐席 / Agent | 坐席 RTP 或 worker 媒体口 | RTPengine → Trust 终端 | 仅必要 UDP |
| 出站到 Pipecat / FS / LiveKit SIP | worker `5070+` / FS `5060` / livekit-sip | Kamailio → Agent 子网 | IP 白名单 |

**不开**：DMZ → PG；DMZ → 坐席桌面任意端口扫描。

### C. Trust 内部（坐席 / Agent / 控制面）

| 目的 | 端口 | 备注 |
|---|---|---|
| 坐席 → 内网 Kamailio 注册 | `5060` / `4444` | Digest；勿直连运营商 |
| 边缘 → Pipecat | 各 worker SIP 口 | trunk；见 [Pipecat](/guide/pipecat) |
| Agent → ASR/LLM/TTS | `443/tcp` 等 | **独立出口**；禁 SIP/RTP 出公网 |
| Console → gv-core | API `8080` | 管理面 TLS 终结在入口 |

### D. 运维跳板（可选、单独策略）

| 目的 | 建议 |
|---|---|
| SSH / kubectl | 仅跳板机 CIDR |
| Grafana / Prometheus | VPN 或 SSO 反代，不对公网映射 |
| 对象存储调听 | 走 API presigned，不直接暴露 bucket 公网写 |

## 安全组示例（概念）

```text
sg-dmz-sip:
  ingress:
    - udp/5060, tcp/5060 from <carrier-signaling-cidrs>
    - udp/30000-60000 from <carrier-media-cidrs>
  egress:
    - tcp/8080 to sg-trust-core
    - tcp/4222 to sg-trust-nats   # 若用 NATS RPC
    - udp/<agent-media> to sg-agent-subnet

sg-trust-core:
  ingress:
    - tcp/8080 from sg-dmz-sip, sg-console
  egress:
    - tcp/5432 to sg-pg
    - tcp/6379 to sg-redis
    - tcp/4222 to sg-nats

sg-agent-subnet:
  ingress:
    - udp/tcp 5070-5099 from sg-dmz-sip
  egress:
    - tcp/443 to <ai-cloud-cidrs>   # DashScope 等
```

## 与部署形态的关系

| 形态 | 注意 |
|---|---|
| docker-compose 演示 | 宿主机常映射 `15060→5060`、`28080→8080`、`14444→4444`——**勿把演示映射直接当生产公网口径** |
| compose-ha / Helm | SIP/媒体用 LoadBalancer 或 hostNetwork；API 走内网 Service |
| LiveKit SIP | 大 UDP 段 + 官方倾向 host 网络，单独安全组 |

## 变更检查清单

- [ ] 运营商信令 / 媒体 CIDR 已入库（ipallow）
- [ ] RTP 池与安全组上下界一致
- [ ] DMZ 无直达 PG/Redis
- [ ] Agent SIP 口不对坐席 VLAN
- [ ] 管理面与观测面无公网裸暴露
- [ ] 证书与 TLS 端口（`4444`/`5061`）轮换流程已写

## 深入阅读

- [生产环境网络规划](/guide/network-planning)
- [多 Trunk 与 ipallow](/guide/ipallow-multi-trunk)
- [容量与媒体端口池](/guide/capacity-media-ports)
- [部署形态](/guide/deployment)
- [运维手册](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
