# 兵力写入与规则回归

取证基线为 `4558b44`。从该工作树根目录执行命令。浏览器用例沿用 `tests/visual_common.js` 的无头 Chrome 和固定随机种子。凉州路径复用 `.workbuddy/audit-code-26137b6/tools/audit/2026-12-05/muster.cjs` 的实际点击和读点。旧用例断言复现缺陷，新用例断言玩家已支付的待集结兵力继续兑现。

## 运行结果

| 命令 | 结果 | 实际断言 |
|---|---|---|
| `node tests/rules/troops.cjs assembly accepted reinforcement` | 3 条通过，退出 0 | 214 魏凉州，贾诩 7,000 轻步支付 1,590 金、63 铁，首批 2,500，第 2 旬 5,000。留城到第 3 旬 7,000，兵数均来自集结。有效出城军令返回 true，抵达 `(7,17)`，3 AP 降至 1.5，保留已集结 5,000，取消余下集结，当场金铁不变。单部队直接调用补员，完整的 5,000 无扣费，构造损失 100 后补回 100 并扣 5 金，目标仍 7,000。 |
| `node tests/rules/troops.cjs rejected` | 已知缺陷，退出 1 | 第 2 旬点绝壁 `(7,19)` 返回 false，停在 `(8,18)`，3 AP、5,000 人及金铁均保持。待集结目标与进度应保持 7,000／5,000，实际被清空。第 3 旬应到 7,000，实际仅 5,533，补员阶段额外增加 533 人，魏支付 26.65 金。 |
| `node tests/recruit_civic_impact.js` | 通过，退出 0 | 190 陈留、214 成都征 2,000，民力预览和实际一致，玩家原城屯田与原将重编兵力、部曲和等级保持。同批兵转给 AI 重编后的相同数值也受断言。 |
| `node tests/ai_billet_retainer.js` | 通过，退出 0 | 214 蜀成都纯部曲、混编两组，AI 欠饷屯田与重编来回，校对野战数、部曲账和屯田池，确认不重复计算。 |
| `node tests/battle_casualties.js` | 通过，退出 0 | 214 攻城及 190 野战，核战斗阶段双方兵数与战报；214 伏击胜负两支路，核分队实扣人数、部曲比例与合计。 |
| `node tests/city_famine.js` | 通过，退出 0 | 190 和 214 城市人口与粮食边界。脚本未断言野战部队的断粮逃散，故不计入下表该入口的覆盖。 |

最终脚本无参数执行 8 条用例。成功军令用真实鼠标点格内未被部队标记遮挡的位置，并等待动画结束和单位实际抵达；失败军令用真实鼠标点绝壁。增加的 noAP、queuedCancel、queuedDeparture、previewCancel 分别核对行动点耗尽、排队后取消、次旬真正出发和预览时按 Esc。修复提交 4b94272 的 8 条均通过，基线 4558b44 上绝壁仍触发正确规则断言失败。补员单测隔离目标部队并制造 100 人缺口。进攻、全军覆没、复合命令、连续断粮和长期欠饷仍需各自的固定用例。

## 静态复查口径

兵数包括野战分队现役与编制上限、城防、屯田池和部曲账。待集结目标和进度会改变后续实收，也计入。静态候选要回到函数和写入对象，筛去预览 `_as`、战斗快照、战报展示和势力统计。部曲是现役或屯田中已有兵员的归属标记，记录对账时按实际场所计兵，核部曲账另列。以下命令可在 PowerShell 重跑，覆盖 `src/` 的 49 个 JS 及入口 HTML，动态别名和跨行构造仍需结合表中的调用点看。

```powershell
$source = (Get-ChildItem src -Recurse -File -Filter *.js).FullName + (Resolve-Path project_romance_v181.html).Path
Select-String -LiteralPath $source -Pattern '\.(troops|maxTroops|garrison|billetPool|squads|_musterTarget|_mustered)\s*(\+\+|--|[+*/-]?=(?!=))','\b(troops|maxTroops|garrison|_musterTarget|_mustered)\s*[:,]','\b(?:G\.units|G\.genRetainers(?:\[[^\]]+\])?)\s*=|\bsetRetainers\(|\bcreateUnit\(','\.(?:units|squads|billetPool)\.(?:push|splice|unshift|pop|shift)\(|\bpool\.(?:push|splice)\(','Object\.assign\(G,|\b(?:processMuster|processReinforcement|applyUnitSupplyStatus|applyBattleLoss|issueUnitMove)\('
```

静态搜索在 22 个文件命中 232 行候选。按玩家或结算入口归并，共列出 24 类游戏入口，另列调试入口。这里的分母是进入游戏规则的入口组，组内可能包含多个分支或写点。复跑对 9 类有直接兵数／相关账目的断言，其中 8 类仅见通过结果，1 类同时有成功分支通过及失败分支的缺陷。剩余 15 类已有代码定位和待验证项。

| 序 | 写入入口与代码 | 规则及本轮验证边界 |
|---:|---|---|
| 01 | `core/main.js:52,117,137–208,229–231,382–405`，`core/persist.js:116,258–265`，`core/scenario_loader.js:220–231` | 开局建立城防、军队、部曲和屯田池，读档整体写回并兼容数值旧部曲账。现有 `scenario_validate.js`、`scenario_flow.js` 可复查，未专门断言集结、屯田和部曲往返一致。 |
| 02 | `render/recruit_modals.js:423–531` `confirmRecruit` | 一次支付，创建分队首批兵和集结目标。同时消费或绑定屯田条目。新用例及 `recruit_civic_impact.js` 通过，尚缺多副将、驻留部曲自动带出和资金不足。 |
| 03 | `chains/military.js:2536,2777–2815` `aiDoRecruit` | AI 新募创建首批与总目标。已有 AI 重编测试走同函数另一分支，新募未覆盖。 |
| 04 | `chains/military.js:7482–7529` `_execRecruit` | 行动执行器创建分队并扣款。未验与界面及规则 AI 的到账时点。 |
| 05 | `render/recruit_modals.js:958–1016` `confirmExpand` | 扩编增加编制，首批入队，余量进入集结。未验证既有待集结记录和选多个分队。 |
| 06 | `chains/military.js:2347–2408` `aiDoExpand` | AI 扩编首批入队并登记余量。未验证预算不足及已有缺额。 |
| 07 | `render/recruit_modals.js:1228–1294` `confirmAddSquad` | 增将分队后开始集结。未验证主副将已有部曲、达到分队上限及失败时保持原队。 |
| 08 | `chains/military.js:2420–2521` `aiDoAddSquad` | AI 增将并添加分队首批与集结记录。未覆盖。 |
| 09 | `core/tick.js:478–480`，`chains/military.js:3895–3939` `processMuster` | 本方城驻防按城速推进至目标，离城／失去控制停止。新用例覆盖 214 单队留城 2,500 → 5,000 → 7,000。AI 80% 阈值、失城及多分队未覆盖。 |
| 10 | `render/map_interaction.js:84–105,217–317,346–352` → `chains/military.js:7089–7157` `issueUnitMove` | 已执行出城军令结束未完成的集结。点击绝壁返回 false 应保留已经支付的待集结兵力，实际先清集结再判失败。另有 `march_road_ap.js` 查道路耗点，未审远距预览、AP 耗尽、攻击意图、营寨及围城拒绝分支。 |
| 11 | `core/tick.js:480`，`chains/military.js:6946–7073` `processReinforcement` | 按本方控制、欠饷、粮食、金和编制限额补员，每人 0.05 金。集结中以已集结为上限。另有驻城部曲训练写账。新脚本核实集结上限和单队实际收费，粮食门槛、欠饷资金边界和训练转换未覆盖。 |
| 12 | `chains/military.js:7630–7704` `_confirmBillet`，`render/recruit_modals.js:764–804` `_confirmRedeploy` | 玩家原军腾入屯田池，重编时取回而非重复计数。`recruit_civic_impact.js` 通过 190／214 原城原将；跨城、落选辅助槽和全选撤销未覆盖。 |
| 13 | `chains/military.js:2261–2343,2627–2648` `aiDoDisband`／`aiDoRecruit` | AI 欠饷时转屯田，回招兵力守恒。`ai_billet_retainer.js` 的全员部曲及混编两组均通过，容量只吸收部分屯田兵仍待覆盖。 |
| 14 | `chains/military.js:7442,7534–7545`，`core/tick.js:575`，`render/battle_modals.js:356` | 确认解散／执行器删队、清对应部曲；结算和战斗也会筛掉残部。未核主动解散取消或实际执行、49／50 人阈值和各清退入口。 |
| 15 | `chains/military.js:3672–3711` `applyUnitSupplyStatus` | 超过存粮后按编制逃散，惩罚累计 4 旬全军归零；有补给重置。既有城市饥荒测试只核城，部队存粮、断粮与重获补给未补自动断言。 |
| 16 | `chains/military.js:3769–3833` `processUnitSalary` | 欠饷 5–9 旬按编制逃兵，野战 10 旬及屯田池 15 旬清零。AI 屯田测试预置欠饷触发转移，未执行这些长周期阈值。 |
| 17 | `chains/economy.js:688–712`，`data/events.js:1593` | 城防按上限恢复，事件可增加 500 且封顶。未核不同上限及增援事件选项。 |
| 18 | `chains/military.js:350–420,4235–4260,4796–4815,6697–6822` | 普通野战按损失率扣兵、同步部曲，可能歼灭或删残队，战后训练亦可改部曲。`battle_casualties.js` 通过 190 战斗实扣，未覆盖全歼、训练、战后处置各分支。 |
| 19 | `chains/military.js:4276–4435` `resolveAmbush` | 伏击胜负均扣实兵及部曲，战报合计一致；`battle_casualties.js` 的 214 双分支通过。未覆盖伏击全歼、事件／地图前端入口。 |
| 20 | `chains/military.js:4162,4562–4705`，`render/battle_modals.js:521,785` | 火攻及营寨不同战况会进入减员、移除残兵等分支。可接 `tests/fire_attack.js`，本轮未重跑，未核营寨出击、突营及水战火攻的兵数结算。 |
| 21 | `chains/military.js:5782–6066` `resolveSiegeBattle` | 守城兵从城防入战，守方残兵回写，城陷清城防、屯田及失败突围军队。`battle_casualties.js` 核战斗双方扣兵，`siege_aftermath_save.js` 可查处置读档；本轮未专查城防写回、突围 25%–40% 和清池。 |
| 22 | `chains/military.js:5466–5578` `doRetreat` | 退路与追击判定可带来减员。原审计 `field-battle.cjs` 有战前退兵取证，未核真正追击和主动弃战对各账目的影响。 |
| 23 | `chains/general.js:1165–1192,1478–1500,1600–1648,2065–2098` | AI／玩家招降挖角、忠诚离队和阵亡可删分队、清部曲后移除空部队。现有 `death_hook.js` 可起步，本轮未重跑。 |
| 24 | `chains/event.js:206–245`，`chains/gentry.js:593–629`，`core/hubs.js:147` | 叛军生成、反叛、豪族倒戈和枢纽占领可改驻军、屯田池和部队人数。待点玩家相应路径，核兵力归属和重新编成。 |
| 调试 | `dev/debug.js:453,471,537–563` | 补满、增加、删除、生成部队等调试写入，静态列出，单列于游戏规则之外。 |
