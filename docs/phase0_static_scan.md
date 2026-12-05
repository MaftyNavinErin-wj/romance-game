# 阶段 0 静态扫描：空壳与死代码

> 生成时间 2026-10-21T14:02:34.996Z · 扫描 50 个文件 · 顶层函数 813 个

## 1. 无调用方的函数（死代码候选）

判据：全仓库 `name(` 出现次数 ≤ 1（只有定义本身）。注意：可能由 UI `onclick="..."` 字符串调用，或作为将来接线的预留。

| 函数 | 位置 | 行数 |
|---|---|---:|
| `_getDeployedGensForMorale` | src/chains/economy.js:678 | 7 |
| `squadCP` | src/chains/military.js:4018 | 3 |
| `calcCombatPower` | src/chains/military.js:4077 | 3 |
| `canRetreat` | src/chains/military.js:5462 | 3 |
| `getQualifiedStates` | src/chains/politics.js:366 | 8 |
| `testClaudeAI` | src/core/claude_ai.js:1380 | 22 |
| `inspectState` | src/core/claude_ai.js:1404 | 5 |
| `enableClaudeAI` | src/render/boot_screens.js:1446 | 5 |
| `disableClaudeAI` | src/render/boot_screens.js:1451 | 5 |
| `onMapRightClick` | src/render/map_interaction.js:147 | 14 |
| `_handleMapTerrainHover` | src/render/map_interaction.js:185 | 10 |
| `handleMapClick` | src/render/map_interaction.js:217 | 113 |
| `_onDocKeydown` | src/render/map_interaction.js:483 | 13 |

合计 13 个。

## 2. 无状态写入的函数（多为纯 getter，需人工筛）

判据：函数体里没有对 G / 对象属性的写入，没有 push/splice/delete，且不调用其他函数（或总行数 ≤ 4）。

| 函数 | 位置 | 行数 |
|---|---|---:|
| `isSuzerain` | src/chains/diplomacy.js:581 | 4 |
| `getDiploStatus` | src/chains/diplomacy.js:1182 | 4 |
| `_repPenaltyFactor` | src/chains/diplomacy.js:1236 | 4 |
| `_repGiftMult` | src/chains/diplomacy.js:1242 | 4 |
| `_areFacsAdjacent` | src/chains/diplomacy.js:1252 | 4 |
| `getBilletCities` | src/chains/economy.js:226 | 3 |
| `isPrefectDutyReduced` | src/chains/economy.js:243 | 4 |
| `getCityFoodCost` | src/chains/economy.js:362 | 7 |
| `_findTradeCity` | src/chains/economy.js:1394 | 3 |
| `hasTradeAgreement` | src/chains/economy.js:1484 | 3 |
| `mergeMatCosts` | src/chains/economy.js:1696 | 1 |
| `deductMat` | src/chains/economy.js:1704 | 4 |
| `getRetainersDisplay` | src/chains/general.js:202 | 1 |
| `_deepCloneGen` | src/chains/general.js:283 | 1 |
| `getGenHomeCity` | src/chains/general.js:336 | 4 |
| `isGenHomeInFac` | src/chains/general.js:342 | 4 |
| `getGenBirthplace` | src/chains/general.js:371 | 3 |
| `comBonus` | src/chains/general.js:1807 | 1 |
| `warMoraleBonus` | src/chains/general.js:1815 | 1 |
| `_intimacyKey` | src/chains/general.js:1821 | 3 |
| `getIntimacy` | src/chains/general.js:1826 | 4 |
| `addIntimacy` | src/chains/general.js:1838 | 4 |
| `_countyClanList` | src/chains/gentry.js:137 | 4 |
| `isMagnateCounty` | src/chains/gentry.js:144 | 3 |
| `getGentryLevel` | src/chains/gentry.js:156 | 4 |
| `_getCountyGentryLevel` | src/chains/gentry.js:166 | 1 |
| `_getCorruptGentryMod` | src/chains/gentry.js:222 | 4 |
| `_aggregateGentry` | src/chains/gentry.js:326 | 4 |
| `getLvMult` | src/chains/military.js:310 | 4 |
| `getBarracksDiscount` | src/chains/military.js:436 | 4 |
| `getSquadMax` | src/chains/military.js:473 | 3 |
| `getUnitMax` | src/chains/military.js:478 | 3 |
| `getCampCost` | src/chains/military.js:2881 | 4 |
| `getMainTroopType` | src/chains/military.js:3126 | 4 |
| `newUnitId` | src/chains/military.js:3132 | 1 |
| `getUnitTroops` | src/chains/military.js:3135 | 1 |
| `isUnitMustering` | src/chains/military.js:3869 | 3 |
| `squadCP` | src/chains/military.js:4018 | 3 |
| `calcCombatPower` | src/chains/military.js:4077 | 3 |
| `getMainCom` | src/chains/military.js:4109 | 5 |
| `canFireAttack` | src/chains/military.js:4127 | 1 |
| `getSynergyLine` | src/chains/military.js:4781 | 4 |
| `canRetreat` | src/chains/military.js:5462 | 3 |
| `hasGenInUnits` | src/chains/military.js:5670 | 3 |
| `getUnitAtCity` | src/chains/military.js:7493 | 4 |
| `getTechEffect` | src/chains/politics.js:211 | 4 |
| `hasTechEffect` | src/chains/politics.js:217 | 4 |
| `getStage` | src/chains/politics.js:355 | 1 |
| `getAnchorState` | src/chains/politics.js:358 | 1 |
| `countCitiesInState` | src/chains/politics.js:361 | 3 |
| `countFacCities` | src/chains/politics.js:376 | 3 |
| `getStageColor` | src/chains/politics.js:502 | 3 |
| `getTributeRates` | src/chains/politics.js:573 | 4 |
| `getGenPostDef` | src/chains/politics.js:615 | 4 |
| `getFactionRuler` | src/chains/politics.js:627 | 4 |
| `calcPostSalary` | src/chains/politics.js:735 | 3 |
| `hasAnyPost` | src/chains/politics.js:740 | 4 |
| `sleep` | src/core/helpers.js:31 | 1 |
| `safeSub` | src/core/helpers.js:34 | 1 |
| `hexToPixel` | src/core/map.js:179 | 5 |

合计 131 个。

## 3. 源码里明写未实装 / TODO 的位置

| 文件 | 行 | 内容 |
|---|---:|---|
| src/chains/general.js | 1447 | // 历史:HANDOVER 设想"失城/破围 → 忠诚震荡",但调用方从未实装,实际是 dead code 多年. |
| src/chains/general.js | 2428 | //   scenario-aware active+wild+pending-no-pendingFac); init-time placeholder, initGame 末尾 _rebuildGEN_MAP |
| src/chains/general.js | 2429 | //   立即覆盖 (main.js:342), 故 placeholder 内容仅 inflight 兜底 — m.* 源跟 _rebuildGEN_MAP 同 source 一致。 |
| src/data/generals.js | 915 | // 唯一 live consumer chains/general.js:2412 GEN_MAP init-time placeholder 已切; _rebuildGEN_MAP 主源同模式。 |
| src/data/general_base.js | 17 | //                设计:src/data/general_base.js 不维护未实装 stub. 技能 source of truth 在 |
| src/data/general_base.js | 18 | //                src/data/generals.js (legacy runtime). 不要在这里补未实装的"占位技能". |
| src/render/boot_screens.js | 1359 | <input id="aiModelInput" type="text" placeholder="自定义模型名" style="width:100%;padding:6px 8px;font-size:10px;font-family:m |
| src/render/boot_screens.js | 1363 | <input id="aiKeyInput" type="password" placeholder="sk-ant-... / sk-..." style="width:100%;padding:6px 8px;font-size:10p |

合计 8 处。

## 4. 备注

- 事件定义约 34 个；单选项事件属于"纯提示"，不在本表判定为空壳。
- 本扫描是**静态**的，只说明"没有调用方"或"没有写入"，不等于运行时一定无效（可能由数据驱动或字符串触发）。需要与 `tests/phase0_inventory.js` 的运行期触发率交叉验证。