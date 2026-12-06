# 2026-12-06 外交玩家专项

- 214 魏对蜀点「要求称臣」，固定随机使蜀拒绝，双方好感 55→40，金币不动。同旬再渲染，按钮仍可点，点击只提示「本旬已行动」，好感和账目均无第二次变化。执行层 `diploDemandVassal` 和 `diploSubmitVassal` 读取势力级 `G._diploActed_wei`。 `renderDipTab` 只从当前外交关系读取 `_actedThisTurn`。复跑 `node tests/audit/full/r4-diplomacy.cjs`，修复验收加 `--verify`。
- 魏以附庸身份请求称臣获准，同旬仍可直接点「请求解除附庸」并再次结算。称臣写入势力级行动标志，独立请求只检查 12 旬冷却后才写同一标志。普通外交的关系级限制与宗主释放入口分别保留原作用域。
