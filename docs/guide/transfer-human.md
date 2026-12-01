# 转人工（REFER）

AI 或 IVR 判定需要人工后，通过 **SIP REFER**（盲转）或 **attended transfer（Replaces）** 把通话接到坐席。钱面仍在 gv-core：通常 **第一段 AI 腿结束出 CDR，第二段人工腿新开计费**。

> 状态：平台 DID / 边缘 loose_route 已具备；Pipecat / LiveKit 侧转接属 Phase 3 集成项——本页给出目标语义与落地清单，避免各端各写一套。

## 适用路径

| 来源 | 原语 | 对端要求 |
|---|---|---|
| **Pipecat** | `sip_refer` / `sip_attended_transfer` | 边缘 Kamailio REFER-capable（文档点名支持） |
| **LiveKit** | `transfer_sip_participant`（冷转 = REFER） | REFER 打向 gvos↔livekit-sip 腿 |
| **FreeSWITCH** | transfer / bridge / attend_transfer | FS 作 B2BUA 时在 Trust 内完成，出站仍经边缘 |

不要用 Pipecat 的 `sip_call_transfer`（Daily 云专属，SIPTransport 上报错）。

## 目标信令流（冷转）

```
主叫 ──已接通──► [Kamailio+RTPengine] ──► AI（Pipecat / LiveKit）
                                              │
                                              │ REFER Refer-To: <坐席DID或分机>
                                              ▼
                                         边缘 loose_route
                                              │
                         ┌────────────────────┴────────────────────┐
                         ▼                                         ▼
                   通知主叫侧替换目标                         INVITE 坐席
                         │                                         │
                         └──────── 坐席 200 后媒体重锚定 ──────────┘
```

要点：

1. REFER 落在 **gvos 边缘 dialog**，不要指望运营商直接吃 AI 的 REFER
2. 坐席目标优先走 [DID 呼入口径](/guide/did-inbound) 或已注册分机 `lookup(location)`
3. 媒体经 RTPengine **重协商 / 重锚定**（转接后必须验证双向 RTP）

## 计费与话单语义

| 段 | 建议 |
|---|---|
| AI 段 | 原 Call-ID 在转接完成或 BYE 时结算；`close_reason` / 释放原因预留 `transferred` 锚点 |
| 人工段 | **新 Call-ID、新 BILL_LOCK**；账户按坐席侧业务规则（常为同一租户或技能组账户） |
| 关联 | 两段 CDR 用业务字段关联（如 `related_call_id` / 主叫+时间窗）——字段定稿属开放项 O3 |

验收：两段时长分列、账本可逐段对账、无双扣。

## 前置条件清单

- [ ] 坐席 DID 或分机可被路由（DID 表或 REGISTER）
- [ ] 运营商 / 主叫腿支持 REFER 或边缘代为完成替换（视对接方式）
- [ ] RTPengine 在 re-INVITE 路径上正确 `rtpengine_manage`
- [ ] AI worker 只向 **边缘 Contact** 发 REFER，不直指坐席公网地址
- [ ] 转接失败有回落（继续 AI / 放音 / 挂断）与 CDR 失败码

## Pipecat 实操要点

1. pipeline 判定转人工 → 调 `sip_refer(target_uri)`
2. `target_uri` 使用平台可达的坐席 DID（如 `sip:8621...@<edge-domain>`）
3. 成功后结束本 worker 通话生命周期（一实例一通话模型）
4. 不要在 worker 内自己再起第二条出站去「双挂」坐席——交给边缘

详见 [Pipecat 集成](/guide/pipecat)。

## LiveKit 实操要点

1. 冷转：`transfer_sip_participant` → livekit-sip 对 gvos 腿发 REFER
2. warm/bridge（先咨询再拼接）涉及房间多方，单独设计，勿与冷转混用验收口径
3. 录音权威仍在 **rtpengine fork 的 SIP 腿**；房间 Egress 只作补充

详见 [LiveKit 集成](/guide/livekit)。

## 失败与边界

| 情况 | 预期 |
|---|---|
| 坐席未注册 / DID 未开 | REFER 失败或后续 INVITE 404/480；AI 段按失败策略收尾 |
| 媒体重锚定失败 | 有声信令无媒体——必须进转接 e2e 用例 |
| 班长强插 / 三方 | 超出 REFER 冷转范围 → 评估 [FreeSWITCH](/guide/freeswitch) |
| 网页坐席同房 | 优先 LiveKit 房间加人，而非 SIP REFER 到浏览器 |

## 验证批次（建议）

1. SIPp/主叫 ↔ Pipecat → REFER → 坐席，双向 RTP + 两段 CDR
2. 同上经 LiveKit 冷转
3. 坐席拒接 / 超时回落
4. 转接瞬间 teardown（余额耗尽）不双扣

## 深入阅读

- [Pipecat 规划 §转人工](https://github.com/gvos-io/gvos-core/blob/main/docs/pipecat-integration-plan.md)
- [LiveKit 规划 §转人工](https://github.com/gvos-io/gvos-core/blob/main/docs/livekit-integration-plan.md)
- [DID 呼入口径](/guide/did-inbound)
