# 当前游戏入口的代码清单与玩法验证边界

版本为本地 `debug/all@03c4a67`。盘点对准可玩的 HTML 入口；测试、原型、开发工具的独立启动页及报告生成器在另一层。由正式入口载入的两个开发脚本仍计入下表。

## 已经做到哪里

- 历史记录 `docs/phase0_static_scan.md` 扫描当时的 50 个文件、813 个顶层函数，筛查疑似空壳和无调用方函数。`docs/phase0_wiring_audit.md` 检查部分效果字段的产生与消费。`docs/phase0_mechanism_inventory.md` 在 214 剧本用三个种子各快进 150 旬，观察 35 个机制入口。
- 12 个机制专题已有抽查；最近的兵力核查给 24 类入口中的 9 类加过直接断言。钱和粮在该批分别实核了 4/84 和 8/17 个写点。这些计数都保留各自的单位。找不到覆盖全部规则与所有分支的签收记录。
- 当日解析入口 HTML 的所有脚本并对照 Git 中的 `src/**/*.js`，49 个 JS 文件均能对上。另有一段 HTML 内联脚本。857 个顶层函数包括函数声明和直接赋给顶层变量的函数；嵌套函数、对象方法、事件定义中的回调、脚本顶层直接执行的代码、脚本生成的按钮逻辑均需另列。静态 HTML 上另有 43 个事件属性，样式表和地图素材也需结合视觉检查。
- 在独立无头 Chrome 里，190 曹操选戏志才、214 魏选贾诩研究农桑初兴，再各从统计面板快进 5 旬，断言第 6 旬研究完成。采集脚本起止位置与调用计数，按文件合并，190 匹配到 385 个顶层函数，214 匹配到 413 个，两条路径合计 426 个不同函数。表中的数字是这次小样本的运行观察，未汇入其他测试轨迹；多数被调函数的各个分支和结果并没有独立断言。
- 可重跑命令（桌面仓库根目录）：`node --expose-internals .workbuddy/coverage-03c4a67/inventory.cjs`。脚本从 `.workbuddy/debug-all` 取源码，跨版本重跑时应注明新提交。逐函数的两剧本命中明细在同目录 `inventory.json`。

## 如何从清单走到机制签收

对每条可改变存档状态或玩家承诺的代码路径，列出触发入口、条件和写入对象，找到玩家操作、规则出处、期望结果和对应的自动断言。每条已批准规则也反向查找实现和证据，以发现应有却没有代码的功能。合法成功、非法或取消、重试、普通推进与快进、存读档按适用性各验。只读 UI 核对显示与最终结算；数据定义、动态回调、未接线与待设计项各自登记。研究缩时已有正反验收，见同目录 `2026-12-06-research-duration.md`；下一批可先围绕已定位的俘虏、册封、围城待处理项，沿产生、展示、挡旬、存读与一次结算核对，并把待定玩法交制作人和主策划判定。

## 文件清单

“顶层函数为零”同样可能包含事件选项、效果数据和对象方法。

| 游戏入口加载的源码 | 顶层函数 | 本次两条路径观测到 |
|---|---:|---:|
| `src/core/state.js` | 1 | 1 |
| `src/data/constants.js` | 0 | 0 |
| `src/data/tags.js` | 2 | 1 |
| `src/data/events.js` | 0 | 0 |
| `src/data/generals.js` | 2 | 2 |
| `src/data/state_county.js` | 0 | 0 |
| `src/data/cities.js` | 3 | 1 |
| `src/data/factions.js` | 0 | 0 |
| `src/data/general_base.js` | 0 | 0 |
| `src/data/city_base.js` | 0 | 0 |
| `src/data/faction_base.js` | 0 | 0 |
| `src/data/scenarios/214.js` | 0 | 0 |
| `src/data/scenarios/190.js` | 0 | 0 |
| `src/data/scenarios/index.js` | 0 | 0 |
| `src/core/scenario_loader.js` | 8 | 8 |
| `src/core/scenario_accessors.js` | 16 | 8 |
| `src/core/helpers.js` | 3 | 2 |
| `src/core/hubs.js` | 1 | 1 |
| `src/core/claude_ai.js` | 21 | 0 |
| `src/core/tick.js` | 5 | 5 |
| `src/core/main.js` | 2 | 2 |
| `src/core/map.js` | 53 | 48 |
| `src/chains/ethos.js` | 4 | 4 |
| `src/chains/gentry.js` | 22 | 19 |
| `src/chains/politics.js` | 56 | 42 |
| `src/chains/diplomacy.js` | 82 | 29 |
| `src/chains/economy.js` | 67 | 42 |
| `src/chains/event.js` | 10 | 7 |
| `src/chains/military.js` | 142 | 91 |
| `src/chains/general.js` | 84 | 53 |
| `src/render/notifications.js` | 17 | 4 |
| `src/render/modals.js` | 16 | 1 |
| `src/render/ui_panels.js` | 7 | 4 |
| `src/render/ceremonies.js` | 3 | 0 |
| `src/render/tooltips.js` | 15 | 3 |
| `src/render/overlay.js` | 16 | 2 |
| `src/render/map_render.js` | 7 | 5 |
| `src/render/gen_profile.js` | 13 | 0 |
| `src/render/boot_screens.js` | 40 | 13 |
| `src/render/diplo_modals.js` | 8 | 0 |
| `src/render/recruit_modals.js` | 38 | 1 |
| `src/render/tabs.js` | 19 | 8 |
| `src/render/battle_modals.js` | 17 | 0 |
| `src/render/battle_anim.js` | 11 | 0 |
| `src/render/render_cache.js` | 17 | 16 |
| `src/render/map_interaction.js` | 19 | 1 |
| `src/dev/audit.js` | 2 | 1 |
| `src/core/persist.js` | 3 | 0 |
| `project_romance_v181.html` | 5 | 1 |
| `src/dev/debug.js` | 0 | 0 |
| 合计 | 857 | 426 |
