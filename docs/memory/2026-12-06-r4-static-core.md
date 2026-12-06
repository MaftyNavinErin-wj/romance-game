# 2026-12-06 第四轮核心静态复核

以集成树 `b586260` 为准。审查存读档、旬末弹窗与承诺队列、AI 指令分派和可由 AI 自动选择的事件。下列浏览器探针独立于全套动态覆盖，产品代码未改。

## 已复现

- **AI 调粮接受非数值数量，破坏两城存粮。** 214 选魏后的浏览器中调用正常 AI 分派器 `executeClaudeActions('shu', [{type:'transfer_food', from:'chengdu', to:'hanzhong', amount:'invalid'}])`。成都／汉中库存从 `1602/724` 变为 `NaN/NaN`，分派器报告执行成功 1 条，调用 `_serializeG()` 后两城库存均写成 `null`。`src/chains/economy.js:1817` 检查同属，但 `Math.min` 把非数值字符串变为 `NaN`；原来的 `amount < 500` 比较不会拒绝它。`src/core/claude_ai.js:1448` 校验动作类型存在，未验证数值字段。探针直接通过分派器注入一条格式错误的模型动作。上游提示当前不要求 `amount`，本探针未联通真实模型。

## 静态待验证

- **通使情报在弹窗前出队。** `src/core/tick.js:749-757` 先从 `G._pendingEnvoyIntel` 摘除第一条到期情报，再把详情捕获进 800ms 定时器。该笔情报在这段窗口内不在待办队列，也没有已打开/已排程的通使槽位随 `src/core/persist.js:55-81` 保存。定时器也没有同文件求和、附庸的实例比对保护。预期可分别检查窗口内真实存档回读、切局是否仍显旧情报。尚未验证玩家能否稳定赶在这 800ms 内完成对应操作。
- **AI 事件同批候选在执行前没有复查全局一次性标记。** `src/chains/event.js:363-419` 先集中扫描各势力，再执行 AI 候选。每次执行写事件／类别冷却和 `oneTime` 标记，但后续同批候选不重检。唯一明确的非玩家专属一次性事件 `quanjin_biao`（`src/data/events.js:2021`）；214 南蛮开局把魏、蜀、吴天命抬到 45 的扫描探针只找到魏一个满足条件，观察到一次结算。因此保留为待验证，未当缺陷定案。
- **排序表有未分派动作。** `accept_peace`、`reject_peace`、`add_squad`、`event_choice`、`court_choice` 出现在 `src/core/claude_ai.js:1457-1462` 的排序配置，未在 `_execOneAction` 声明 case，也未检出当前提示文案明确承诺这些动作。暂按未启用的动作名记录。

## 复核过的函数族和边界

- **持久化。** `_serializeG` 保存局状态、Set、决策元数据，`_deserializeG` 恢复剧本、武将映射、各势力科技与能力、县模板和忠诚、部曲类型、寿限、统计截断，清旬级缓存。追到事件恢复的 `_restoreSavedEvent`，核对城市／部队引用重连、武将与野将重取、普通事件与系统通知分路、活跃事件和队列弹出。战前确认和未发经验的战报在 `project_romance_v181.html:1569-1580` 槽位保存入口明确阻止，读档清空对应战斗瞬态。未另跑装载破损 JSON 或所有跨版本迁移组合。
- **旬推进。** 读 `runRebelAI`、`runAI` 的行动、`nextTurn` 的决策阻挡、事件后承诺、战斗结算、外交及通使优先、`fastForwardTurns`、统计快照。追踪了求和／附庸由 pending 转 active，临时对话延迟回调按实例校验，朝议沿前序弹窗续接。已修 AI 串局专项未重复。
- **承诺。** 复核 `checkEventPromises`、`_makePromiseReminder`、`_restorePromiseReminder`、`_restoreRiotNotice`。读档通知只恢复文本和方法，豪族暴动城防／民心／人口／县支持只由到期惩罚写。正常玩法提醒按类型、期限、城池入队，旧通知按可确认的名称回找。未重新动态覆盖所有 B、C、G 承诺的交叉期限。
- **AI 指令。** 读 `executeClaudeActions` 的排序、过滤和异常继续，以及 `_execOneAction` 的交接目标。抽查经济侧赋税／徭役／调粮／补给和军事侧移动／围攻取消／扎营／伏击／补员／裁军的写口、所有权与资源检查。人员、主动外交及计谋只核对分派映射和排序阶段，未逐条跑动作与实际写入。
- **事件数据。** 核对非 `playerOnly` 的旱灾、瘟疫、洪灾、马贩、劝进表、还政和水淹选择器、费用门槛、事件效果或关联条件。玩家专属事件仅沿快进的 `_autoResolvePlayerEvent` 确认其也会执行各自 `aiChoose`，未声称这些回调全数覆盖。
