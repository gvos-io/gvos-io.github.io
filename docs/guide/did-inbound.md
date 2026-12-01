# DID 呼入口径

运营商 trunk 呼入时，**计费锁在 DID 归属租户账户（被叫方）**，而不是运营商主叫 MSISDN。本能力已实现并 e2e 验证；Pipecat / LiveKit 呼入共用同一套口径。

## 一页结论

1. 边缘按 `$rU`（被叫 DID）查表，命中后跳过 Digest（trunk 无凭据）
2. `direction=inbound` 注入 BILL_LOCK；控制面用 `did.account_id` 锁账
3. 费率按 **DID 号码**在归属账户的 rate_group 上最长匹配
4. 目的地类型决定二段腿：`user` / `external` / `media_agent`（AI 预留）
5. CDR 落 `direction='in'` 与 `gateway_id`（external 时）

## 数据模型

`dids` 表关键字段：

| 字段 | 含义 |
|---|---|
| `did_number` | 唯一 DID |
| `account_id` | 归属租户账户（计费主体） |
| `destination_type` | `user` \| `external` \| `media_agent` |
| `destination` | 注册用户、外呼号码、或 agent 标识 |
| `enabled` | 启停 |

管理 API：`POST/GET/DELETE /v1/admin/dids`；边缘经 NATS `DID_SYNC` + HTTP `did-snapshot` 双通道同步。

## 边缘流水线

```
INVITE
  → IPALLOW_CHECK（运营商 CIDR）
  → 黑名单（DID 作 dest）
  → DID_INBOUND：$rU 命中 did:bind:<number>
       → 跳过 AUTH_CACHE
  → BILL_LOCK（body 含 direction:"inbound"）
  → 按应答分支：
       destination_type=user     → lookup("location")
       destination_type=external → $du = 预选 gw_id（per-destination LCR）
       其余                      → GW_DISPATCH 兜底
```

未登记 DID → **404**（号码未开，不是 403）。归属账户已删 → 404。

## 计费与风控口径

| 项 | 呼入行为 |
|---|---|
| 锁账账户 | `did.account_id`，忽略 `$fU` |
| 费率键 | `rates.Lookup(did_number)` |
| 黑白名单 | 主叫 = src；DID = dest；external 二段腿再过 dest |
| CDR | `direction='in'`；external 带 `gateway_id` |
| 呼出对比 | 默认 `direction='out'`，Digest 主叫账户 |

「呼入费率组」= 给该账户配专用 rate_group，**无需新 schema**。

## destination_type 怎么选

| 类型 | 二段腿 | 状态 |
|---|---|---|
| **user** | 注册坐席 / 分机 | ✅ e2e |
| **external** | 改写被叫后出到指定网关（含回呼 / 外线） | ✅ e2e |
| **media_agent** | AI voice-agent 预留口 | 当前命中 **501**；Pipecat 挂接落地后改为媒体面接续，计费面零改 |

把 Pipecat / LiveKit 当「external 网关目的地」时：DID → `external` + 控制面 `gw_id` 指到 agent / livekit-sip 网关行。详见 [Pipecat](/guide/pipecat) · [LiveKit](/guide/livekit)。

## 运营配置步骤

1. 确保运营商信令 IP 在 ipallow
2. 为租户账户准备呼入费率（或专用 rate_group）
3. `POST /v1/admin/dids` 登记号码、归属账户、目的地
4. `user` 型：确认分机已 REGISTER；`external`：确认网关与被叫前缀可达
5. 用无 Digest 的 trunk INVITE 打 DID，核对 CDR `direction=in` 与账本

概念示例：

```json
POST /v1/admin/dids
{
  "did_number": "8621088001234",
  "account_id": "<tenant-account-uuid>",
  "destination_type": "external",
  "destination": "13800138000",
  "enabled": true
}
```

## 多 trunk 注意

DID 路由本身不区分「哪条 trunk」——信任靠 **ipallow CIDR**。多运营商时让各 trunk 的 DID 号段不重叠，或按 CIDR 收紧准入。

## 与转人工的关系

AI 腿转坐席时，REFER 目标通常是坐席 DID 或分机；接住侧仍走本页的 DID / location 逻辑。见 [转人工（REFER）](/guide/transfer-human)。

## 深入阅读

- [设计全文与 e2e 记录](https://github.com/gvos-io/gvos-core/blob/main/docs/did-inbound-design.md)
- [多 Trunk 与 ipallow](/guide/ipallow-multi-trunk)
- [开墙端口清单](/guide/firewall-ports)
- [生产环境网络规划](/guide/network-planning)
