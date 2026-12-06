# 事件、推进与存读档体检

基准 `03c4a67`。本轮补查事件矩阵未实点的「举孝廉 → 驳回」，以及准奏后由下次正常推进兑现的在野人数和存档连续性。已有证据来自 `tests/rules/decisions.md`、`tests/player_event_matrix.js` 及桌面 `docs/memory/2026-12-06-runtime-audit-inventory.md`。下表只将本轮带断言的路径标作本轮实测。

复跑（本工作树根）`node tests/audit/full/events.cjs`。需要项目使用的 Playwright Core 与 Chrome。三组均通过，页面无未处理异常。

## 已实测

标题 → 新游戏 → 214 → 魏。初始魏满足原条件，17 位非君主士族，司马懿领衔。只对原 `condition` 固定两个取值，0.080 返回 false、0.079 返回候选；将原定义、候选加入真实队列并走 `_popEventQueue`。夹具压住其他事件，调整在野池刷新计时为下一旬到期，推进时固定随机值 0.95。弹窗选项、存档、关页经标题读档和推进均走浏览器按钮。没有验证自然对局连续抽中此事件、正常等待整个刷新间隔或再下一次刷新。

| 对照 | 弹窗预告 | 手点同旬实结 | 推进一旬实结 |
|---|---|---|---|
| ② 驳回 | 士族派系 -2，权柄向集权 | 17 位士族各 0→-2，权柄 20→21，无待兑现名额 | 第 2 旬刷新为 5 人 |
| ① 准奏恢复 | 下次在野刷新 +2 人，士族派系 +3，权柄向共治 | 17 位士族各 0→3，权柄 20→18，记待兑现名额 2；原池仍 5 人 | 第 2 旬刷新为 7 人，待兑现名额清空 |
| ① 准奏恢复后保存槽 1、关页、从标题读回 | 同上 | 读回仍第 1 旬，快照与保存前一致，含派系、权柄、在野池、待兑现名额和冷却 | 第 2 旬刷新为 7 人，待兑现名额清空 |

三组菜单均在原旬关闭，事件/类别冷却写 18/3，推进后递减为 17/2。代码写点为 `src/data/events.js:2226–2282` 的 `G._juxiaolianBonus`、`G.genFactionMod` 与权柄，`src/chains/event.js:475` 的结算和冷却，`src/core/tick.js:585` 调用 `src/chains/general.js:891–909` 消费名额并写共享在野池，`src/core/persist.js:55,107` 保存和恢复状态。本组选项没有新增缺陷。

## 文件及玩家路径

| 文件及函数族／回调 | 当前玩家路径和状态边界 | 验证与未覆盖 |
|---|---|---|
| `src/chains/event.js:151–294` 叛乱检查、小叛乱、大叛乱 | 推进 → 低豪族支持等条件 → 城池、驻军、势力和通知变化 | 本轮静态。规模边界、所有权、同旬接战及读档未实测 |
| `src/chains/event.js:295–352` 冷却与疫病传播 | 推进递减事件及类别冷却；疫病跨城市传播和损失 | 实测举孝廉冷却 18/3→17/2；到零重开、疫情及季节边界未测 |
| `src/chains/event.js:353–474` 扫描、AI、快进、校验及取队首 | 按条件和优先级组成事件；手动排队、快进与 AI 自动结算；拒收已失效对象 | 实测真实出队展示举孝廉；已有矩阵及队列测试。未追加自然扫描、快进与 AI 策略、失效人物/城/单位的组合 |
| `src/chains/event.js:475` 玩家结算与续队回调 | 点击事件选项 → effect → 冷却、一次性标记、日志、清窗 → 延时续队 | 实测两选项、清弹窗、冷却和原旬不变；此前队列测试覆盖抢点；未补非法索引、全禁用及世态已改后结算 |
| `src/data/events.js:23–164` 灾害三项 `drought`、`plague`、`flood` 的条件、叙事、选项效果及 AI 回调 | 旬推进 → 灾害弹窗或 AI 自动处置 → 作物、城库、人口、疫病等 | 非 playerOnly，未计入 27 项矩阵，未追加实点 |
| `src/data/events.js:166–482,1711–1834,1934–2017` 人事七项 `gen_restless`、`gen_conflict`、`gen_overpowered`、`gen_referral`、`warrior_rivalry`、`defector_test`、`reckless_trouble` | 事件处理闲将、冲突、功高、引荐、争雄、降将试探、莽将 | 矩阵每定义已点一项，本轮未补其余人事选择 |
| `src/data/events.js:483–874` 士族四项 `gentry_offer`、`gentry_pressure`、`humble_complaint`、`gentry_unrest` | 事件处置士族、寒门、郡县不满 | 有矩阵；封顶逐分支与后续派系、叛乱影响未在本轮测 |
| `src/data/events.js:875–1047,2018–2161` 剧情五项 `general_ceremony`、`bronze_tower`、`chu_shi_biao`、`quanjin_biao`、`return_emperor` | 拜将、铜雀台、出师、劝进、还帝 | 前三项有矩阵；册封待办已有证据，后两项、二次选择及自动结算未补 |
| `src/data/events.js:1048–1259` 军情四项 `scout_report`、`lure_ambush`、`supply_crisis`、`enemy_starving` | 部队探索、设伏、断补给、敌军断粮 → 相应手选 | 有矩阵；关联单位消失、同旬重复与后续触发未补 |
| `src/data/events.js:1260–1486,1835–1933` 外交四项 `envoy_visit`、`distant_alliance`、`three_kingdoms_settled`、`propaganda_war` | 来使、远交、三国鼎立、宣传战 → 友好、城/派系或价值观效果 | 有矩阵；玩家其余选项、触发后外交关系突变、下一旬持续量未补 |
| `src/data/events.js:1487–1710,2162–2285` 日常六项 `scholar_visit`、`refugee_influx`、`harvest_bounty`、`horse_trader`、`anti_corruption`、`juxiaolian` | 讲学、流民、军粮丰收、马商、吏治及举孝廉 | 举孝廉双方选项和刷新实测，其余日常沿用已有矩阵（马商除外）；未测其余选项、AI 及容量不足时的刷新 |
| `src/data/events.js:2286–末尾` 军事 `flood_siege` | 围城时水攻相关事件，可由玩家或 AI 处理 | 本轮未测；常规围城回归不能代替此定义 |
| `src/core/tick.js:112,178` `runRebelAI`、`runAI` | 推进，AI 势力/叛军出手、调整地图及资源 | 伴随推进；没有对叛军或逐 AI 行为断言 |
| `src/core/tick.js:296` `nextTurn` | 推进闸门 → 旬/季资金粮草等过程 → 事件、AI、外交、统计、地图刷新 | 实测第 1→2 旬，举孝廉冷却和在野刷新。历史有待办/战报样本；未测试所有结算排序、季年边界、190 同操作 |
| `src/core/tick.js:744,793` `fastForwardTurns`、`pushStatsSnapshot` | 统计页快进、停止及历史图表 | 既有序列和事件快进样本；本轮未点或独立核对统计字段 |
| `src/core/persist.js:55,82,107` 序列化、事件定义回接、反序列化及迁移 | 槽位保存 → 读回场景、各类运行状态及未完成选择 | 实测已结算举孝廉待兑现状态冷读；此前有未结算事件快照。未补各旧版本兼容、跨剧本旧档、外部损坏数据、并发 |
| `src/render/modals.js:40–241,273–361` 通用窗、官职窗、转义、太守预告、任免确认、军师 | 官职或城池入口 → 选将/预告/确认；通用关闭分派 | 本轮静态；已有任官回归，未补特殊文字、确认与取消的各入口 |
| `src/render/modals.js:243–272,362–末尾` 事件选项及使者情报 | 原事件叙述、选项说明及禁用态；外交情报知悉 | 实测弹窗说明与真实按钮结算；通使归来只读窗及禁用态未补 |
| `src/render/boot_screens.js:49–212,891–957` 标题、槽位可用性、退回菜单、剧本与势力卡 | 新游戏 → 剧本 → 势力 → 登地图；标题读档会读取槽位状态 | 实点 214 魏和标题读档；未补退出、返回标题、190 势力卡及无档/坏档 |
| `src/render/boot_screens.js:213–890` 帮助页数据、`showTabHelp`、教程翻页与高亮定位 | 标签问号展开帮助；首次进图引导、跳过与手动呼出 | 本轮只实点教程跳过；未校对全部说明、移动端定位 |
| `src/render/boot_screens.js:961–1124` 槽位列表、选择、按钮状态、保存、加载、删除 | 页头存档→选槽→保存；标题加载→选槽→读回 | 实点第 1 槽和冷读；未补删除、覆盖、满槽与坏档 |
| `src/render/boot_screens.js:1133–末尾` 胜负页面、行动名解析、API 配置/切换及连接回调 | 胜负页返回；规则 AI／Claude AI 开关及配置、连接测试 | 本轮未触发或访问外部 AI 服务 |
| `project_romance_v181.html:589–804,1625–末尾` 静态按钮和窗口容器 | 页头、推进与存档、标签、地图、官职/战斗/人物窗、键鼠入口 | 实点推进及存读（存档通过按钮 Enter）；其他入口、响应式及无障碍未补 |
| `project_romance_v181.html:805–857,1622` 正式 classic script 加载顺序 | 打开正式 HTML 后装配所有全局、DOM 与 dev hooks | 真实 Chromium 起页并完成一旬；不代表所有脚本行为覆盖 |
| `project_romance_v181.html:1184–1470` `_execInstantMarch` 即时行军及内部回调 | 地图移动 → 格间位置、视野/埋伏、接敌、驻地/围城 | 本轮未进行军；已有待办体检的受控到达，不代表地图正常完整操作 |
| `project_romance_v181.html:1493–1620` 存档适配器、`_getSaveSlots`、`saveToSlot`、`loadFromSlot`、`deleteSlot` | 浏览器键值存储、槽位摘要及战报期间拦存 | 真实槽位读回；未补 quota、旧存储、删除、坏槽和全部拦存窗口 |

`EVENT_DEFS` 共 34 项，每项的 `condition`、`narrative`、`choices`、各 `effect` 和 `aiChoose` 均经统一调度。历史矩阵 27 项与本轮补点有交集，不能相加为 28 个事件已覆盖。
