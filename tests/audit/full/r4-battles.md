# 第四轮战斗体检

复跑命令是 `node tests/audit/full/r4-battles.cjs`。可加表格第一列的名称重跑单例。夹具在 214 魏设置相邻部队、外交和地图视角，个别结局固定骰值；水战和野战将守方设为本旬已撤退，保留实际确认与结算。伏击从单位面板进入，随后点推进并按顺序处理普通事件。用 SVG 节点的插入与清除验证实际播放。

| 例 | 玩家路径 | 可达函数族和验证 |
|---|---|---|
| field | 地图选张辽，点魏延，叫阵并迎战 | `issueUnitMove` → `_showNextBattleConfirm` → `selectDuelChallenger` / `confirmBattle` → `_playDuelPreludeAnim` / `_playBattleCollisionAnim` → 战报。验证单挑前奏和野战碰撞。 |
| naval | 地图选己方舰队，点敌方舰队，勾火攻并迎战 | `confirmBattle` → `_resolveBattleEngagement` / `resolveNavalBattle` → `_playNavalBattleAnim` → 战报。验证无叫阵、金木只扣一次、兵种恢复和临时战力惩罚清除。 |
| camp-assault | 地图点营寨守军，勾火攻，强攻营寨 | `_showCampBattleConfirm` → `confirmCampBattle` / `resolveCampBattle` → `_playCampBattleAnim` → 战报。验证金木扣减和临时战斗字段清理。 |
| camp-raid | 同一路口选择劫营夜袭 | 同族的夜袭动画和战报，核对资源维持和战损范围。 |
| ambush-fire | 单位面板设伏，推旬，与相邻敌军交战并火攻 | `setAmbush` → `checkAmbushTriggers` / `_showAmbushConfirm` → `confirmAmbush` / `resolveAmbush` → `_playAmbushBattleAnim` → 战报。验证成功伏击、单次扣费和战力惩罚清除。 |
| ambush-abort | 同样设伏后放弃，且未被发现 | `confirmAmbushAbort`。验证双方兵力、己方金木维持、伏兵解除状态，动画和战报均为空。 |
| siege | 地图点上庸，兵临城下选择直接攻城 | `issueUnitMove` → `_execInstantMarch` / `_checkSiegeArrival` → `_siegeArrivalChoice` / `resolveSiegeBattle` → `_playSiegeBattleAnim` → 战报和占领处置。再次触发旧到达按钮时不重复扣兵或入队。 |

水战火攻成功的原始缺陷在 `resolveNavalBattle`。函数完成后原兵种和水战标记已恢复，但守方分队仍持有 `_fireDebuff`，而 `_squadBase` 在后续战斗读取该乘数。原版实测惩罚乘数仍为 0.87。修复后，保留真实战损、士气和经验，让双方再次在界面交战，不勾火攻，比较本次实算战力与去除上场惩罚的同状态对照。旧档兼容场景用正常保存、重开入口验证，存档中复原原版残留的 0.87，并核对恢复后的兵数、士气和兵种。

营寨劫营失败、伏兵撤退被发现、攻城守方、主动围而不攻、AI 代打与快进动画队列、迷雾跳过、俘虏选择及多战报／旧档串行不在这个脚本的实测范围。它未核对动画外观、战损平衡或每个匿名回调。
