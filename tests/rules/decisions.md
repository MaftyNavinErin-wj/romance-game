# 待处理选择与战报体检

本次基准为 `debug/all` 的 `4558b44`。沿产生、排队或展示、保存或拦截、读回、旬推进和结算检查。分母为 10 类未完成流程，逐类至少有一条自动化用例，覆盖深度见下。战报单计一类，因为关闭才发放战斗经验。通使归来情报另核对代码，其「知悉」只关闭情报，没有待结算的选项。

| # | 流程与玩家入口 | 状态写入、读回、旬推进及结算 | 自动化证据与欠缺 |
|---|---|---|---|
| 1 | 事件。推进一旬后选择事件选项 | `src/chains/event.js:370–508` 构造事件并排入 `G._eventQueue`，出队后 `src/render/modals.js:243` 设置 `G._pendingEvent`。合法选项写效果、冷却和一次性标记，再清活动项、接续队首。`src/core/tick.js:296–300` 在推进前挡活动项并尝试弹出队首。`src/core/persist.js:81–107,303–311` 接回事件定义和现局引用 | `pending_event_save.js` 的 3 个存档状态均通过，包括 214 魏小沛 +500 金、豪族 +8，再建铜雀台 -800 金，第 2→3 旬。`visual_event_queue.js` 的慢点、快速推进、快进抢点三个时序和干净快进控制均通过。事件矩阵另计，具体见后 |
| 2 | 拜将大典后续。在大典事件选「册封」，再勾选五人 | `src/data/events.js:875–924` 分暂缓、交互册封、快进自动选五人。交互候选、勾选留在 `src/render/ceremonies.js:30–80` 的 DOM；父事件确认即清 `G._pendingEvent`。五人确认后 `src/chains/general.js:2350–2363` 写已册封标记、忠诚、经验、军队士气；读档未恢复册封选择，推进入口没有册封闸门 | `decisions.cjs` 的 190 曹操自然生成样本确认为绿；同旬键盘、受控存档读回为红。未重跑吴、魏、蜀受封标题各自的完整流程，未压测隐藏窗残留的旧回调 |
| 3 | AI 求和。收函后点接受或拒绝 | `src/chains/diplomacy.js:798–829` 决定是否发函、花 1000 金并写 `_pendingPeaceOffer`，同旬已有请求时跳过。`src/core/tick.js:697–705` 将它移入 `_activePeaceOffer`，再延时展示；活动项挡旬。两个状态随存档 `__meta` 写回。接受写双向停战和冷却，拒绝回补 700 金并扣 5 友好；`closeModal()` 清活动项 | `peace_court_save.js` 通过，214 魏在弹窗显示前存档，冷读分别接受与拒绝。接受双方中立 45、冷却 15；拒绝吴金 7793→8493，魏对吴 44.85→39.85。未测战报同时排队时仍在 `_pendingPeaceOffer` 的快照，未定性点击通用窗口关闭键的结算语义 |
| 4 | AI 称臣。点纳为附庸或拒绝 | `src/chains/diplomacy.js:777–793` 产出 `_pendingVassalOffer`，`src/core/tick.js:709–717` 移到 `_activeVassalOffer` 再延时展示并挡旬。两者保存到 `__meta`。`src/render/diplo_modals.js:278–305` 按钮先用活动请求身份闸门与移除回调防重复，再关闭、接受或拒绝 | `vassal_offer.js` 4 个路径均通过：无存档接受／拒绝，弹窗前存档接受，弹窗出现后存档拒绝。接受双向附庸、友好 69.9、冷却 10；拒绝双向仍中立、友好 49.9。未测多个 AI 同旬称臣、同时待办求和、`aiForced` 的「知晓」 |
| 5 | 朝议。季度首旬选足提案再点批准 | `src/core/tick.js:583` 触发提案。`src/render/diplo_modals.js:144–187` 设 `window._pendingCourtCouncil`、移到 `_activeCourtCouncil` 后延时开窗；活动项挡旬。`__meta` 记录排队与活动对象及当前勾选索引；确认足数写 `G.courtDecrees`、清活动、关窗；快进自动选 | `peace_court_save.js` 验到求和后恢复四项提案、在朝议中另存，冷读保留 1/2，批准两项后晋到第 11 旬。未穷举四选二的组合或未达正式批准的过时回调 |
| 6 | 围城到达。部队到敌城附近，选择直接攻城或围而不攻 | 即时路 `project_romance_v181.html:1225–1235,1431–1435`，跨旬路 `src/chains/military.js:3226–3244`，均写 `_pendingSiegeArrival`。`src/chains/military.js:5689–5762` 开窗即清标记，把目标和部队写进 `#siegeArrivalModal._ctx`，此临时字段没有进存档或挡旬。`src/render/battle_anim.js:2618–2651` 先移除窗再攻城出战报或留在围城 | `decisions.cjs` 经受控上庸一步即时行军，转围城并显示双按钮。受控调用存档入口后冷读，部队仍围城，两按钮消失。未走地图双点自然路径、跨旬到达、两个结算选项、真实点击存档面板 |
| 7 | 战前确认。部队接敌，选择迎战、撤退或该战型的专属动作 | 多路产生 `_pendingBattleConfirms`。`src/render/battle_modals.js:952–1017` 移到 `_currentBattleConfirm` 并分派营寨进攻、伏击、攻/守城确认或出城迎击等普通布局。确认或撤退读取后清当前项。`project_romance_v181.html:1565–1576` 同时拦排队、活动确认，`src/core/persist.js:183–187` 冷读清临时队列。`nextTurn()` 没有确认闸门 | `battle_confirm_save.js` 受控野战迎战与撤退验证均通过；`decisions.cjs` 受控创建野战确认后实际键盘推进为红。未测战型分支逐个挡旬、两场确认同时等待、按钮时序重入 |
| 8 | 战报。结算后关闭报告领取经验 | `src/chains/military.js:5618–5620` 的 `_battleReports`、`_currentBattleReport`，`src/render/battle_modals.js:1413–1435,1843–1859` 取出报告，关闭时发本条经验、清当前项，再接战报、占城或俘虏。待展示和已展示均被存档闸门拦住。快进 `src/core/tick.js:659–665` 自动发经验、需要时安民 | `battle_confirm_save.js` 通过，样本为一个野战报告的待展示、已展示和关闭后可存档。未实测经验数值、战报窗口键盘挡旬、多报告经验只发一次 |
| 9 | 占城处置。占城战报关闭后选择安民、劫掠或屠城 | `src/render/battle_modals.js:1843–1856` 将攻城报告的城市推入 `G._pendingSiegeAftermath`。`src/core/tick.js:305–308` 在推进前弹出队首并停旬。`src/core/persist.js:118–120` 兼容旧单城字符串，`src/render/diplo_modals.js:157–170,227–231` 冷读续办。`src/chains/gentry.js:695–705` 只允许处置队首，出队后结算 | `siege_aftermath_save.js` 对 214 魏上庸 3/3 选项验证读回、快进挡旬、实际效果和旧按钮重复提交；各选择后可继续推进。同页换普通存档无旧窗残留。未叠加两个待处置城市、俘虏和外交同时到达 |
| 10 | 俘虏处置。战报或占城选择结束后劝降、释放或处决 | `src/chains/military.js:5178,6013` 收集野战及攻城俘虏；`src/chains/general.js:2322–2338` 把玩家的待办推入 `G._pendingPrisoners`。全 `G` 存档保留队列，但读档续办路径未调用 `showNextPrisonerModal()`，推进入口也没检查该队列。`src/render/battle_modals.js:1855–1859,1862–1866,1940–1978` 展示队首，按动作出队，在世界状态结算后递交下一人 | `decisions.cjs` 从受控排入 214 魏所俘赵云和战报尾端入口开始。原页可点击释放清队列，冷读队列仍有赵云却没有处置窗可点；处置窗内真实键盘推进为红。未重跑实战随机俘获、劝降成功/失败、处决、两个俘虏连办与俘虏快进处置策略 |

## 红项与触达方式

| 断言 | 操作与实值 |
|---|---|
| 册封窗口期间留在原旬 | 正常开 190 曹操，点推进一旬、第 2 旬拜将大典、册封五大将军，勾夏侯惇。浏览器焦点从该勾选框按 23 次 `Shift+Tab` 到「推进一旬」，按 `Enter`，第 2→3 旬 |
| 若册封中可以存档，读回可继续原班候选 | 同上勾夏侯惇，受控调用存档面板最终使用的 `saveToSlot(1)`，成功写槽。关闭页面后经标题读取第 1 槽，仍第 2 旬，但没有册封选择窗和勾选人选 |
| 俘虏处置窗期间留在原旬 | 214 魏，受控调用俘虏排队和战报尾端回调，等待赵云处置窗。浏览器焦点由 `BODY` 按 23 次 `Shift+Tab` 到「推进一旬」，按 `Enter`，第 1→2 旬 |
| 俘虏队列冷读后可点击释放 | 受控排入赵云，在关闭战报后、安排俘虏窗弹出的 200 毫秒间隙冻结页面时钟，点击「存档/读档」→ 第 2 槽 →「保存至此槽位」。原页计时恢复后可点击释放，队列变空。标题冷读保存的槽，原队列仍有赵云，但处置窗没有出现 |
| 战前确认窗期间留在原旬 | 214 魏，受控组装己敌初始部队并展示野战确认。从 `BODY` 按 24 次 `Shift+Tab` 到「推进一旬」，按 `Enter`，第 1→2 旬 |
| 若围城到达时可以存档，读回可继续选攻或围 | 214 魏把一支部队放到上庸城外陆格，运行正常即时行军结算入口，先看到「直接攻城」「围而不攻」。受控调用 `saveToSlot(3)` 成功，关闭页面后经标题读取第 3 槽，部队仍围上庸，攻围选择消失 |

键盘用例由 Chromium 发送真实按键，按 DOM 顺序导航焦点。册封、围城到达显示时的原生保存槽操作受各自全屏层覆盖，本轮针对底层槽位接口取证；俘虏存档覆盖的是弹窗出现前的交接间隙。两种接口都走真实存储，冷读都点标题界面的读档按钮和对应槽位。

## 补充静态边界与重跑

- 同旬多个待办的交界还需核对。普通推进尾端优先围城到达，再排战前确认或战报，再检查求和、附庸、朝议。当求和和附庸同旬待办时，关闭当前通用外交窗只检查朝议，`_pendingVassalOffer` 仍等后续旬末调度。`_pendingVassalOffer` 当前是单槽且写入时无同旬占位守卫。此次静态记录待复现。
- 通使归来情报由「外交 → 计谋 → 通使」成功后写 `G._pendingEnvoyIntel`。`src/chains/diplomacy.js:1128–1162` 当场算结果，`src/core/tick.js:725–735` 次旬取一条，`src/render/modals.js:362` 展示纯阅读情报。待归来列表随 `G` 持久化，排定展示后的正文只在延时回调中。此次未跑通使情报读档、快进或同旬弹窗层叠。
- 事件矩阵通过 27/27 个 `playerOnly` 定义的触发／阻断、排队展示和任选一项的结算。共展示 73 个选项，手选 27 个。自然玩家路径 `player_event_paths.js` 亦通过，覆盖 190 曹操和 214 蜀各 1 次普通手选及 1 次 10 旬快进。每类的其余选项、其他势力和随机分支未穷举。
- 既有无头 Chrome 回归运行命令为 `node tests/pending_event_save.js`、`node tests/visual_event_queue.js`、`node tests/peace_court_save.js`、`node tests/vassal_offer.js`、`node tests/battle_confirm_save.js`、`node tests/siege_aftermath_save.js`、`node tests/player_event_paths.js` 与 `node tests/player_event_matrix.js`。
- 新增断言运行 `node --test tests/rules/decisions.cjs`。键盘专跑 `node --test --test-name-pattern='键盘' tests/rules/decisions.cjs`。
