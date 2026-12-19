# dsh-daydream-badge

聊天每轮回复底部、**记忆卡正下方**的一张窄卡：`conversation.chat.turnTail`，order 6
（记忆卡是 order 5，合在一个纵向列表里，所以卡一定贴着它下面）。

它只说进化（Evolution）**已经发生过**的事，不写任何东西、不跳转、不点击。

开发者模式关闭（`<html data-diva-developer-mode="off">`，缺省也按关闭）时，卡片不取
进化/人格接口、不渲染；打开后恢复。桌面/打印等没有 `documentElement` 的环境保持原样。见
[`docs/companion-developer-mode.md`](../../docs/companion-developer-mode.md)。

```
[白日梦] 2 候选待批
[白日梦] 已精炼 · 3 分钟前 +2 / -1
[白日梦] 无事可记 · 3 小时前          ← 只出现在被审的那一轮
```

**没有与这一轮（或这段会话）相关的事实时，整张卡不出现。**

## 状态与优先级

同一时刻只显示一条，自上而下取第一个成立的：

| 顺序 | 条件 | 文案 | 点击 |
| --- | --- | --- | --- |
| 1 | `GET /dsh-evolution/api/approvals` 的 `items` 里 `kind === 'skill'` 的数量 > 0 | `N 候选待批` | 不可点击；批准仍去「进化 → 审批」 |
| 2 | 门的最近判定**就是这一轮**的（`gate.lastSessionId` = 本会话且 `gate.lastTurn` = 本轮的轮次） | `<label> · <相对时间>`，`title` 带 `lastReason` | 不可点击 |
| 3 | 本会话有 refinement，且它比门的最近判定更新 | `已精炼 · <相对时间>`，`applied`/`rejected` 非零时附 `+a / -r` | 不可点击 |
| 4 | 以上都不成立 | **不显示卡片** | — |

门的 outcome 与文案：`approved` → 已产出；`declined` → 无事可记；`assessed` → 已评估；
`failed` → 失败；`staged` → 已生成候选；`deferred` → 已延后。旧代码只在 `rejected`
时说话，而 continual-harness 记的是 `declined`，所以那一支从未显示过；v0.3.0 修正。

**判定属于「某一轮」，不属于「当前时刻」**（v0.4.0 起）。harness 在每行审查记录里写 `turn`
（`turn/end` 报出的绝对轮次），进化接口透出 `gate.lastSessionId` / `gate.lastTurn`，卡片只在
那一轮下面说话。v0.3.0 把「最新判定」挂在每一轮下面，于是一次失败会在之后每一轮被重复读成
「这一轮失败了」——判定只要不是这一轮的，就不该在这里出现。旧记录没有 `turn`（字段出现前写的），
一律不归到任何一轮。

候选待批仍然常驻（它是需要人处理的待办，不属于某一轮）；本会话的 refinement 仍作为这段会话的状态保留。

## 数据来源

同源、只读，不需要额外鉴权；两个接口都属于 `dsh-evolution`，本插件不新增路由。

| 数据 | 接口 | 用到的字段 |
| --- | --- | --- |
| 门（gate）与精炼历史 | `GET /dsh-evolution/api/daydream` | `gate.{lastVerdict,lastAt,lastReason,lastSessionId,lastTurn}`、`refinements[].{sessionKey,committedAt,applied,rejected,summary}` |
| 待批候选 | `GET /dsh-evolution/api/approvals` | `items[]` 里 `kind === 'skill'` 的条数 |

- 两次读取并发进行，任一次失败就整张卡不显示（静默，不报错）。
- 所有挂载中的轮次尾部共享一份 3 秒缓存，同一路径的并发读取会加入已在途的请求，
  所以一轮结束不会各自打一次接口；失败不缓存，下一次挂载重试。
- 进化插件缺失、还没起来，或运行的是还没有 `lastTurn` 字段的旧宿主时，判定那一支不显示——
  宁可安静，也不把旧判定冒充成本轮的消息。

## 样式

和记忆卡同一套 token，比它矮一行：

- 12px 圆角、`--dsw-alias-border-l2` 1px 描边、品牌色 4% 掺底的纸面（深色主题 9%）；
- 13px 正文（`--dsh-content-font-size-secondary`），`[白日梦]` 胶囊与记忆卡的房间
  pill 同规格（14% 品牌底、11.5px、600）；
- 状态只通过 `data-daydream-badge` 暴露（`candidates` / `refined` / `gate`）。

没有内联样式对象：样式是一张按 id 安装一次的样式表（`dsh-daydream-badge-css`），
随插件 fiber 一起移除。

## 安装 / 卸载

本插件是主仓插件，注册走 `componentPackages()`（`npm run setup:components`）：

```sh
npm run stop
npm run setup:user-plugins     # 先清掉旧 user-plugins/daydream-badge 的残留 link
npm run setup:components       # 再登记 plugins/dsh-daydream-badge
npm start
```

顺序很重要：旧实现从 `user-plugins/` 退役后，profile 里仍留着指向已消失目录的
`dsh-daydream-badge` link，`setup:components` 会把它当成「同名但指向别处」而拒绝；
`setup:user-plugins` 负责清理这条残留。

纯客户端改动：改完 **Ctrl+F5** 即可（客户端模块由 profile roster 在页面加载时拉取）。

卸载：`npm run stop && npm run setup:components` 不再包含它（或
`dsh plugin --profile superagent-local remove dsh-daydream-badge`）。

## 边界

- 只读装饰件：没有批准/拒绝动作，也不显示全局待批总数以外的审批信息。
- 替代已退役的 `user-plugins/daydream-badge`（读的是旧窗口引擎的 `/daydream` 语义）。
