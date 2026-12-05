# 代码简报 — Project Romance（2026-10-24）

> 给新对话用的代码理解沉淀。**所有数字为当日实测**（`wc -l` / 脚本扫描）。
> 结论分三档：**[事实]** 可复核 ｜ **[抽样]** 跑模拟得到、需按项复核 ｜ **[假设]** 未验证。

---

## 一、它是什么

- [事实] 三国题材单机策略游戏，纯前端：浏览器直接打开 `project_romance_v181.html` 即可玩。无构建、无框架、无打包。`package.json` 只用于测试。
- [事实] 时间结构：1 旬 = 10 天，36 旬 = 1 年。当前胜利条件是消灭所有势力。
- [事实] 双剧本：214 三足鼎立、190 诸侯讨董。

## 二、规模（实测）

| 项 | 数值 |
|---|---|
| 入口 HTML | 1,637 行（43 个 `<script>` 按序加载） |
| src 总计 | 55,273 行 / 49 个 js |
| data | 16,600（剧本 / 名将 / 事件 / 常量） |
| chains | 16,572（8 条链） |
| render | 15,036（17 个文件） |
| core | 5,468 |
| 顶层函数 | 813 个 |
| 全局状态 | 单个 `G` 对象，跨脚本共享 |

链体量：military 7,752 ／ general 2,510 ／ diplomacy 2,024 ／ economy 1,784 ／ politics 1,133 ／ gentry 692 ／ event 504 ／ ethos 173。

数据：`GEN_BASE` 213 名将；214 = 130 将（104 active / 18 pending / 8 wild）+ 55 城 + 4 势力 + 7 支初始部队；190 = 213 将（98 / 102 / 13）+ 55 城 + 14 势力 + 91 组外交；事件 34 个 / 8 类；科技 51 节点 / 5 分支（econ 11、mil 13、train 9、pol 8、civ 10）。

## 三、加载顺序与模块机制（最容易踩坑）

[事实] 没有 import/export。所有文件是 classic `<script>`，靠 **全局作用域** 共享函数与 `G`。
加载顺序：`state.js` → `data/*` → `scenario_loader` → `accessors` → `helpers/hubs/claude_ai/tick/main/map` → `chains/*` → `render/*`。
**任何 data 文件在顶层读 `G`，或在函数定义前调用别人的函数，都会炸。** 目前靠注释维持契约。

## 四、八链的职责与写口

| 链 | 主要写的状态 |
|---|---|
| economy | 城：storage/morale/pop/garrison、建筑队列、调粮；势力：金木铁马 |
| military | `G.units` 全部、`city.fac`/围城/占领/城防、战报 |
| general | `genLoyalty`/`loyaltyAccum`/`genChronicle`/`genRetainers`/亲密度/部曲 |
| politics | `genPost`/`genMerit`/科技/势力阶段/朝议 decree |
| diplomacy | `G.diplo`（关系/状态/附庸）、信誉、宣称、血仇、计谋 CD |
| event | 事件队列/冷却/一次性标记；事件 effect 直写全图 |
| ethos | `factions[].ethos` 5 维（唯一写口 `_applyEthosDrift`） |
| gentry | `city.counties[].loyalty` → `city.gentry`、家族忠诚冲击、攻城处置 |

## 五、耦合（[事实] 按函数名匹配调用点，排除注释行）

**26 条跨链边，15 条 ≥10。** 入/出：general 139/61、politics 132/32、military 62/202、diplomacy 82/82、economy 25/80、gentry 16/29、ethos 38/1、event 0/7。

最粗的边：military→general 95、military→diplomacy 49、general→politics 39、economy→politics 32、military→politics 30、diplomacy→military 25、diplomacy→politics 23、military→economy 21、diplomacy→general 21、economy→military 18、economy→diplomacy 18。

**13 对链互为依赖**（经济↔军事、军事↔外交、武将↔政治……）→ 结构是中心辐条，不是分层。

**共享写口**（同一块状态被多条链写）：
- `G.genLoyalty`：general 13 处、politics 2、diplomacy 2、event 3，另有 `data/events.js` 41 处直写。
- `G.units`：8 条链都动。
- `city.morale`：6 条链写（42 处在 military）。
- `G.diplo`：5 条链写（diplomacy 113 处）。
- `city.fac`：military（主）、event、gentry。

**城破一行引爆多链**：`military.js:5971 city.fac = atkFac` 之后串行 12 个跨链副作用（追踪/天子/豪族/科技/外交/派系事件/功绩/价值观/处置/迷雾/AI 缓存/俘虏/小传）。

**时序耦合**：`tick.js` 里 `processStageEvolution` 必须先于 `processGentry`（当旬 clamp 用新 stage）；`processFacEthos` 在 gentry 之后。顺序错了不报错，只是数值慢慢偏。

**数据耦合**：`event.js` 只有 504 行，真正逻辑在 `data/events.js` 的 34 个事件定义里 —— [事实] 含 140 个跨链调用 + 41 处直接写忠诚。

## 六、阶段 0 做了什么（工具与结果）

新增脚本（都在仓库里，可复跑）：
- `tests/phase0_inventory.js`：固定 seed 快进 N 旬，只读包装 35 个机制入口，统计调用次数/事件/数值分布。
- `tools/scan_stubs.js`：静态找无调用方函数、空壳、TODO。
- `tools/scan_wiring.js`：三张配表的键比对（科技效果 / 官职 buff / 朝议）+ 价值观读写。

输出：`docs/phase0_mechanism_inventory.md`、`docs/phase0_wiring_audit.md`、`docs/phase0_static_scan.md`。

### 已核实的代码事实（可直接作为修改依据）

1. `military.js:621` 的 `AI_PERSONALITY` 是硬编码 4 行表；`AI_PERSONALITY[fid] || AI_PERSONALITY.wei` → 190 的 14 个势力全部按魏国参数跑。剧本里的 `aiPersonality`（每势力 5 个参数）**没有被 initGame / scenario_loader 物化，也没有任何消费方**。
2. `economy.js:524` `const pers = fac.aiPersonality || 'balanced'; if(pers === 'reckless')` —— 字段不存在且类型不对，守卫永不成立。
3. 科技「火攻秘术」`fireCostMult:-0.30` 无任何读取点；`FIRE_COST` 在 military.js 四处直接扣。
4. `FIRE_COST` 只有 `{gold, wood}`，但 `battle_modals.js` 多处拼接 `FIRE_COST.food` → 界面会出现「粮undefined」。
5. 势力 `traits`（暴主/凉州军/四世三公…）在 `src/` 零读取。
6. 价值观 `power` / `civil` 写入 20+ 次，读取各 2 次；`_ethosDistance` 只算 `mandate + strategy`。

### 抽样观测（3 seed × 150 旬，需按项复核后再动手）

- 忠诚约 54–59% 的样本值为 100，0 值 0 次；民心 41–52% 为 100。
- 六计谋在 AI 侧 0 次（`strat*` 仅被 `render/tabs.js` 按钮调用）。
- `resolveNavalBattle` 0 次（唯一触发是守方在水格）。
- 34 个事件中，三个种子从未触发的并集 13 个，其中 12 个是 `playerOnly`（快进模式把玩家交给 AI，必然不触发，属测法盲区）。
- 承诺最多同时 1 条；马商事件 3/3 未触发（其条件为 `horses >= 200 return false`，而开局魏 4000 / 蜀 2500 / 吴 300 / 南蛮 200）。
- 150 旬内魏 3/3 局领先，其中一局只剩 2 家。

### 已撤回的过度结论（不要再引用）

- 「家族完全不做事」/「玩家只能看到一个豪族数字」——错。`gentry.js` 有本地太守、任官家族对属县的作用、隐匿户口、开城迎降；`ui_panels.js:392-438` 已显示属县与同族任官人物。
- 「未发生 = 未实装」——错。快进模式下 `playerOnly` 事件和玩家按钮天然为 0。
- 「读取少 = 空转」——需结合调用上下文判断（如 `expGain`/`morale` 是通过 `pb.` 别名读的，初版扫描曾误报）。

## 七、工程环境与纪律

- `npm install` 后可用：`node tests/smoke.js`（50 旬快照，约 45s）、`node tests/compare.js`。
- [事实] `compare.js` 对三个候选 baseline 全部 FAIL，属已知未决（`sprint_followup.md` F-20260602-1，P1）。**改行为前要先定闸门策略**（重拍 / 换不变量 / 双轨），不要为了变绿去改 baseline 文件。
- 保护文档（只读）：`docs/HANDOVER_v181_v1_6.md`、`docs/cross_chain_d_list_v1_0.md`、8 链 walkthrough 等。
- Git：push 需制作人明确授权；commit 规范见 `AGENTS.md`。
- 本地 node 在 `C:/Users/jiejwjwwang/.workbuddy/binaries/node/versions/22.22.2-6/node.exe`；`node -e` 在这个沙箱里会报错，**写临时脚本文件再跑**。

## 八、当前不该做的事（2026-10 判断）

- 不做架构重构（闸门是红的，风险不可控）；打包成程序是另一件事，1–2 天可做，不必现在。
- 不做 3D 地图（要推翻最稳的渲染层，且与核心创新无关）；要立体感走 2.5D。
- 不在设计定稿前批量补数据（会白填）。
- 不继续加新机制（已有八链，问题是接线与收敛）。
