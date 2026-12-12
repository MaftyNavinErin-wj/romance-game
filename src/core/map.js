// src/core/map.js
//
// 地图基础设施 — 六边形网格 + 战争迷雾 + 寻路 + 地形。
//
// 来源:从 project_romance_v181.html 抽离(Session 3.11 / Commit 1,作为军事链抽离的前置子动作)
// 抽离方式:**只搬运,不改逻辑**(verbatim relocation,Node 脚本 line-by-line 复制 v181)。
//
// ── 抽离决策(2026-05-05 制作人 approve)──
// 选 A:hex/fog/pathfinding/terrain 单独抽到 src/core/map.js,**不归军事链**。
// 理由:
//   1. 地图基础设施(空间计算)不是军事 mechanism,**多个 chain 调它**:
//      diplomacy 调 hexDist / hkey / canSeeFactionData / FOG_VISIBLE / getKnownCityCount /
//                   getUnitNodeId
//      economy   调 hexDist / ensureCityNeighbors
//      event     调 hexNeighbors / getHexMoveCost / getUnitNodeId / hexDist / hexAstar /
//                   ensureCityNeighbors
//      gentry    调 hexDist
//      core/main.js 调 buildHexTerrain / initFog
//      core/tick.js 调 hexAstar / hexNeighbors / getHexMoveCost
//      core/claude_ai.js 调 ensureCityNeighbors / hexDist
//   2. 归军事链会造成依赖错位(其他 chain 反向调军事 → 不符合 chain 架构)
//   3. 留 v181 违背 phase 3 减重目标
// 加载顺序:作为 core 最后一个文件(core/main.js 之后,chains/* 之前)。
//   边界标准:**任何 chain 都可能调的纯空间工具 → map.js**;只有军事 AI 调用的 →
//   chains/military.js(如 aiFrontierEnemyCities)。
//
// ── 抽离范围(11 段不连续 ranges,跳过 JUNS 留 v181)──
//   M0  地图系统 section header                v181 L1404-L1408
//   M1  HEX 常量 + 工具                        v181 L1426-L1503
//        HEX_SIZE / HEX_H / HEX_COLS / HEX_ROWS const +
//        hexToPixel / pixelToHex / hkey / hparse / hexNeighbors / toCube / hexDist /
//        hexPathStr 8 funcs +
//        HEX_PATH / HEX_PATH_INNER const
//   M2  FOG 常量 + 视野 helpers                v181 L1509-L1564
//        FOG_UNEXPLORED / FOG_EXPLORED / FOG_VISIBLE / FOG_UNIT_RADIUS_BASE /
//        FOG_STEALTH_RADIUS const +
//        getUnitVisionRadius / getScoutINT 2 funcs
//   M3  fog 子系统 display formatting helpers   v181 L1567-L1613
//        fuzzyTroopDisplay / fuzzyGenDisplay 2 funcs
//        ★ 制作人 approve:不是空间计算,但输入是 fog state(模糊精度由 INT 决定),
//          是 fog 副产物,跟 fog 同 map.js 自然内聚
//   M4  fog 系统主体                           v181 L1614-L1855
//        getFogAllyFacs / canSeeFactionData / fogBFS / initFog / updateFog /
//        updateFogCitySnapshot / getFogLevel / getCityFogLevel / getKnownCityCount 9 funcs
//   M5  城市邻接(纯空间数据 init)              v181 L1857-L1868
//        ensureCityNeighbors 1 func
//        ★ 制作人 approve:`aiFrontierEnemyCities`(L1878-L1933)改归 chains/military.js
//          MIL3,本 chain 不抽(理由:函数名带 ai 前缀,只有军事 AI 调用,不符合
//          map.js"任何 chain 都可能调的纯空间工具"边界)
//   M6  地形多边形 + 几何                       v181 L1937-L2103
//        TERRAIN_POLYS const(166 行)+ pointInPoly 1 func
//   M7  buildHexTerrain                        v181 L2105-L2290
//        buildHexTerrain 1 func(186 行,大块 init)
//   M8  hexLineDraw                            v181 L2292-L2323
//        hexLineDraw 1 func
//   M9  移动 cost 常量 + 水陆 helpers           v181 L2325-L2390
//        TERRAIN_AP_COST / NAVAL_WATER_COST / NAVAL_AP / WATER_TERRAINS const +
//        isWaterHex / isUnitOnWater / getHexMoveCost / getTerrainAt / getUnitNodeId /
//        unitsContact / cityToGrid 7 funcs
//   M10 寻路                                    v181 L2405-L2521
//        calcHexPathCost / findNearestOwnCityPath / hexAstar 3 funcs +
//        _MinHeap class(在 hexAstar 内部)
//
// 函数总数:8 + 2 + 2 + 9 + 1 + 1 + 1 + 1 + 7 + 3 = **36 函数 + 17 const + 1 class**
//
// ── 留 v181 ──
//   `JUNS` const(L1410-L1424)— 12 个郡数据,phase 1 笔记标记留 v181(郡是行政划分
//      数据,不是地图基础设施;后续 sprint 等归 src/data/cities.js 一类)
//   `aiFrontierEnemyCities`(L1878-L1933)— 改归 chains/military.js MIL3(Commit 2 抽)
//      理由:函数名带 ai 前缀,只有军事 AI 调用
//
// ── 写口归属声明((a) 原则核心)──
// **本 chain 主要写口**:
//   - `G._cityNeighbors`(城市邻接 cache,ensureCityNeighbors 写)
//   - `G.fog[fid][hkey] = FOG_*`(战争迷雾 state,initFog / updateFog 写)
//   - `HEX_TERRAIN / HEX_ROAD / HEX_CITY`(地图静态数据,buildHexTerrain 内部生成,
//     v181 顶层全局)
//
// **read-only helpers**(无写口):
//   - 几何 / 寻路:hexToPixel / pixelToHex / hexDist / hexNeighbors / hexAstar /
//     getHexMoveCost / getTerrainAt / cityToGrid / pointInPoly / hexLineDraw / hexPathStr
//   - fog query:getFogLevel / getCityFogLevel / canSeeFactionData / getKnownCityCount /
//     getFogAllyFacs / fogBFS
//   - fog display:fuzzyTroopDisplay / fuzzyGenDisplay
//   - unit 节点 / 接触:getUnitNodeId / unitsContact / isWaterHex / isUnitOnWater /
//     getUnitVisionRadius / getScoutINT
//
// ── 接口风格 ──
// 全局函数 + 顶层 const(同 v181 + 已抽 src/data/ + src/core/state.js / helpers.js /
// hubs.js / claude_ai.js / tick.js / main.js + chains/* 模块共享 hoisted function 全局
// 可见,无 import/export)。
//
// `_MinHeap` 是顶层 class(在 hexAstar 内部 new),跨 classic <script> 共享
// (同 phase 3.4 验证 const 跨 script 共享原则,class 同样适用)。
//
// ── 反向调用清单 ──
//
// 本 module 被外部调用(callers):
//   - core(已抽):
//       `src/core/main.js` L181 buildHexTerrain / L353 initFog(initGame 调)
//       `src/core/tick.js` 多处调 hexAstar / hexNeighbors / getHexMoveCost(每旬)
//       `src/core/claude_ai.js` 调 ensureCityNeighbors / hexDist(_exec / ai 决策)
//   - chains(已抽):
//       diplomacy 调 hexDist / hkey / canSeeFactionData / FOG_VISIBLE / FOG_UNEXPLORED /
//                    getKnownCityCount / getUnitNodeId
//       economy   调 hexDist / ensureCityNeighbors
//       event     调 hexNeighbors / getHexMoveCost / getUnitNodeId / hexDist / hexAstar /
//                    ensureCityNeighbors
//       gentry    调 hexDist
//       military(本 session Commit 2 抽)调 大量 map.js 函数(aiFrontierEnemyCities
//                                                    自身归 military 但调 ensureCityNeighbors
//                                                    + ROAD_ADJ 等)
//   - render(留 v181 / 已抽):
//       多 render 路径调 hexToPixel / pixelToHex / hexPathStr / TERRAIN_POLYS /
//                       getFogLevel 等(SVG 渲染 + tooltip)
//   - inline backToTitle / startGame / saveGame / loadFromSlot:
//       `G.fog / G._cityNeighbors` 是 G subtree 子字段,跟随 G 自动 reset / serialize
//       `HEX_TERRAIN / HEX_ROAD / HEX_CITY` 顶层全局,backToTitle 不 reset(buildHexTerrain
//       重新生成时会覆盖)
//
// 本 module 调外部(callees):
//   - `ROAD_ADJ / ROADS / CITY_MAP / CITIES_DEF / STATE_CITIES`(已抽 src/data/cities.js)
//   - `CITY_TO_HEX_TERRAIN`(若已抽 / 留 v181)
//   - `G(状态根)`(已抽 src/core/state.js)
//   - 武将链 helpers(留 v181 等 3.12):`hasFacGen / genHasOffice`(getScoutINT 调)
//   - `getUnitTroops`(归军事链 MIL4,Commit 2 抽,但 hoisted function 跨 script 调用 OK)
//   - 数据 / 常量:`FAC / getScenarioFactions()`
//
// ── plan §二偏离记录 ──
// PLAN §三阶段 3.11(原)字面:hex/fog/pathfinding 是军事链子组(~34 函数)。
// scout 实测 + 制作人 approve 修订(2026-05-05):**单独抽到 src/core/map.js**,
// 不归军事链。理由见上方 §抽离决策。
// 实测函数数:**36 函数 + 17 const + 1 class**(master scout 估 ~34,实测多 2:
//   fuzzyTroopDisplay / fuzzyGenDisplay master scout 漏数;少 1:aiFrontierEnemyCities
//   归军事 MIL3 不进本 chain;再加 getUnitVisionRadius / getScoutINT 2 funcs 实际归
//   map.js)。
//
// scout-before-extract 第 11 次应用,scout 四件验证(p3.8 沉淀)PASS。
//
// ── script 加载顺序(制作人 2026-05-05 approve)──
// `data/* → core/state → helpers → hubs → claude_ai → tick → main → map →
//  chains/* → render/* → inline`
// **本文件作为 core 最后一个文件**(core/main.js 之后,chains/* 之前)。
// 已抽 chains/* 大量调本 module 的 hoisted function,运行时 OK(classic <script>
// 加载完后才执行 initGame,所有 hoisted function 全局可见)。
//
// ── 模板说明(map.js 不是 chain,而是 core 基础设施)──
// 区别于 chains/*.js:
//   - map.js 是**横切基础设施**,被多 chain 调用,无写 G subtree 的 chain-specific
//     state(G.fog / G._cityNeighbors 是横切 state,跟 G.cities 同级)
//   - 不需要 chain 模板 6 项 header 中的"写口归属落在 G 的哪条 chain subtree";
//     本 module 的"写口归属"是横切 cache + render 数据,不归任何 chain
//   - 反向调用清单同样列出,因 hoisted function 跨 chain/core 调用复杂度类似

// ════════════════════════════════════════════════════════════════════
// ── M0 地图系统 section header (v181 L1404-L1408) ──
// ════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════
// 地图系统 v4.0 — 六边形网格（Hex Grid）
// SVG viewBox: 0 0 960 740
// 平顶六边形（flat-top），axial坐标系 (q, r)
// ═══════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════════════
// ── M1 HEX 常量 + 工具 (v181 L1426-L1503) ──
// ════════════════════════════════════════════════════════════════════

// ─── Hex 常量 ───
const HEX_SIZE = 6;                          // hex半径(px) — 中心到顶点
const HEX_H = Math.sqrt(3) * HEX_SIZE;      // hex高 ≈ 19.05
const HEX_COLS = 102, HEX_ROWS = 68;        // 网格尺寸 — 约6936个hex
// ─── Hex 坐标工具 ───
// 平顶 flat-top hex: axial (q, r)
// 偶数列 offset (col, row) ↔ axial 转换
// 我们使用 offset 坐标存储: (col, row)，偶数列不偏移，奇数列向下偏半行

/** offset → pixel 中心 */
function hexToPixel(col, row) {
  const x = col * HEX_SIZE * 1.5 + HEX_SIZE + 8;  // +8 左边距
  const y = row * HEX_H + (col % 2 ? HEX_H / 2 : 0) + HEX_H / 2 + 4; // +4 上边距
  return { x, y };
}

/** pixel → 最近hex (col, row) — 暴力搜最近hex中心 */
function pixelToHex(px, py) {
  // 粗算大致col/row范围，然后在±3范围内暴力搜最近
  const approxCol = Math.round((px - 8 - HEX_SIZE) / (HEX_SIZE * 1.5));
  const approxRow = Math.round((py - 4 - HEX_H / 2) / HEX_H);
  let bestC = 0, bestR = 0, bestD = Infinity;
  for (let dc = -3; dc <= 3; dc++) {
    for (let dr = -3; dr <= 3; dr++) {
      const cc = approxCol + dc, rr = approxRow + dr;
      if (cc < 0 || cc >= HEX_COLS || rr < 0 || rr >= HEX_ROWS) continue;
      const p = hexToPixel(cc, rr);
      const d = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d < bestD) { bestD = d; bestC = cc; bestR = rr; }
    }
  }
  return { col: bestC, row: bestR };
}

/** hex key string */
function hkey(col, row) { return col + ',' + row; }
function hparse(k) { const p = k.split(','); return { col: +p[0], row: +p[1] }; }

/** 六邻居 (flat-top offset coordinates) */
function hexNeighbors(col, row) {
  const parity = col & 1; // 0=even, 1=odd
  const dirs = parity
    ? [[-1,0],[1,0],[0,-1],[0,1],[-1,1],[1,1]]    // odd col
    : [[-1,-1],[1,-1],[0,-1],[0,1],[-1,0],[1,0]];  // even col
  const result = [];
  for (const [dc, dr] of dirs) {
    const nc = col + dc, nr = row + dr;
    if (nc >= 0 && nc < HEX_COLS && nr >= 0 && nr < HEX_ROWS)
      result.push({ col: nc, row: nr });
  }
  return result;
}

/** offset坐标 → cube坐标（hex网格通用转换） */
function toCube(col, row) {
  const x = col;
  const z = row - (col - (col & 1)) / 2;
  return [x, -x - z, z];
}

/** hex 距离 (offset → cube → Manhattan/2) */
function hexDist(c1, r1, c2, r2) {
  const [x1, y1, z1] = toCube(c1, r1);
  const [x2, y2, z2] = toCube(c2, r2);
  return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2), Math.abs(z1 - z2));
}

/** hex SVG 路径 (flat-top, centered at origin) */
function hexPathStr(size) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 180 * (60 * i);
    pts.push(`${(size * Math.cos(angle)).toFixed(2)},${(size * Math.sin(angle)).toFixed(2)}`);
  }
  return 'M' + pts.join('L') + 'Z';
}
const HEX_PATH = hexPathStr(HEX_SIZE);
const HEX_PATH_INNER = hexPathStr(HEX_SIZE * 0.92);

// ════════════════════════════════════════════════════════════════════
// ── M2 FOG 常量 + 视野 helpers (v181 L1509-L1565) ──
// ════════════════════════════════════════════════════════════════════

const FOG_UNEXPLORED = 0, FOG_EXPLORED = 1, FOG_VISIBLE = 2;
const FOG_UNIT_RADIUS_BASE = 3, FOG_STEALTH_RADIUS = 1;
const FOG_CITY_RADIUS = { large: 7, medium: 5, small: 4 };
const FOG_CONTROL_RADIUS = { large: 10, medium: 7, small: 5 };

function invalidateTerritoryCache() {
  if (typeof _ovTerritoryCache !== 'undefined') _ovTerritoryCache = null;
  if (typeof _ovTerritoryTurn !== 'undefined') _ovTerritoryTurn = -1;
}

/** ★ v95: 部队视野范围 = 基础3 + INT加成（部队中最高INT武将）
 *  INT >= 90 → +2（视野5）
 *  INT >= 75 → +1（视野4）
 *  INT <  75 → +0（视野3）
 *  ambush 状态固定为 FOG_STEALTH_RADIUS(1)
 *  camp 状态使用正常视野计算（v137: 扎营不再降低视野）
 */
function getUnitVisionRadius(unit) {
  if (unit.status === 'ambush') return FOG_STEALTH_RADIUS;
  let maxInt = 0;
  (unit.squads || []).forEach(sq => {
    const g = GEN_MAP[sq.genName];
    if (g && g.int > maxInt) maxInt = g.int;
  });
  let bonus = 0;
  if (maxInt >= 90) bonus = 2;
  else if (maxInt >= 75) bonus = 1;
  // SKILL_INLINE: guimou — 郭嘉鬼谋：部队视野+1
  const _guojiaVision = unit.squads.some(sq => sq.genName === '郭嘉') ? 1 : 0;
  // ★ v132 E1: 探子回报临时视野加成
  const _scoutVisionBonus = (unit._scoutBonus && unit._scoutBonus.expiresAt > G.turn) ? unit._scoutBonus.radius : 0;
  return FOG_UNIT_RADIUS_BASE + bonus + getTechEffect(unit.fac, 'visionBonus') + _guojiaVision + _scoutVisionBonus; // ★ v115: 斥候网
}

/**
 * v97: 情报精度——目标敌方部队被哪些己方部队视野覆盖，取覆盖者中最高INT
 * 城市视野不提供情报精度（只提供存在感知，INT=0）
 */
function getScoutINT(targetUnit) {
  const tq = targetUnit.hq ?? 0, tr = targetUnit.hr ?? 0;
  let maxInt = 0;
  // ★ v132 E1: precise scout bonus → INT=100（精确情报）
  let hasPrecise = false;
  G.units.forEach(u => {
    if (u.fac !== G.playerFac) return;
    if (getUnitTroops(u) <= 0) return;
    const radius = getUnitVisionRadius(u);
    if (hexDist(u.hq ?? 0, u.hr ?? 0, tq, tr) <= radius) {
      // 检查precise scout bonus
      if (u._scoutBonus && u._scoutBonus.precise && u._scoutBonus.expiresAt > G.turn) hasPrecise = true;
      (u.squads || []).forEach(sq => {
        const g = GEN_MAP[sq.genName];
        if (g && g.int > maxInt) maxInt = g.int;
      });
    }
  });
  if (hasPrecise) maxInt = Math.max(maxInt, 100); // 精确情报等同INT100
  // SKILL_INLINE: jijian — 田丰·极谏：当官时己方情报精度+2
  if(hasFacGen(G.playerFac, '田丰') && genHasOffice('田丰', G.playerFac)) maxInt += 2;
  // SKILL_INLINE: jingong_scout — 钟会·矜功：目标部队有钟会时，侦查INT阈值+15（等效降低精度）
  if(targetUnit.squads && targetUnit.squads.some(sq => sq.genName === '钟会')) maxInt -= 15;
  return Math.max(0, maxInt);
}

// ════════════════════════════════════════════════════════════════════
// ── M3 fog 子系统 display formatting helpers (v181 L1567-L1611) ──
// ════════════════════════════════════════════════════════════════════

/**
 * v97: 兵力模糊显示（纯显示层，不改底层数据）
 * @param {number} real 真实兵力
 * @param {number} intVal 观察方INT
 * @returns {string} 模糊后的显示文字
 */
function fuzzyTroopDisplay(real, intVal) {
  if (intVal >= 90) return fmt(real);
  if (intVal >= 75) {
    // 四舍五入到千
    const r = Math.round(real / 1000) * 1000;
    return '约' + (r >= 10000 ? (r / 10000).toFixed(1) + '万' : fmt(r));
  }
  if (intVal >= 60) {
    // 四舍五入到5000
    const r = Math.round(real / 5000) * 5000;
    if (r === 0) return '约数千';
    return '约' + (r >= 10000 ? (r / 10000).toFixed(1) + '万' : fmt(r));
  }
  // <60: 四舍五入到万
  const r = Math.round(real / 10000) * 10000;
  if (r === 0) return '约数千';
  return '约' + (r / 10000).toFixed(0) + '万余';
}

/**
 * v97: 武将识别模糊
 * @param {Object} unit 敌方部队
 * @param {number} intVal 观察方INT
 * @returns {string} 模糊后的武将名显示
 */
function fuzzyGenDisplay(unit, intVal) {
  const squads = unit.squads || [];
  if (!squads.length) return '不明将领';
  const main = squads[0]?.genName || '?';
  if (intVal >= 75) {
    // 主将+副将
    return squads.map(sq => sq.genName || '?').join('/');
  }
  if (intVal >= 60) {
    // 仅主将
    return main + '部';
  }
  return '不明将领';
}

// ════════════════════════════════════════════════════════════════════
// ── M4 fog 系统主体 (v181 L1613-L1851) ──
// ════════════════════════════════════════════════════════════════════

/** 获取fid的视野共享来源列表（含盟友+附庸） */
function getFogAllyFacs(fid) {
  const result = [fid];
  getScenarioFactions().forEach(other => {
    if (other === fid) return;
    const d = G.diplo?.[`${fid}-${other}`];
    if (!d) return;
    // 盟友：双向共享
    if (d.status === 'ally') { result.push(other); return; }
    // 宗主看附庸视野（fid是宗主，other是附庸）
    if (d.status === 'vassal' && d.suzerain === fid) { result.push(other); }
  });
  return result;
}

function isEnemyAmbushHidden(unit) {
  return unit.status === 'ambush' && !canSeeFactionData(G.playerFac, unit.fac);
}

/** 判断fid是否能看到otherfid的数据（己方/盟友/自己的附庸） */
function canSeeFactionData(fid, otherFid) {
  if (fid === otherFid) return true;
  const d = G.diplo?.[`${fid}-${otherFid}`];
  if (!d) return false;
  if (d.status === 'ally') return true;
  // 宗主可看附庸数据
  if (d.status === 'vassal' && d.suzerain === fid) return true;
  return false;
}

/** 从一个中心hex做BFS扩散半径r，收集所有覆盖的hex keys */
const _fogBfsCache = {};
function fogBFS(col, row, radius) {
  const cacheKey = `${col},${row},${radius}`;
  if (_fogBfsCache[cacheKey]) return _fogBfsCache[cacheKey].slice();
  const result = [hkey(col, row)];
  if (radius <= 0) { _fogBfsCache[cacheKey] = result; return result.slice(); }
  const visited = new Set(result);
  let frontier = [{col, row}];
  for (let d = 0; d < radius; d++) {
    const next = [];
    for (const f of frontier) {
      for (const nb of hexNeighbors(f.col, f.row)) {
        const k = hkey(nb.col, nb.row);
        if (!visited.has(k)) {
          visited.add(k);
          result.push(k);
          next.push(nb);
        }
      }
    }
    frontier = next;
  }
  _fogBfsCache[cacheKey] = result;
  return result.slice();
}

function getCityVisionRadius(def) {
  return (FOG_CITY_RADIUS[def.size] || 4) + (def.isCapital ? 1 : 0);
}

function getCityControlRadius(def) {
  return (FOG_CONTROL_RADIUS[def.size] || 5) + (def.isCapital ? 2 : 0);
}

function setCityFogSnapshot(fid, cityId, turn, overwrite) {
  const city = G.cities?.[cityId];
  if (!city) return;
  if (!G.fogSnap[fid]) G.fogSnap[fid] = {};
  if (overwrite || !G.fogSnap[fid][cityId]) G.fogSnap[fid][cityId] = { fac: city.fac, turn };
}

function markFogControlKnown(fid, cityId) {
  if (!G.fogControlKnown) G.fogControlKnown = {};
  if (!G.fogControlKnown[fid]) G.fogControlKnown[fid] = {};
  G.fogControlKnown[fid][cityId] = true;
}

function markFogKeyExplored(fid, fog, k, turn) {
  if ((fog[k] ?? FOG_UNEXPLORED) === FOG_UNEXPLORED) fog[k] = FOG_EXPLORED;
}

function collectFactionCityVisionKeys(allyFacs) {
  const visibleKeys = new Set();
  CITIES_DEF.forEach(def => {
    const city = G.cities[def.id];
    if (!city || !allyFacs.includes(city.fac)) return;
    fogBFS(def.q, def.r, getCityVisionRadius(def)).forEach(k => {
      const terrain = HEX_TERRAIN[k] || 'plain';
      if (terrain === 'coastal_water' || terrain === 'deep_water') return;
      visibleKeys.add(k);
    });
  });
  return visibleKeys;
}

function markCityAreaExplored(fid, fog, cityId, turn, radius, opts) {
  const def = CITY_MAP?.[cityId];
  if (!def) return;
  const knownCityIds = opts?.knownCityIds || null;
  const grantControl = opts?.grantControl !== false;
  fogBFS(def.q, def.r, radius ?? getCityVisionRadius(def)).forEach(k => {
    const terrain = HEX_TERRAIN[k] || 'plain';
    if (terrain === 'coastal_water' || terrain === 'deep_water') return;
    const hexCityId = HEX_CITY[k];
    if (hexCityId && hexCityId !== cityId && knownCityIds && !knownCityIds.has(hexCityId)) return;
    markFogKeyExplored(fid, fog, k, turn);
  });
  markFogKeyExplored(fid, fog, hkey(def.q, def.r), turn);
  setCityFogSnapshot(fid, cityId, turn, false);
  if (grantControl) markFogControlKnown(fid, cityId);
}

function markKnownControlAreasExplored(fid, fog, allyFacs) {
  const knownCityIds = new Set();
  CITIES_DEF.forEach(def => {
    const city = G.cities[def.id];
    if (!city) return;
    const isOwnIntel = allyFacs.includes(city.fac);
    const cityFogLv = fog[hkey(def.q, def.r)] ?? FOG_UNEXPLORED;
    const hasControlIntel = !!G.fogControlKnown?.[fid]?.[def.id] && cityFogLv >= FOG_EXPLORED;
    if (isOwnIntel || hasControlIntel) knownCityIds.add(def.id);
  });
  CITIES_DEF.forEach(def => {
    if (!knownCityIds.has(def.id)) return;
    markCityAreaExplored(fid, fog, def.id, G.turn, getCityControlRadius(def), { knownCityIds });
  });
}

function markRoadAdjacentEnemyCitiesExplored(fid, fog, allyFacs, turn) {
  const knownFacs = allyFacs || [fid];
  const ownedDefs = CITIES_DEF.filter(def => knownFacs.includes(G.cities[def.id]?.fac));
  const adjacentEnemyCities = new Set();
  ownedDefs.forEach(def => {
    (ROAD_ADJ[def.id] || []).forEach(nbId => {
      const nbCity = G.cities[nbId];
      if (nbCity && !knownFacs.includes(nbCity.fac)) adjacentEnemyCities.add(nbId);
    });
  });
  adjacentEnemyCities.forEach(cityId => {
    const def = CITY_MAP?.[cityId];
    markCityAreaExplored(fid, fog, cityId, turn, def ? getCityControlRadius(def) : undefined);
  });
}

/** 初始化迷雾数据（新游戏 or 旧存档兼容） */
function initFog() {
  G.fog = {};
  G.fogSnap = {};
  G.fogControlKnown = {};
  ensureInitialCityFacs();
  getScenarioFactions().forEach(fid => {
    G.fog[fid] = {};
    G.fogSnap[fid] = {};
    G.fogControlKnown[fid] = {};
    // 只有己方城市位置开局标记explored（远方城市保持unexplored）
    CITIES_DEF.forEach(def => {
      const city = G.cities[def.id];
      if (city && city.fac === fid) {
        G.fog[fid][hkey(def.q, def.r)] = FOG_EXPLORED;
        markFogControlKnown(fid, def.id);
      }
    });
  });
  // 计算各势力初始视野（己方领地→visible）
  getScenarioFactions().forEach(fid => updateFog(fid));

  // 开局补充：把与己方visible区域相邻的敌方城市，其整个辖区设为explored
  // 逻辑：你知道京口在边境旁，你也知道它大致控制多大范围——但不知道谁控制
  getScenarioFactions().forEach(fid => {
    const fog = G.fog[fid];
    markRoadAdjacentEnemyCitiesExplored(fid, fog, getFogAllyFacs(fid), 0);
    // 快照：visible和explored城市都建立归属快照
    for (const k in fog) {
      if (fog[k] >= FOG_EXPLORED && HEX_CITY[k]) {
        const cityId = HEX_CITY[k];
        setCityFogSnapshot(fid, cityId, 0, false);
      }
    }
  });
}

/** 每旬调用：更新fid的迷雾状态 */
function updateFog(fid) {
  const fog = G.fog[fid];
  if (!fog) return;
  // Step 1: 所有 visible(2) → explored(1)
  for (const k in fog) {
    if (fog[k] === FOG_VISIBLE) fog[k] = FOG_EXPLORED;
  }
  // Step 2: 收集所有视野源（己方+盟友+附庸）
  const allyFacs = getFogAllyFacs(fid);
  const visibleKeys = new Set();

  // Step 2a: 城市视野。不要复用 overlay 的 territory map；它会把全地图可通行区域回填到最近城市，
  // 适合势力覆盖层，不适合 fog visible 判定。
  collectFactionCityVisionKeys(allyFacs).forEach(k => visibleKeys.add(k));

  // Step 2a.5: 己方/盟友及已知城市控制半径至少保持 explored。visible 代表当前实时视野；
  // explored 代表有界的旧情报范围，避免已知城市周边因不在当前视野内退回 unexplored。
  markKnownControlAreasExplored(fid, fog, allyFacs);

  // Step 2b: 部队视野
  for (const srcFid of allyFacs) {
    G.units.forEach(unit => {
      if (unit.fac !== srcFid) return;
      const radius = getUnitVisionRadius(unit);
      fogBFS(unit.hq ?? 0, unit.hr ?? 0, radius).forEach(k => visibleKeys.add(k));
    });
  }

  // Step 3: 设置可见，更新快照
  for (const k of visibleKeys) {
    fog[k] = FOG_VISIBLE;
    // 如果该hex有城市，更新快照
    if (HEX_CITY[k]) {
      const cityId = HEX_CITY[k];
      setCityFogSnapshot(fid, cityId, G.turn, true);
      markFogControlKnown(fid, cityId);
    }
  }

  // Step 3.5 ★ v116: 细作探报持续揭雾
  if (G.scoutReveals) {
    G.scoutReveals.filter(sr => sr.fid === fid && sr.expiresAt > G.turn).forEach(sr => {
      _applyScoutReveal(fid, sr.cityId);
    });
  }

  // Step 4 (v111): 己方城市的ROADS邻接敌城 → explored（城市hex+领地范围）
  // 解决"攻下新城后看不到下一个敌城→AI不进攻"的根因
  // 用ROADS邻接而非territory hex边界，避免无限BFS回填导致半张地图都变explored
  markRoadAdjacentEnemyCitiesExplored(fid, fog, allyFacs, G.turn);

  if (typeof invalidateFogCache === 'function') invalidateFogCache();
}

/** C4: 城市易主时更新所有能看到该城的势力快照 */
function updateFogCitySnapshot(cityId, newFac) {
  const cdef = CITY_MAP?.[cityId];
  if (!cdef) return;
  invalidateTerritoryCache();
  const k = hkey(cdef.q, cdef.r);
  getScenarioFactions().forEach(fid => {
    if (!G.fog?.[fid]) return;
    // 只有当前visible的势力才能感知城市易主，explored不应该更新（情报过时）
    const fogLv = G.fog[fid][k] ?? FOG_UNEXPLORED;
    if (fogLv === FOG_VISIBLE) {
      if (!G.fogSnap[fid]) G.fogSnap[fid] = {};
      G.fogSnap[fid][cityId] = { fac: newFac, turn: G.turn };
    }
  });
  invalidateFogCache(); // 颜色可能变化，清除渲染缓存
}

/** 查询某hex对fid的可见度 */
function getFogLevel(fid, col, row) {
  return G.fog?.[fid]?.[hkey(col, row)] ?? FOG_UNEXPLORED;
}

/** 查询某城市对fid的可见度（基于城市hex位置） */
function getCityFogLevel(fid, cityId) {
  const cdef = CITY_MAP?.[cityId];
  if (!cdef) return FOG_UNEXPLORED;
  return getFogLevel(fid, cdef.q, cdef.r);
}

function ensureInitialCityFacs() {
  if (!G.initialCityFac) G.initialCityFac = {};
  CITIES_DEF.forEach(def => {
    if (!G.initialCityFac[def.id]) G.initialCityFac[def.id] = def.fac || 'none';
  });
}

function getInitialCityFac(cityId) {
  ensureInitialCityFacs();
  return G.initialCityFac?.[cityId] || CITY_MAP?.[cityId]?.fac || 'none';
}

function getKnownCityFac(viewerFid, cityId) {
  const level = getCityFogLevel(viewerFid, cityId);
  if (level === FOG_VISIBLE) return G.cities?.[cityId]?.fac || 'none';
  if (level === FOG_EXPLORED) return G.fogSnap?.[viewerFid]?.[cityId]?.fac || getInitialCityFac(cityId);
  return 'none';
}

/** 获取fid对某城市的已知归属：visible=实时，explored=旧情报或开局归属，unexplored=未知 */
/** 计算fid已知的某势力城市数量（可见+快照） */
function getKnownCityCount(viewerFid, targetFid) {
  let count = 0;
  CITIES_DEF.forEach(def => {
    if (getKnownCityFac(viewerFid, def.id) === targetFid) count++;
  });
  return count;
}


// Mutates CITIES_DEF (from src/data/cities.js): adds x/y pixel coords to each city
// 兼容旧代码: city.x / city.y 从 hex 坐标计算
CITIES_DEF.forEach(c => {
  const p = hexToPixel(c.q, c.r);
  c.x = p.x; c.y = p.y;
});

// ════════════════════════════════════════════════════════════════════
// ── M5 城市邻接 ensureCityNeighbors (v181 L1857-L1868) ──
// ════════════════════════════════════════════════════════════════════

function ensureCityNeighbors() {
  if(G._cityNeighbors) return;
  G._cityNeighbors = {};
  const allCityIds = new Set(Object.keys(G.cities));
  allCityIds.forEach(cityId=>{ G._cityNeighbors[cityId] = []; });
  ROADS.forEach(([a,b])=>{
    if(allCityIds.has(a) && allCityIds.has(b)){
      if(!G._cityNeighbors[a].includes(b)) G._cityNeighbors[a].push(b);
      if(!G._cityNeighbors[b].includes(a)) G._cityNeighbors[b].push(a);
    }
  });
}

// ════════════════════════════════════════════════════════════════════
// ── M6 地形多边形 + pointInPoly (v181 L1937-L2103) ──
// ════════════════════════════════════════════════════════════════════

const TERRAIN_POLYS = [
  // ══════ 不可通行绝壁 (impassable) ══════
  // 秦岭主脊（汉中以北，天水-洛阳之间的屏障）
  {type:'impassable', pts:'192,280 216,275 246,278 276,282 306,288 335,294 365,300 383,295 371,310 341,308 312,302 276,296 240,292 210,290 186,290'},
  // 太行山脊（晋阳-邺城之间）
  {type:'impassable', pts:'383,110 393,105 402,100 412,106 421,118 425,132 419,148 413,160 405,155 399,140 393,125 386,118'},
  // 武夷山脉（会稽→番禺方向的东南大山脉，南北走向）
  {type:'impassable', pts:'694,462 717,455 739,465 744,488 732,510 715,525 699,540 688,555 682,545 684,520 691,500 688,482 691,470'},
  // 武夷山南段（连接南岭东端）
  {type:'mountain', pts:'670,548 694,540 711,550 715,572 703,592 684,600 667,590 660,572 664,558'},
  // 闽越山地（武夷山以东，海岸线以西的崎岖山区）
  {type:'mountain', pts:'703,465 727,458 747,470 751,495 739,518 723,535 705,545 694,530 696,510 699,490 696,475'},
  // 岭南丘陵（番禺-豫章之间的广东丘陵）
  {type:'hill', pts:'596,570 628,562 658,568 670,588 660,608 634,615 608,608 592,590'},
  // 南岭山脉（交州/番禺北屏障，东西走向，东端连接武夷山南段）
  {type:'impassable', pts:'347,560 383,555 419,550 455,548 491,550 526,555 562,560 598,565 622,572 646,578 664,580 670,595 646,600 610,592 574,585 538,578 503,570 467,568 431,568 395,570 365,575 347,575'},
  // 大巴山（巴中-汉中之间的一段绝壁）
  {type:'impassable', pts:'216,355 234,348 252,350 261,360 254,372 238,375 222,370 214,362'},
  // 岷山（成都西北方向的高山屏障）
  {type:'impassable', pts:'133,380 147,372 162,376 168,390 162,405 147,410 133,404 127,392'},

  // ══════ 可通行山地 (mountain) ══════
  // 秦岭南麓（汉中北侧山区，有道路穿过）
  {type:'mountain', pts:'168,265 228,255 300,265 353,278 383,290 407,305 383,320 335,318 288,310 240,300 204,295 168,285'},
  // 秦岭北麓
  {type:'mountain', pts:'204,250 252,240 312,246 359,258 401,268 419,276 401,288 359,282 312,270 264,262 222,260'},
  // 太行山东麓（丘陵过渡）
  {type:'mountain', pts:'431,100 449,105 461,120 464,142 457,162 449,175 437,180 429,195 421,205 413,195 419,175 425,160 429,148 425,128 426,112'},
  // 太行山西麓
  {type:'mountain', pts:'359,108 374,102 386,108 381,126 374,145 365,158 357,168 347,162 350,145 352,128 352,118'},
  // 太行山南段（洛阳北方，连接中原丘陵）
  {type:'mountain', pts:'405,182 419,178 431,185 433,200 425,215 413,218 401,210 398,198'},
  // 蜀道山区（成都-梓潼-汉中之间）
  {type:'mountain', pts:'180,340 210,328 240,335 270,345 276,365 258,380 228,385 202,378 183,365 178,352'},
  // 巫山（夷陵西侧山区）
  {type:'mountain', pts:'300,390 324,380 350,386 365,400 359,418 338,428 314,422 297,410 294,398'},
  // 大别山（合肥西南，武昌-合肥之间）
  {type:'mountain', pts:'526,320 556,312 584,318 598,335 588,352 562,358 536,350 524,338'},
  // 西凉山地（姑臧周围）
  {type:'mountain', pts:'49,170 85,158 127,155 150,165 159,185 144,205 115,215 82,212 59,200 47,185'},
  // 陇山（西凉山地到天水之间，填补空白）
  {type:'mountain', pts:'67,215 97,210 130,218 156,230 168,250 162,268 142,275 115,270 85,260 67,245 63,228'},
  // 祁连山余脉（天水以西到左边界）
  {type:'impassable', pts:'37,240 59,232 70,248 67,268 55,282 37,288 23,278 19,260'},
  // 燕山（蓟城北方屏障，东西横亘，覆盖r=7~10区域）
  {type:'mountain', pts:'324,80 371,72 419,68 467,65 514,68 550,72 586,78 610,85 622,98 598,105 562,100 526,95 491,92 455,90 419,88 383,90 347,95 329,92'},
  // 燕山东段（蓟城-北平之间）
  {type:'mountain', pts:'586,72 622,68 652,78 664,92 652,105 628,108 598,100'},
  // 五岭余脉（番禺-交州间）
  {type:'mountain', pts:'359,560 401,558 443,555 485,558 520,562 538,575 514,585 479,580 443,575 407,575 374,572'},
  // 武陵山麓（武陵周边，避免荆南山地城周围全为平原）
  {type:'hill', pts:'371,462 407,455 439,466 455,492 445,518 414,530 383,520 365,494'},
  // 南中山地（建宁周围，成都-建宁-交州路线上的崎岖山区）
  {type:'mountain', pts:'115,490 144,480 180,485 210,500 216,525 204,548 174,560 142,555 118,535 109,510'},
  // 南中东部山区（建宁-交州之间）
  {type:'mountain', pts:'228,550 264,540 300,545 324,560 318,582 288,592 258,585 234,570'},
  // 成都-永安间山地（巫山南麓延伸）
  {type:'mountain', pts:'198,440 234,435 270,442 288,460 282,482 258,495 228,498 204,488 192,468'},
  // 长沙丘陵（长沙周围的江南丘陵地带）
  // 长沙北侧丘陵（保留江南丘陵，但让出长沙/湘水谷地）
  {type:'hill', pts:'473,505 509,500 546,506 562,520 548,532 511,528 477,522'},

  // ══════ 丘陵 (hill) ══════
  // 中原丘陵（许昌-洛阳之间的缓丘）
  {type:'hill', pts:'395,200 431,195 467,200 485,218 473,238 440,245 407,240 393,225 389,212'},
  // 伏牛山东麓/颍川丘陵（许昌西南-新野北侧，可通行丘陵）
  // 颍川西南丘陵（许昌城位留作平原）
  {type:'hill', pts:'420,276 452,264 478,270 490,290 470,306 436,298 416,288'},
  // 汝南北侧浅丘（许昌东南，不覆盖寿春/合肥）
  {type:'hill', pts:'500,295 532,288 562,294 574,312 558,328 526,330 498,318'},
  // 荆北丘陵（襄阳周围）
  {type:'hill', pts:'383,340 413,332 443,338 461,355 449,370 419,378 393,372 377,358'},
  // 淮南丘陵（合肥-寿春一带）
  {type:'hill', pts:'574,275 604,270 631,278 641,295 628,310 598,315 574,308 566,292'},
  // 江南丘陵（建业南方）
  {type:'hill', pts:'650,408 686,400 724,410 738,430 724,450 688,458 658,446 646,428'},
  // 陇西丘陵（天水东侧）
  {type:'hill', pts:'207,240 238,232 264,238 273,255 258,268 230,270 210,260'},
  // 冀南丘陵
  {type:'hill', pts:'437,155 467,148 497,155 505,172 491,188 461,192 440,182 433,168'},

  // ══════ 平原 (plain) ══════
  // 关中平原（洛阳-河东）
  {type:'plain', pts:'300,190 341,182 381,188 413,195 429,215 417,240 383,252 345,248 309,238 294,220 294,205'},
  // 华北平原（邺城-许昌-青州大平原）
  {type:'plain', pts:'449,140 514,135 580,142 634,158 646,180 634,210 610,240 574,260 532,270 491,265 461,250 443,230 437,200 440,170 445,150'},
  // 江汉平原（荆州一带）
  {type:'plain', pts:'407,390 443,385 485,392 514,410 512,435 488,450 449,452 417,445 398,428 393,408'},
  // 成都平原
  {type:'plain', pts:'150,408 180,398 216,405 238,420 242,445 226,462 195,468 166,460 144,442 142,422'},

  // ══════ 内陆湖泊 ══════
  // 洞庭湖、鄱阳湖、太湖在当前hex尺度和底图上不作为硬water面处理；
  // 对应水系由RIVERS表达，避免把城市/陆路误判为湖面。

  // ══════ 海洋 (water) — 统一海岸线polygon，基于真实中国海岸弧度 ══════
  // 渤海湾凹入→山东半岛突出→黄海→长江口微凸→杭州湾凹入→
  // 浙闽海岸→福建大幅内收→广东最深凹入→珠江口回弹→南海
  {type:'water', pts:'812,13 812,23 812,33 803,49 790,54 780,70 766,78 778,92 784,104 798,116 815,130 834,144 840,160 826,176 822,192 832,210 836,232 850,255 858,280 854,302 842,322 824,340 810,358 806,378 820,402 840,426 862,448 842,468 804,488 768,506 735,525 710,548 695,575 690,604 700,632 720,660 755,690 1075,750 1075,0'},
  // 东北近海补水（北海/琅琊以东，避免地图右上缘被判作大片平原）
  {type:'water', pts:'770,48 806,44 846,70 874,112 878,160 856,194 822,200 806,168 815,132 790,102 765,78'},
  // 黄海西缘补水（东海/琅琊东北侧，避免海岸外侧残留平原格）
  {type:'water', pts:'792,92 836,100 872,138 878,190 858,232 824,246 798,222 792,178 804,132'},
  // 南海补充（交州/番禺正南方海域，与主海岸线polygon底部衔接）
  // 南海补充（斜切海岸线底部→番禺以南→交州以南，与主海岸线衔接）
  {type:'water', pts:'742,704 790,708 840,716 1075,740 1075,750 760,742 720,732'},
  // 岭南东南外海（番禺东南，压掉边缘空白平原）
  {type:'water', pts:'650,650 690,668 720,700 700,720 655,708 620,684 622,662'},
  // 东南近海（豫章以南～番禺以东，斜切至南海，无直角）
  // 西界从会稽(y≈470)沿武夷山东麓内收，到珠江口斜切向西南至番禺东方
  {type:'water', pts:'846,478 865,500 872,530 862,560 842,590 812,620 780,646 750,670 720,690 700,682 710,660 735,630 760,598 790,560 818,520 836,492'},

  // ══════ 边界不可通行 (impassable) ══════
  // 北方塞外（上边界，延伸覆盖到燕山脚下，x>700留给渤海水域）
  {type:'impassable', pts:'-70,0 765,0 765,42 670,48 622,52 550,48 479,40 407,42 335,50 264,62 192,72 121,82 49,92 -11,105 -70,120'},
  // Northeast off-map land: visible bitmap land should be blocked cliffs, not sea.
  {type:'impassable', prio:8, pts:'760,42 900,42 1075,0 1075,338 950,336 888,306 842,304 824,250 804,230 788,190 790,140 786,100 766,78'},
  // 西北边塞补丁（武威东北缘，压掉地图边界残留平原）
  {type:'impassable', pts:'150,72 205,62 270,66 304,96 288,130 230,145 174,132 142,102'},
  // 左上西域（姑臧以西以北，大面积封死）
  {type:'impassable', pts:'-70,120 25,100 61,120 70,155 67,190 59,220 49,250 37,280 31,310 37,340 49,370 61,400 -70,400'},
  // 青藏高原东缘（天水-成都以西的大面积高山）
  // 覆盖范围稍大于城市，确保无plain缝隙
  {type:'impassable', pts:'52,220 72,210 96,218 118,238 136,270 148,310 150,350 147,390 142,430 134,460 120,470 102,455 82,430 62,400 52,365 45,330 42,292 45,260 48,235'},
  // 左中（成都以西，岷山延伸）— 右边缘到x≈165~180，无缝连接岷山impassable
  {type:'impassable', pts:'-70,400 61,400 97,408 127,425 142,455 147,485 144,510 139,535 127,558 106,578 79,588 31,595 -70,600'},
  // 左下（建宁以西以南到底部）— 封死整个左下角
  {type:'impassable', pts:'-70,600 25,590 73,585 103,575 127,590 144,618 150,648 142,672 109,685 49,695 -70,710'},
  // 南方蛮荒带（交州/番禺以南到地图底部）— 左端起y=680确保与左下polygon无缝
  {type:'impassable', pts:'-70,678 -70,745 720,745 720,700 705,670 596,662 467,662 371,664 288,666 192,670 109,674 49,676 -23,676'},
  // 西南填充（建宁南方到交州南方之间，无缝衔接）
  {type:'impassable', pts:'142,648 180,632 240,628 300,635 347,645 377,655 377,674 288,678 192,688 115,696 97,688 121,672'},
  // 长沙-交州之间南部（五岭以南空白）
  {type:'impassable', pts:'377,660 431,657 479,660 526,667 568,677 596,690 596,714 467,712 371,714 371,697 377,677'},
  // 建宁西南补丁（封堵残余plain缝隙，x=130~200, y=580~670）
  {type:'impassable', pts:'82,582 121,575 150,588 162,618 162,648 150,668 127,675 97,672 79,652 70,625 70,600'},
  // 南中-五岭间大面积补丁（x=195~375, y=588~650，封堵所有残余plain）
  {type:'impassable', pts:'162,588 204,582 252,585 300,590 347,598 377,610 381,648 347,650 300,645 252,640 204,638 168,640 162,625'},
  // 武夷-岭南东段边界（豫章东南至番禺东侧，避免东南山海边缘残留可通行plain）
  {type:'impassable', pts:'590,620 640,620 690,630 725,650 735,690 705,705 660,690 610,668'},

  // ══════ 林地 (forest) ══════
  // 荆南林区（夷陵南侧）
  {type:'forest', pts:'324,430 359,422 393,430 401,455 383,475 353,480 326,472 314,452'},
  // 交州密林
  {type:'forest', pts:'365,590 401,582 437,588 455,610 437,632 405,638 377,628 359,610'},
  // 番禺密林
  {type:'forest', pts:'455,620 491,615 524,622 536,645 520,665 488,670 461,660 449,640'},
  // 江东林区（会稽/吴郡南侧）
  {type:'forest', pts:'806,430 846,428 872,448 866,480 832,494 798,482 786,454'},
  // 闽北密林（武夷山东麓，福建沿海山林）
  {type:'forest', pts:'703,498 727,492 744,502 739,525 723,535 705,530 696,515 699,505'},
  // 闽南密林（武夷山南段东侧）
  {type:'forest', pts:'688,558 711,550 727,562 723,585 708,598 688,592 676,575'},
  // 岭东密林（番禺东北，广东丘陵林区）
  {type:'forest', pts:'592,608 622,600 646,610 643,632 628,645 600,640 586,625'},
  // 太行山林（晋阳以东）
  {type:'forest', pts:'365,120 395,115 417,125 421,145 407,158 381,160 362,150 357,135'},
  // 河北林区
  {type:'forest', pts:'538,95 574,88 604,96 610,118 596,135 568,138 541,128 532,110'},
  // 南中密林（建宁周围热带丛林）
  {type:'forest', pts:'127,530 156,522 190,528 202,548 190,568 162,575 135,568 121,548'},
  // 南中-交州间密林
  {type:'forest', pts:'276,580 312,572 345,578 353,600 335,618 306,622 278,612 270,595'},
];

// ─── Hex 地形数据（在 initGame 中构建）───
let HEX_TERRAIN = {};    // key: "col,row" → terrain type
let HEX_ROAD = {};       // key: "col,row" → true (有官道)
let HEX_CITY = {};       // key: "col,row" → cityId
let _hexTerrainCacheByScenario = {}; // scenarioId -> cloned HEX_TERRAIN / HEX_ROAD / HEX_CITY
let _preparedTerrainPolys = null;

// 多边形内测试（射线法）
function pointInPoly(px, py, pts) {
  const coords = pts.split(' ').map(p => p.split(',').map(Number));
  let inside = false;
  for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
    const [xi, yi] = coords[i], [xj, yj] = coords[j];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi))
      inside = !inside;
  }
  return inside;
}

function _getPreparedTerrainPolys(terrainPrio) {
  if (_preparedTerrainPolys) return _preparedTerrainPolys;
  _preparedTerrainPolys = TERRAIN_POLYS.map(poly => {
    const coords = poly.pts.split(' ').map(p => p.split(',').map(Number));
    const xs = coords.map(p => p[0]);
    const ys = coords.map(p => p[1]);
    return {
      type: poly.type,
      prio: (poly.prio ?? terrainPrio[poly.type]) || 0,
      coords,
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
  });
  return _preparedTerrainPolys;
}

function _pointInPreparedPoly(px, py, poly) {
  if (px < poly.minX || px > poly.maxX || py < poly.minY || py > poly.maxY) return false;
  let inside = false;
  const coords = poly.coords;
  for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
    const [xi, yi] = coords[i], [xj, yj] = coords[j];
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function sampleSvgPathPoints(pathStr, stepPx = 3) {
  const out = [];
  let cur = null;
  const re = /([MLQC])\s*([^MLQC]+)/gi;
  let match;
  const pushPoint = (x, y) => {
    const p = { x, y };
    const last = out[out.length - 1];
    if (!last || Math.hypot(last.x - x, last.y - y) > 0.001) out.push(p);
    cur = p;
  };
  const sampleLine = (from, to) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / stepPx));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      pushPoint(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
    }
  };
  while ((match = re.exec(pathStr)) !== null) {
    const cmd = match[1].toUpperCase();
    const nums = match[2].trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
    if (cmd === 'M') {
      for (let i = 0; i < nums.length - 1; i += 2) {
        const p = { x: nums[i], y: nums[i + 1] };
        if (!cur) pushPoint(p.x, p.y);
        else sampleLine(cur, p);
      }
    } else if (cmd === 'L') {
      for (let i = 0; i < nums.length - 1 && cur; i += 2) sampleLine(cur, { x: nums[i], y: nums[i + 1] });
    } else if (cmd === 'Q') {
      for (let i = 0; i < nums.length - 3 && cur; i += 4) {
        const from = cur;
        const c = { x: nums[i], y: nums[i + 1] };
        const to = { x: nums[i + 2], y: nums[i + 3] };
        const approxLen = Math.hypot(c.x - from.x, c.y - from.y) + Math.hypot(to.x - c.x, to.y - c.y);
        const steps = Math.max(1, Math.ceil(approxLen / stepPx));
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const mt = 1 - t;
          pushPoint(mt * mt * from.x + 2 * mt * t * c.x + t * t * to.x,
                    mt * mt * from.y + 2 * mt * t * c.y + t * t * to.y);
        }
      }
    } else if (cmd === 'C') {
      for (let i = 0; i < nums.length - 5 && cur; i += 6) {
        const from = cur;
        const c1 = { x: nums[i], y: nums[i + 1] };
        const c2 = { x: nums[i + 2], y: nums[i + 3] };
        const to = { x: nums[i + 4], y: nums[i + 5] };
        const approxLen = Math.hypot(c1.x - from.x, c1.y - from.y) + Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(to.x - c2.x, to.y - c2.y);
        const steps = Math.max(1, Math.ceil(approxLen / stepPx));
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const mt = 1 - t;
          pushPoint(mt ** 3 * from.x + 3 * mt ** 2 * t * c1.x + 3 * mt * t ** 2 * c2.x + t ** 3 * to.x,
                    mt ** 3 * from.y + 3 * mt ** 2 * t * c1.y + 3 * mt * t ** 2 * c2.y + t ** 3 * to.y);
        }
      }
    }
  }
  return out;
}


// ════════════════════════════════════════════════════════════════════
// ── M7 buildHexTerrain (v181 L2105-L2290) ──
// ════════════════════════════════════════════════════════════════════

function buildHexTerrain() {
  const cacheKey = G?.scenarioId || '_default';
  const cached = _hexTerrainCacheByScenario[cacheKey];
  if (cached) {
    HEX_TERRAIN = { ...cached.terrain };
    HEX_ROAD = { ...cached.road };
    HEX_CITY = { ...cached.city };
    _staticMapCache = '';
    return;
  }

  HEX_TERRAIN = {};
  HEX_ROAD = {};
  HEX_CITY = {};
  _staticMapCache = ''; // 重建时清除缓存

  // 地形优先级（高优先覆盖低优先）
  const TERRAIN_PRIO = {water:6, impassable:5, mountain:4, forest:3, hill:2, plain:1, swamp:2, deep_water:7, coastal_water:7};
  const preparedTerrainPolys = _getPreparedTerrainPolys(TERRAIN_PRIO);

  // 1. 填充基础地形（从TERRAIN_POLYS）
  for (let col = 0; col < HEX_COLS; col++) {
    for (let row = 0; row < HEX_ROWS; row++) {
      const p = hexToPixel(col, row);
      let terrain = 'plain';
      let bestPrio = 0;
      for (const poly of preparedTerrainPolys) {
        if (poly.prio > bestPrio && _pointInPreparedPoly(p.x, p.y, poly)) {
          terrain = poly.type;
          bestPrio = poly.prio;
        }
      }
      HEX_TERRAIN[hkey(col, row)] = terrain;
    }
  }

  // 2. 河流hex化 — 沿RIVERS SVG路径采样，把经过的hex标为river
  RIVERS.forEach(pathStr => {
    const pts = sampleSvgPathPoints(pathStr, 3);
    // 在相邻采样点之间密集插值采样
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i+1];
      const steps = Math.ceil(Math.hypot(b.x-a.x, b.y-a.y) / 3); // 每3px采样一次
      for (let s = 0; s <= steps; s++) {
        const t = s / Math.max(steps, 1);
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t;
        const h = pixelToHex(px, py);
        const k = hkey(h.col, h.row);
        if (typeof RIVER_BITMAP_MOUNTAIN_SKIP !== 'undefined' && RIVER_BITMAP_MOUNTAIN_SKIP.has(k)) continue;
        const cur = HEX_TERRAIN[k];
        // river不覆盖water/deep_water/coastal_water（湖泊保留），不覆盖impassable
        if (cur !== 'water' && cur !== 'deep_water' && cur !== 'coastal_water' && cur !== 'impassable') {
          HEX_TERRAIN[k] = 'river';
        }
      }
    }
  });

  // 3. 标记城市hex（强制plain，确保可通行）
  CITIES_DEF.forEach(c => {
    HEX_CITY[hkey(c.q, c.r)] = c.id;
    HEX_TERRAIN[hkey(c.q, c.r)] = 'plain';
    // 城市周围1格：impassable→mountain，且自动铺road（确保任何方向可接近城市）
    hexNeighbors(c.q, c.r).forEach(nb => {
      const nk = hkey(nb.col, nb.row);
      if (HEX_TERRAIN[nk] === 'impassable') HEX_TERRAIN[nk] = 'mountain';
      if (HEX_TERRAIN[nk] !== 'water' && HEX_TERRAIN[nk] !== 'deep_water' && HEX_TERRAIN[nk] !== 'coastal_water') {
        HEX_ROAD[nk] = true; // 城郊道路：mountain 3→1.5, hill/forest 2→1
      }
    });
  });

  // 4. 生成道路hex（沿城市间直线路径铺设道路标记）
  ROADS.forEach(([aid, bid]) => {
    const ca = CITY_MAP[aid];
    const cb = CITY_MAP[bid];
    if (!ca || !cb) return;
    const path = roadHexPath(aid, bid);
    path.forEach(({col, row}) => {
      const k = hkey(col, row);
      const t = HEX_TERRAIN[k];
      // 道路穿越任何地形（除water/coastal_water/deep_water外），impassable降级为mountain
      if (t === 'impassable') HEX_TERRAIN[k] = 'mountain';
      if (t !== 'water' && t !== 'deep_water' && t !== 'coastal_water') {
        HEX_ROAD[k] = true;
      }
    });
  });

  // 5. 海域分层：BFS从陆地边界出发，按距离分3层
  //    dist 1~4  → water        (近岸浅海，cost=6，可通行，蓝色)
  //    dist 5~9  → coastal_water(近海，cost=999，不可通行，中蓝)
  //    dist 10+  → deep_water   (深海，cost=999，不可通行，深蓝)
  {
    const waterHexes = new Set();
    for (let col = 0; col < HEX_COLS; col++) {
      for (let row = 0; row < HEX_ROWS; row++) {
        if (HEX_TERRAIN[hkey(col, row)] === 'water') waterHexes.add(hkey(col, row));
      }
    }
    // BFS：从所有紧邻非water hex的water hex开始
    const bfsDist = {};
    const bfsQueue = [];
    waterHexes.forEach(k => {
      const {col, row} = hparse(k);
      const nbs = hexNeighbors(col, row);
      for (const nb of nbs) {
        const nk = hkey(nb.col, nb.row);
        if (!waterHexes.has(nk)) { // 邻居是陆地
          bfsDist[k] = 1;
          bfsQueue.push({col, row, d: 1});
          break;
        }
      }
    });
    let qi = 0;
    while (qi < bfsQueue.length) {
      const {col, row, d} = bfsQueue[qi++];
      const nbs = hexNeighbors(col, row);
      for (const nb of nbs) {
        const nk = hkey(nb.col, nb.row);
        if (waterHexes.has(nk) && bfsDist[nk] === undefined) {
          bfsDist[nk] = d + 1;
          bfsQueue.push({col: nb.col, row: nb.row, d: d + 1});
        }
      }
    }
    // 按距离分层
    waterHexes.forEach(k => {
      const d = bfsDist[k] ?? 1;
      if (d <= 4)       { /* water - 保持原样 */ }
      else if (d <= 9)  { HEX_TERRAIN[k] = 'coastal_water'; }
      else              { HEX_TERRAIN[k] = 'deep_water'; }
    });
  }

  // 6. 孤岛检测：找最大连通分量，其余可通行hex标为impassable（消除地图边缘孤岛）
  {
    const BLOCKED_T = new Set(['impassable','coastal_water','deep_water']);
    const visited = new Set();
    const components = [];
    for (let col = 0; col < HEX_COLS; col++) {
      for (let row = 0; row < HEX_ROWS; row++) {
        const k = hkey(col, row);
        if (visited.has(k) || BLOCKED_T.has(HEX_TERRAIN[k] || 'plain')) continue;
        // BFS 找连通分量
        const comp = [];
        const q = [{col, row}];
        visited.add(k);
        let qi = 0;
        while (qi < q.length) {
          const {col: c, row: r} = q[qi++];
          comp.push(hkey(c, r));
          hexNeighbors(c, r).forEach(nb => {
            const nk = hkey(nb.col, nb.row);
            if (!visited.has(nk) && !BLOCKED_T.has(HEX_TERRAIN[nk] || 'plain')) {
              visited.add(nk);
              q.push(nb);
            }
          });
        }
        components.push(comp);
      }
    }
    // 最大分量保留，其余标为impassable
    if (components.length > 1) {
      components.sort((a, b) => b.length - a.length);
      const mainSet = new Set(components[0]);
      for (let i = 1; i < components.length; i++) {
        components[i].forEach(k => { HEX_TERRAIN[k] = 'impassable'; });
      }
    }
  }

  _hexTerrainCacheByScenario[cacheKey] = {
    terrain: { ...HEX_TERRAIN },
    road: { ...HEX_ROAD },
    city: { ...HEX_CITY },
  };
}


// ════════════════════════════════════════════════════════════════════
// ── M8 hexLineDraw (v181 L2292-L2323) ──
// ════════════════════════════════════════════════════════════════════

function hexLineDraw(c1, r1, c2, r2) {
  const N = hexDist(c1, r1, c2, r2);
  if (N === 0) return [{col: c1, row: r1}];

  // cube lerp (toCube is now top-level)
  function fromCube(x, y, z) {
    const col = Math.round(x);
    const row = Math.round(z + (col - (col & 1)) / 2);
    return { col, row };
  }
  function cubeLerp(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function cubeRound(x, y, z) {
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    return [rx, ry, rz];
  }

  const a = toCube(c1, r1), b = toCube(c2, r2);
  const results = [];
  for (let i = 0; i <= N; i++) {
    const [lx, ly, lz] = cubeLerp(a, b, i / N);
    const [rx, ry, rz] = cubeRound(lx, ly, lz);
    results.push(fromCube(rx, ry, rz));
  }
  return results;
}

function _roadKey(aid, bid) {
  return [aid, bid].sort().join('-');
}

function roadHexPath(aid, bid) {
  const ca = CITY_MAP[aid];
  const cb = CITY_MAP[bid];
  if (!ca || !cb) return [];
  const rawWaypoints = (typeof ROAD_WAYPOINTS !== 'undefined' && ROAD_WAYPOINTS)
    ? (ROAD_WAYPOINTS[_roadKey(aid, bid)] || [])
    : [];
  const pts = [{ q: ca.q, r: ca.r }]
    .concat(rawWaypoints.map(([q, r]) => ({ q, r })))
    .concat({ q: cb.q, r: cb.r });
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = hexLineDraw(pts[i].q, pts[i].r, pts[i + 1].q, pts[i + 1].r);
    if (i > 0) seg.shift();
    out.push(...seg);
  }
  return out;
}


// ════════════════════════════════════════════════════════════════════
// ── M9 移动 cost 常量 + 水陆 helpers (v181 L2325-L2396) ──
// ════════════════════════════════════════════════════════════════════

const TERRAIN_AP_COST = {
  plain:      1,
  road:       1,    // 道路叠加时用0.5
  hill:       2,
  forest:     2,
  mountain:   3,
  water:      2,    // ★ v138: 统一cost=2，入水/上岸的"慢"靠AP清零实现
  swamp:      3,
  impassable: 999,  // 绝壁/高山不可通行
  river:      2,    // visible/passable river trace, not gameplay water
  coastal_water: 999, // 近海（距陆地5~9格），不可通行
  deep_water: 999,  // 深海（距陆地10+格），不可通行
};

// ── 水战常量 ──
const NAVAL_WATER_COST = 2;  // 水上部队在水域hex间移动cost
const NAVAL_AP = 4;          // 水上部队每旬AP
const WATER_TERRAINS = new Set(['water']);

/** 判断hex是否为可通行水域 */
function isWaterHex(col, row) {
  const t = HEX_TERRAIN[hkey(col, row)] || 'plain';
  return WATER_TERRAINS.has(t);
}

/** 判断部队当前是否在水域 */
function isUnitOnWater(unit) {
  if(!unit) return false;
  return isWaterHex(unit.hq ?? 0, unit.hr ?? 0);
}

/** 获取hex移动消耗。isOnWater=true时水域间移动用NAVAL_WATER_COST */
function getHexMoveCost(col, row, troopType, isOnWater) {
  const k = hkey(col, row);
  const terrain = HEX_TERRAIN[k] || 'plain';
  if (terrain === 'impassable' || terrain === 'deep_water' || terrain === 'coastal_water') return 999;
  // 水上部队在水域间移动cost=2
  if (isOnWater && WATER_TERRAINS.has(terrain)) return NAVAL_WATER_COST;
  let cost = TERRAIN_AP_COST[terrain] || 1;
  // 道路减半（向下取整最小0.5）
  if (HEX_ROAD[k]) cost = Math.max(0.5, cost * 0.5);
  // 攻城器械非平原额外慢（水域除外——入水后都是船）
  if (troopType === 'siege' && terrain !== 'plain' && !HEX_ROAD[k] && !WATER_TERRAINS.has(terrain)) cost = Math.min(cost * 2, 8);
  return cost;
}

/** 获取hex地形类型（兼容旧 getTerrainAt 接口）*/
function getTerrainAt(col, row) {
  return HEX_TERRAIN[hkey(col, row)] || 'plain';
}
// ═══════════════════════════════════════════════════════
// Hex 移动系统工具函数
// ═══════════════════════════════════════════════════════

/** 获取部队当前所在节点ID（城市ID或null）*/
function getUnitNodeId(unit) {
  const k = hkey(unit.hq ?? 0, unit.hr ?? 0);
  return HEX_CITY[k] || null;
}

/** 两部队是否接触（同hex或相邻hex）*/
function unitsContact(a, b) {
  const d = hexDist(a.hq ?? 0, a.hr ?? 0, b.hq ?? 0, b.hr ?? 0);
  return d <= 1; // 同格或相邻
}

/** 城市ID → hex坐标 */
function cityToGrid(cityId) {
  const c = CITY_MAP[cityId];
  if (!c) return { hq: 0, hr: 0 };
  return { hq: c.q, hr: c.r };
}

// ════════════════════════════════════════════════════════════════════
// ── M10 寻路 (v181 L2405-L2521) ──
// ════════════════════════════════════════════════════════════════════

function calcHexPathCost(hexPath, troopType, startOnWater) {
  if (!hexPath || hexPath.length === 0) return 0;
  let total = 0;
  let onWater = !!startOnWater;
  for (const h of hexPath) {
    total += getHexMoveCost(h.col, h.row, troopType, onWater);
    // 走完该格后的水域状态——下一格 cost 时使用
    onWater = WATER_TERRAINS.has(HEX_TERRAIN[hkey(h.col, h.row)] || 'plain');
  }
  return total;
}

/** 寻找最近己方城市路径 */
function findNearestOwnCityPath(fromId, fac) {
  const fromCity = CITY_MAP[fromId];
  if (!fromCity) return null;
  let best = null, bestCost = Infinity;
  Object.values(G.cities).filter(c => c.fac === fac).forEach(c => {
    const cdef = CITY_MAP[c.id];
    if (!cdef) return;
    const result = hexAstar(fromCity.q, fromCity.r, cdef.q, cdef.r, 'light', fac);
    if (result && result.cost < bestCost) {
      bestCost = result.cost;
      best = { path: [fromId, c.id], city: c, cost: result.cost, hexPath: result.path };
    }
  });
  return best;
}

/** 寻路包装：返回hex路径 */

// ★ v154fix H1: 二叉最小堆——替代Array.sort()+shift()，A*性能O(n log n)→O(n log n)总计
class _MinHeap {
  constructor(){ this._d = []; }
  get length(){ return this._d.length; }
  push(node){
    this._d.push(node);
    let i = this._d.length - 1;
    while(i > 0){
      const p = (i - 1) >> 1;
      if(this._d[p].f <= this._d[i].f) break;
      [this._d[p], this._d[i]] = [this._d[i], this._d[p]];
      i = p;
    }
  }
  pop(){
    const top = this._d[0];
    const last = this._d.pop();
    if(this._d.length > 0){
      this._d[0] = last;
      let i = 0;
      while(true){
        let s = i, l = 2*i+1, r = 2*i+2;
        if(l < this._d.length && this._d[l].f < this._d[s].f) s = l;
        if(r < this._d.length && this._d[r].f < this._d[s].f) s = r;
        if(s === i) break;
        [this._d[s], this._d[i]] = [this._d[i], this._d[s]];
        i = s;
      }
    }
    return top;
  }
}

// ─── Hex A* 寻路（★ v154fix: 用MinHeap替代sort+shift） ───
function hexAstar(startCol, startRow, endCol, endRow, troopType, unitFac) {
  const sk = hkey(startCol, startRow), ek = hkey(endCol, endRow);
  if (sk === ek) return { path: [{ col: startCol, row: startRow }], cost: 0 };

  const open = new _MinHeap();
  open.push({ col: startCol, row: startRow, f: 0, g: 0 });
  const gScore = { [sk]: 0 };
  const cameFrom = {};
  const closed = new Set();

  while (open.length) {
    const cur = open.pop();
    const ck = hkey(cur.col, cur.row);
    if (ck === ek) {
      // 回溯路径
      const path = [{ col: endCol, row: endRow }];
      let k = ek;
      while (cameFrom[k]) {
        const prev = hparse(cameFrom[k]);
        path.unshift(prev);
        k = cameFrom[k];
      }
      return { path, cost: gScore[ek] };
    }
    if (closed.has(ck)) continue;
    closed.add(ck);

    for (const nb of hexNeighbors(cur.col, cur.row)) {
      const nk = hkey(nb.col, nb.row);
      if (closed.has(nk)) continue;
      const _curIsWater = WATER_TERRAINS.has(HEX_TERRAIN[ck] || 'plain'); // ★ v138
      const moveCost = getHexMoveCost(nb.col, nb.row, troopType, _curIsWater);
      if (moveCost >= 999) continue; // 不可通行
      // ★ v102: 非己方城市hex不可穿越（除非是终点——围城目的地）
      if (unitFac && nk !== ek) {
        const cid = HEX_CITY[nk];
        if (cid) {
          const cc = G.cities[cid];
          if (cc && cc.fac !== unitFac && cc.fac !== 'none') continue;
        }
      }
      const tentG = gScore[ck] + moveCost;
      if (tentG < (gScore[nk] ?? Infinity)) {
        gScore[nk] = tentG;
        cameFrom[nk] = ck;
        const h = hexDist(nb.col, nb.row, endCol, endRow); // 启发式
        open.push({ col: nb.col, row: nb.row, f: tentG + h, g: tentG });
      }
    }
  }
  return null; // 不可达
}
