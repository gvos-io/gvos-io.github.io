# 部署形态

gvos-core 的 `deploy/` 提供从单机演示到 K8s 生产的完整形态谱系。按容量与可用性目标选型：

![部署形态选型](/images/deployment-forms.svg)

## 形态选型表

| 形态 | 位置 | 适用 | 关键组成 |
|---|---|---|---|
| **docker-compose（单机）** | `deploy/docker-compose.yml` | 演示 / 小规模生产最小副本 | gv-core + Kamailio + RTPengine + 演示网关 + PG + NATS 3 节点 R3，**RPC 档位 A** |
| **compose-ha（双机）** | `deploy/compose-ha.yml` | 主力双机 HA | PG 主 + 热备复制、双无状态 Kamailio、gv-core 对（HTTP 档位 B） |
| **Patroni 参考拓扑** | `deploy/patroni/` | PG 自动故障切换 | 3 节点 Patroni + etcd 选举 + HAProxy 读写入口（15433） |
| **Helm（K8s）** | `deploy/helm/gvos/` | K8s 集群 | gv-core Deployment + Kamailio 无状态信令组 + SIP/API Service；DB 默认外部 |
| **K8s 原始清单** | `deploy/k8s/` | 不用 Helm 的 K8s | 00-ns → 07-obs：pg / redis+nats / gv-core / rtpengine / kamailio / demo-gw / 可观测 |

```bash
# 单机
bash scripts/demo-up.sh

# 双机 HA（含故障切换演练 test/ha/drill.sh）
docker compose -f deploy/compose-ha.yml up -d

# Helm
helm install gvos deploy/helm/gvos --set database.dsn=...
```

控制台 [gvos-console](https://github.com/gvos-io/gvos-console) 的 `deploy/` 自带 compose：console-postgres + console-api（:8000）+ console-web（:8088），经 `GVOS_CORE_BASE_URL` 对接 core。

## 生产集群怎么切

形态表只回答「用哪份 YAML」；**生产拓扑怎么拆平面**见专文 [生产集群架构建议](/guide/cluster-architecture)。摘要：

| 决策 | 建议 |
|---|---|
| 当前主力交付 | **compose-ha** + SIP LB + 固定/独立 RTPengine |
| K8s / Helm | 控制面 + 无状态信令进集群；**媒体默认外置**（或专用节点 `hostNetwork`） |
| 存储 | PG / NATS / Redis **外置 HA**，不要指望 chart 内置生产库 |
| 验收 | 信令/计费并发与满媒体并发 **分列**，禁止混报 |

`deploy/k8s/04-rtpengine.yaml` 仅适合无真实媒体的 bench（只暴露 ng 控制口）；上生产媒体前先读集群架构文中的拓扑 B/C。

## 多副本要点

gv-core 多副本已解禁（Call-ID 粘性 + Redis 远程结算）。生产多副本须：

- 负载均衡层做 **Call-ID 粘性**（主路径）
- 配置 `GVOS_REDIS_URL`（未配置 = 单副本内存语义）
- 粘性失效时 Redis `callmeta`/`callsettled` 兜底单次结算（SETNX 防双扣）

## 生产加固清单

上线前必须处理（完整清单见[运维手册](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)）：

| 类别 | 要点 | 原因 |
|---|---|---|
| 凭据 | 管理令牌 `dev-admin-token` → API Key；DB 密码 `gvos_dev` | 演示默认值，dev 凭据一旦被使用会触发 critical 告警 |
| 内核 | `net.core.rmem_default=4MB` | 实测 416KB 在 200CPS 丢包 401 |
| 网络 | 安全组只开信令/媒体/API 必要端口 | 默认暴露面过大（如 Grafana 28080） |
| TLS | 证书不随仓库分发，部署时自签或挂正式证书 | `openssl req -x509 -newkey rsa:2048 …` 见下 |
| K8s 信令 | SIP LB **禁止端口改写**；Kamailio **advertise** = LB/VIP；sysctl（如 `rmem`）用 initContainer/节点配置 | SIP 自描述地址，不能靠 Pod IP |
| K8s 媒体 | RTPengine **外置主机池**，或 DaemonSet + `hostNetwork` + 公网端口 1:1；勿用 ClusterIP 甩 RTP | 大段 UDP + 通话级粘滞，Pod 网不合适 |

```bash
openssl req -x509 -newkey rsa:2048 -nodes -keyout kamailio-key.pem \
  -out kamailio-cert.pem -days 365 -subj "/CN=gvos.local"
```

admin API 自带限流（`GVOS_RATE_BURST` / `GVOS_RATE_RPS`，0=关）；进一步收敛建议在 ingress 层做。

## 容量参考

下表「已实测」默认指 **信令+计费面、无真实 RTP、无录音 IO**（见 [实测基准](/product/benchmarks)）。满媒体 / 开录音须另验收，勿套用同一数字。

| 目标 | 形态建议 | 口径 |
|---|---|---|
| ≤ 100CPS / 2000 并发 | 单机 compose（云 4 核同机 loadgen 已测） | 信令+计费 · 无媒体 · 无录音负载 |
| 更高信令并发 / 集群 | 多副本 + Redis + Call-ID 粘性 LB | 同上；开发机阶梯曾到约 2 万线信令口径 |
| 满媒体并发 | 独立/专用 RTPengine + 端口池按 [容量估算](/guide/capacity-media-ports) | **另测**；默认单池约 7,500 通量级 |
| 开录音并发 | compose `profile: recording` 或生产录音管道 + 磁盘/OSS 预算 | **另测**；不可用 2000/2 万线外推 |
| 20 万注册 | regtable 具备该量级（ECS 实测 99.78%） | 注册面（非通话媒体） |

## 深入阅读

- [生产集群架构建议](/guide/cluster-architecture) —— compose-ha vs K8s 混合拓扑、粘性、反模式与上线清单
- [生产环境网络规划](/guide/network-planning) —— 内外网分区、坐席/Pipecat 落位与开墙原则
- [容量与媒体端口池](/guide/capacity-media-ports) —— 信令口径 vs 满媒体 7,500 通估算
- [Voice Agent 选型](/guide/voice-agents) —— Pipecat / LiveKit / FreeSWITCH
- [部署规划](https://github.com/gvos-io/gvos-core/blob/main/docs/deployment-plan.md) · [运维手册](https://github.com/gvos-io/gvos-core/blob/main/docs/operations-manual.md)
- [实测基准](/product/benchmarks.md) —— 各形态对应的实测数据
