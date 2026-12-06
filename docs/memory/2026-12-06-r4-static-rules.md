# 2026-12-06 第四轮静态规则复查

以最终游戏冻结提交 `b586260` 为准。从旧未运行清单抽查会扣费或改变城市、势力、武将状态的外层函数。已验收的附庸同旬限制和本轮继承专项另有记录，未在这里重复。

## 实点复现

两例均在独立工作树打开 214 剧本，实际点选魏并切到「计谋」页。夹具只设定边界状态、金币和随机值，结算由实际按钮触发。两项缺陷留待另单处理。

| 操作 | 夹具与复跑 | 实际结果 | 对应代码 |
|---|---|---|---|
| 反间计促使在阵武将下野 | 初始蜀军在阵的赵云设为忠诚及累计忠诚 20。附加任职夹具把他设为蜀军师、汉中太守。魏 5000 金，暂令 `Math.random` 返回 0。蜀的反间下拉选择赵云并点「反间计」 | 魏 5000→3800 金，冷却 8 旬，赵云忠诚 20→5。日志称赵云下野，蜀名册删除赵云，原军队分队仍有他，在野池没有他，夹具中的太守和军师也未清除 | `renderSchemeTab` 的武将下拉调用 `stratSpy`，后者下野分支只删除名册记录。对照 `checkLoyaltyThresholds` 的一般下野路径会移除分队，登记在野池并清理任职 |
| 谣言降低零民心城的民心 | 同一页面把汉中民心预置为 0。蜀的谣言下拉选择汉中，保持确定性成功并点击「散布谣言」 | 魏 3800→3200 金，冷却 6 旬，汉中民心 0→30。日志显示「民心 -20（现30）」 | `stratRumor` 使用 `Math.max(0, (city.morale||50) - 20)`，把合法的零值当成缺省 50 |

## 查过的函数族与未验证处

| 文件 | 源码核对 | 本次未动态验证 |
|---|---|---|
| `economy.js` | `canMigrate`、`getMigrateTargets`、`getMigrationPlan`、`executeMigration`。迁民入口查归属、邻城、敌军距离和本旬用量，预览与执行共用人口下限和损耗规划。另看 `buildBld` 扣费前检查队列、槽位及全部资源，`setTax`、`setPolicy`、`setCorvee` 与补给开关的合法按钮来源。看 `diploTrade`、`diploTradeAgreement`、`cancelTradeAgreement` 的关系门槛、费用、额度及写入点 | 迁民开窗后再遇局势变化、不同税徭组合跨旬结算、互市揭雾到期，以及付费交易的每种货物与失败条件 |
| `diplomacy.js` | `diploGift`、`diploArmistice`、`diploAlly` 的扣费和结算；`diploBreakAlliance`、`diploWar`、`startClaimPrepUI`、`startClaimPrep`、`getReadyClaim` 的双向状态、时间戳和宣称路径；`_strategyRate`、`_useStrategyRate`、`stratDriveWolf`、`stratTwoTigers`、`stratScout` 对照真实计谋按钮的目标、扣费、退款和冷却 | 本次未重跑三国宣称链、 AI 指令参数化执行、驱虎对象已交战时的费用约定、主动侦察的雾区到期；反间与谣言只实点成功分支 |
| `politics.js` | `canEnthrone`、`doEnthrone` 的旬数、城数、信誉、附庸限制及天子与其他势力副作用。核对 `appointGenPost`、`dismissGenPost`、`reserveDutyChange`、`_execAppointPost` 与 `startTechResearch`、`_execResearch` 的任免门槛和研究资源先检查后扣费 | 未实点称帝，也未重新覆盖所有身份的官职槽位和研究中更换主持人的路径 |
| `general.js` | `_doRecruitWild`、`recruitWild` 的入仕、费用和防重；`poachGen` 的旧任职、分队、归属、忠诚等迁移；`checkLoyaltyThresholds` 的下野清理；`setStrategist` 的归属、同人任命和任免标志；`checkWounded` 与 `isGenWounded` 的重伤冷却边界 | 未重跑野招失败至再次成功、挖角双方后续派系变化、重伤恢复旬再遭战损的真实路径 |
| `gentry.js` | `applyFamilyLoyaltyShock` 只写所属势力匹配家族的属县并重新汇总；`_onSiegeAftermath` 校验玩家、队首与合法选项后消费待处理决定，再由 `_applySiegeAftermath` 写城池、势力和小传 | 未重跑多城战后连续弹窗、快进安民与掠夺的实际数值边界 |
