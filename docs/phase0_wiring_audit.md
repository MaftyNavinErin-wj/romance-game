# 阶段 0 · 接线审计：哪些 key 产出了但没人读，哪些读了但永远为 0

> 2026-10-22T06:36:46.064Z · 扫描 49 个 js 文件

## 1. 科技效果

- 科技树产出的效果 key：**34** 个
- 代码读取的数字 key：**31** 个；布尔 key：**3** 个

### 1a. 读了但从来没人产出 → `getTechEffect` 永远返回 0（静默失效）

无。

### 1b. 产出了但没有任何消费方 → 研究出来不生效

- `fireCostMult`

## 2. 官职 / 朝议 buff

- 官职表产出 key：**11** 个；消费方读取 key：**14** 个

### 2a. 读取了但官职表里没有（需确认是否来自朝议 buff）

- `milBuildCost` ← src/chains/economy.js, src/render/ui_panels.js （由朝议 decree 提供，不是官职 buff —— 正常）
- `recruitWild` ← src/chains/general.js （由朝议 decree 提供，不是官职 buff —— 正常）
- `hasOwnProperty` ← src/core/tick.js （扫描伪影，忽略）

### 2b. 官职表产出但没人读

无。

### 2c. 朝议提案的 buffKey 是否会被 `getCourtDecreeBuffs` 静默丢弃

- 提案用到的 key：`recruitCost`, `upkeep`, `reinforce`, `milBuildCost`
- 接受列表：`goldProd`, `foodProd`, `recruitCost`, `reinforce`, `upkeep`, `morale`, `milBuildCost`, `recruitWild`
- **会被丢弃的**：无

## 3. 价值观五维：写入 vs 读取

| 维度 | 写入次数 | 读取次数 | 判读 |
|---|---:|---:|---|
| mandate | 13 | 10 | 正常 |
| power | 24 | 2 | **几乎不读 → 实质空转** |
| civil | 23 | 2 | **几乎不读 → 实质空转** |
| military | 6 | 4 | 正常 |
| strategy | 9 | 1 | **几乎不读 → 实质空转** |

## 4. 人工复核：名字对得上、但公式没接上的地方

自动扫描只能发现"key 不存在"。下面这几条是逐个看代码确认的语义错配，每一条都意味着某个机制在空转。

### 4.1 剧本 aiPersonality 完全没接入

190 剧本里 14 个势力各写了 5 个 AI 参数（atkThreshold / siegeThreshold / diploAggro / deployBias / budgetBias）。但 `initGame` 不把这个字段放进 `G.factions`，`scenario_loader` 也不物化它。军事 AI 用的是 `military.js:621` 里一张硬编码 4 行表，且 `AI_PERSONALITY[fid] || AI_PERSONALITY.wei` —— 不在表里的势力**全部按魏国（最好战）跑**。

### 4.2 迁民的性格守卫是死代码

`economy.js:524` 写 `const pers = fac.aiPersonality || 'balanced'; if(pers === 'reckless') return;`。`aiPersonality` 即使存在也是对象，永远不等于字符串；实际字段根本不存在，所以永远走 'balanced'。这条守卫从未生效。

### 4.3 科技「火攻秘术」研究出来没用

`constants.js:252` 定义 `effect:{fireCostMult:-0.30}`，但全仓库没有任何 `getTechEffect(fid,'fireCostMult')`。火攻消耗在 `military.js:4182/4210/4553/5321` 四处直接扣 `FIRE_COST`，不打折。

### 4.4 火攻提示里的「粮」是 undefined

`FIRE_COST` 只有 `{gold:300, wood:200}`，没有 `food` 字段；但 `battle_modals.js:198/215/441/449/1133` 都在拼接 `FIRE_COST.food`，界面上会出现「粮undefined」。

### 4.5 势力特质 traits 没人读

190/214 的 `factions[fid].traits`（暴主、凉州军、四世三公、盟主……）在 `src/` 里 0 处读取，既不影响 AI，也不影响 UI。纯装饰数据。

### 4.6 价值观的 power / civil 写完没人用

`power` 被写 24 次、只被读 2 次（两个事件条件）；`civil` 被写 23 次、只被读 2 次（迁民与火攻各一处）。外交距离 `_ethosDistance` 只算 `mandate` 与 `strategy` 两维。所以「五点价值观」实际只有三点在影响局势。

## 说明

- 本扫描只看"名字对不上"这一类空转。公式本身算错（例如恒等于 1、阈值永远达不到）不在此列，需要人工看公式。
- `getTechEffect` 对未知 key 返回 0，不报错——这就是 1a 类问题能长期潜伏的原因。