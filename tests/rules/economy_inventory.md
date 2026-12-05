# 钱粮写入与回归清单

体检基线 `4558b44`。从 `project_romance_v181.html` 进入，运行态钱为 `G.factions[fid].res.gold`，粮为 `G.cities[cityId].storage`。势力粮是城仓汇总。在途 `G.transfers[].amount`、调出冷却和长期补给线作为调粮路径的关联状态核对。

## 分母与搜索方法

按写入语句的源码行计数。共享写点只记一次，单条操作扣加两端分别计数，同一语句修改同一属性的多个调用入口只在路径说明列展开。正常游玩共 **84 个钱写点、17 个粮写点**。开局和读档各字段另有 3 个写点，调试工具另有 3 个钱写点和 2 个粮写点。数量表示此次静态盘点定位出的写点。

在工作树根执行 PowerShell 搜索，再按下表追踪计算键、资源字面量和写入者的调用方。

```powershell
$source = @(Get-ChildItem src -Recurse -Filter *.js | ForEach-Object FullName)
$source += (Resolve-Path project_romance_v181.html).Path
$patterns = @(
  '\.(gold|storage)\s*(\+\+|--|[+*\-/]?=(?!=|>))'
  '\b(safeSub|deductMat)\('
  '\bres\[[^\]]+\]\s*([-+*\/]?=(?!=|>)|\+\+|--)'
  '\[\s*[\x22\x27](gold|storage|res)[\x22\x27]\s*\]'
  'initialRes|storage\s*:|G\.(factions|cities)\[[^\]]+\]\s*=|Object\.assign\(G,\s*snap\)'
)
Select-String -Path $source -Pattern $patterns |
  Where-Object { $_.Line -notmatch '^\s*//' } |
  ForEach-Object { '{0}:{1}: {2}' -f $_.Path, $_.LineNumber, $_.Line.Trim() }
```

- 包含三个建造扣金写点和科技扣金。它们经建筑/科技定义的资源键写入 `gold`。`src/data/constants.js:108–120、207–303` 有对应成本。
- `src/core/helpers.js:34` 的 `safeSub` 统一在调用点计数。`deductMat` 的调用方由兵种物料表只传木、铁、马。互市换入库存同样只接受木、铁、马，金币只从 `diploTrade` 的付价写入。`src/chains/economy.js:1430–1438、1466–1467、1732–1755`，`src/chains/military.js:2893–2912`。
- 城市粮预测对象里的 `storage`、UI 金粮预览、仅调整产出倍率的官职科技与税政、补给卡/线路/在途记录自身均属上游、派生值或附带状态。追踪真实写点时再接上这些入口。

## 势力金

“本轮”是本目录已复跑的实际钱粮值断言。“已有”指按测试源码定位到的相关用例，本轮未重跑。“待验”列出实际玩家或规则分支缺口。

| 源文件 | 写点数 | 写入入口与行 | 已有覆盖与待验 |
|---|---:|---|---|
| `src/chains/economy.js` | 9 | `processFacEconomy` 旬结算 867、附庸扣/宗主入金 886/887。规则 AI 建造 1169、规则 AI 通商签约 1418、玩家互市 1466、玩家通商签约 1619、玩家建造 1677、Claude 指令建造 1789。 | 本轮 867、886、887。已有 `economy_audit.js 29` 核税收、军饷和提示合计，`tax_refresh.js` 核同旬重开提示。待验通商签/断后金流、互市足额/不足、三类建造的足额/不足/排队拒绝。 |
| `src/chains/diplomacy.js` | 34 | 玩家拒绝 AI 停战退还 243。玩家赠礼 319、停战扣/退 334/346、结盟 361。Claude 结盟扣/退 519/531。规则 AI 求和扣/退 813/827。玩家驱虎、二虎、间谍、流言、侦察、使节分别为 908/915、930/936、951/972、990/996、1023/1033、1141/1167。Claude 赠礼 1855、停战 1868/1876、驱虎 1923/1930、二虎 1944/1950、间谍 1964/1977、流言 1991/2000、侦察 2021/2029。 | 已有 `diplomacy_regression.js` 检查玩家求和成本及拒绝 AI 求和退 700。待验其余赠礼、结盟、玩家与 Claude 计谋成败及退费，规则 AI 发出求和时的扣费金额。 |
| `src/chains/event.js` | 2 | `processPlagueSpreads` 疫病扩散后扣 300 或 150，334/339。 | 待验两档费用、余额不足及自动扩散结算。 |
| `src/chains/general.js` | 3 | `_doRecruitWild` 在野招募共用 1015，`_aiDoPoach` 1169，玩家 `poachGen` 1623。 | 已有 `wild_recruit_chance.js`、`wild_recruit_technology.js` 对应在野入口和成功率。待验 3 个钱写点的具体扣款、拒绝及失败后余额。 |
| `src/chains/gentry.js` | 1 | `_applySiegeAftermath` 劫掠/屠城进金 667。 | 已有 `siege_aftermath_save.js` 核玩家三选项、读档及旧确认重放。待验 AI 占城后收入。 |
| `src/chains/military.js` | 11 | 规则 AI 守方设营 1224、执行营地军令 1928、扩编 2383、新队 2493、征兵 2781。野战军饷 3781、共用火攻扣费 4154、补员 7044、玩家设营 7377、Claude 征兵 7517、Claude 设营 7563。 | 本轮军饷足付、欠付和恢复 3781。已有 `economy_audit.js 30` 军饷提示与实扣，`fire_attack.js` 火攻费用。待验三类设营、补员、AI 征兵扩编，全额和拒绝扣费。 |
| `src/chains/politics.js` | 1 | `startTechResearch` 308，玩家选择主持者、规则 AI 和 Claude 指令共用。 | 已有 `research_prefect_eligibility.js` 核玩家主持者和钱木实扣。待验两种 AI 的进入和余额不足。 |
| `src/data/events.js` | 20 | 瘟疫 77/86、洪灾 132、武将冲突 280、武将失势 346/382、豪族献策 551/563、豪族骚乱 841、铜雀台 950、斥候来报 1083/1093、使者来访 1299、远交近攻 1398、名士来访 1516/1526/1533、马商 1687/1693、武将闯祸 1980。 | 已有 `player_event_matrix.js` 对武将冲突、豪族献策/骚乱、铜雀台、斥候、使者、远交、名士来访、武将闯祸采钱值。待验扣款/进账实值的逐选项回归、余额不足和 AI 选项。 |
| `src/render/recruit_modals.js` | 3 | 玩家 `confirmRecruit` 465、`confirmExpand` 988、`confirmAddSquad` 1267。 | 已有 `recruit_civic_impact.js` 对应实际征兵入口，断言城市社会变化。待验三种确认的独立钱账和拒绝成本。 |
| 总计 | **84** | | 本轮独立实际值断言命中 **4/84** 个持续游玩写点。 |

## 城粮

| 源文件 | 写点数 | 写入入口与行 | 已有覆盖与待验 |
|---|---:|---|---|
| `src/chains/economy.js` | 9 | 玩家迁民焦土 486、规则 AI 迁民焦土 603、城市粮收支与腐损 677、附庸各城扣/宗主最大城入 893/896、在途抵达 1290、发货扣仓 1383、Claude 指令直接扣/入两城 1822/1823。 | 本轮覆盖 677、893/896、1290、1383、1822/1823。已有 `economy_audit.js 24/27/33/60` 和 `city_famine.js` 对应迁民、城市/势力粮、腐损、饥荒。 `ai_migration.js` 核人口，`grain_transfer.js` 核单次/长期低库存、空仓、足额、规则 AI、损耗和到账。待验迁民两个焦土写点、附庸多城余额耗尽和宗主无可收城的状态转换。 |
| `src/chains/military.js` | 1 | `processUnitFood` 3747，就近扣城粮。 | 本轮独立核陈留的驻扎、行军和仓粮不足，另核 190 曹操首旬势力总库存。已有 `economy_audit.js 26` 覆盖共享仓、连续欠粮、离线和恢复。 |
| `src/data/events.js` | 7 | 旱灾 39/41/43、洪灾 133/147、丰收 1637/1649。 | 待验每个有写粮的选项及 AI 执行。 |
| 总计 | **17** | | 本轮独立实际值断言命中 **8/17** 个持续游玩写点。 |

## 初始化、恢复、调试

| 类型 | 钱写点 | 粮写点 | 既有相关用例和缺口 |
|---|---|---|---|
| 开局、读档 | `src/core/main.js:77/85` 剧本本金和叛军库，`src/core/persist.js:116` 整体还原。 | `src/core/main.js:109/119` 城市初始值和建宁特殊处理，`src/core/persist.js:116` 整体还原。 | 已有 `scenario_validate.js`、`scenario_reset.js`、`save_tick_calendar.js` 涵盖剧本结构与续推。待验两剧本逐城开局实值、同一档的双向钱粮对平、在途调粮读档和旧告急卡读档。 |
| 调试入口 | `src/dev/debug.js:225/259/670` 改金、一键补资源、调试火攻补足。 | `src/dev/debug.js:244/262` 改粮和一键补资源。 | 本轮未运行调试面板。 |

## 本轮自动用例

从工作树根运行，依赖本仓现有的 `jsdom`。用真实页面脚本和固定随机序列。告急卡用真实 DOM 按钮触发，订单到货/续发使用单独的真实结算函数，其余隔离案例在表内注明入口。

### 旧告急卡与首单对照

| 命令 | 退出码 | 判据与现状 |
|---|---:|---|
| `node tests/rules/economy_freight.cjs first` | 0 | 214 魏自然推进到第 11 旬，天水和安定两卡均指向长安。天水单次首单扣 388，冷却置 6，第二次结算入 368 石且只入一次。 |
| `node tests/rules/economy_freight.cjs long-first` | 0 | 天水长期首单同值，并建长安→天水长期线。 |
| `node tests/rules/economy_freight.cjs long-renewal` | 0 | 冷却中逐次检查不续发。恢复后续单扣 388、排 368，同旬再检查不重复。 |
| `node tests/rules/economy_freight.cjs cancel` | 0 | 天水首单后忽略安定，安定卡关闭，前后库存、冷却、在途与长期线一致。 |
| `node tests/rules/economy_freight.cjs stale-once` | 1 | 天水首单后，新寻仓排除长安，旧安定卡仍扣长安 340 石并添加净额 323 石的订单。正确预期为长安库存、冷却、在途和补给线全部保持首单后的值。 |
| `node tests/rules/economy_freight.cjs stale-long` | 1 | 旧安定卡同样扣 340、排 323，另外写出长安→安定长期线。正确预期为旧来源冷却时这三项写入均被拦住。 |

调用链 `src/core/tick.js:413` → `src/chains/economy.js:1282` 的运输结算、`economy.js:1302/1337` 的检查与寻仓 → `src/render/notifications.js:240/278/287/297/302` 的告急卡与三个按钮 → `economy.js:1379` 的实际发货。旧卡路径使用缓存供给城，发货前沿该路径没有重新检查冷却。长期按钮还先写线再发货。两条红测分别守住入口。如果后续实现先使旧按钮失效或重算为另一有效来源，同样通过旧来源不再记账的断言。

### 账面实值与周转边界

| 命令 | 退出码 | 判据与现状 |
|---|---:|---|
| `node tests/rules/economy_balances.cjs taxes` | 0 | 214 蜀汉低/中/重税下，经济结算 +74/+197/+368，野战军饷均 75，净金 -1/+122/+293。余额 25 时扣至零、欠 2/3，续次足额 75 时欠饷和连续旬数清零。 |
| `node tests/rules/economy_balances.cjs tribute` | 0 | 214 魏接受吴纳附，隔离核 `processFacEconomy`。军阀/地域/政权阶段各转 0/104/188 金、0/1120/1680 石，双方等额，粮落许昌。 |
| `node tests/rules/economy_balances.cjs dispatched-transfer` | 0 | 实走 `executeClaudeActions → transfer_food`，不调用外部模型。覆盖默认半仓、500 石下限、现货钳制、10,000 石上限和非己方拒绝，核发收两城及在途数。 |
| `node tests/rules/economy_balances.cjs arrival-owner` | 0 | 实走发货与结算，己城入 95 石，敌城和叛城散失，普通旧在途条目缺少 `fac` 时对己城正常入 95，各只处理一次。 |
| `node tests/rules/economy_balances.cjs city-unit-food` | 0 | 190 官渡粮刚好用尽、多 0.001 石、缺粮和零库存分别核结存与实际缺粮比。陈留驻扎扣 18、行军扣 37、库存只剩 1 时扣 1 并计 1 旬缺粮。 |
| `node tests/rules/economy_balances.cjs opening-turn` | 0 | 190 曹操正常推进首旬，己方城仓合计 +392.6208 石。 |

跨旬玩家路径仍缺在途存档读回、被占城前后更换粮源、190 同源双卡、界面提示错误与各档天赋差异。本轮进了正常旬入口，也用隔离结算分开核对收支和在途边界，报告按入口保留两种证据。
