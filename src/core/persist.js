// src/core/persist.js
//
// 核心层(C)— 存档序列化 / 反序列化(_serializeG / _deserializeG)。
//
// 来源:从 project_romance_v181.html 抽离(阶段 1d-α)
// 抽离方式:**只搬运,不改逻辑**(verbatim relocation),与 phase 4 boot_screens / recruit_modals 同模式。
//
// ── 抽离决策 ──
// 1d 阶段 plan: top-level const 删 + accessor backing 切 G runtime state。
// 但 _serializeG / _deserializeG 直接读写 FAC_IDENTITY / ALL_FACS / ETHOS_INIT,1c 没扫到。
// 走 1d-α(C 路线): 先抽离 → 1d-b accessor migrate → 1d-c 切 backing,避免在 v181 内 in-place 改动违反"v181 必须抽离 + 引用"约束。
//
// ── 抽离范围 ──
//   v181 L1489-L1662 (~174 行, 2 funcs + 1 section header)
//     - _serializeG()              v172: G + __meta + FAC_IDENTITY 三项序列化
//     - _deserializeG(jsonStr)     反序列化 + 旧存档多版本兼容(v149/v150/v151/v155/v161/v164-v172)
//
// ── 留 v181 ──
//   SAVE_SLOT_COUNT / SAVE_KEY_PREFIX (L1486-1487) — save UI 常量,不在 serialize 范围
//   saveToSlot / loadFromSlot (L1730+) — save UI orchestration,留下一 sub-session 处理
//
// ── 写口归属声明 ──
// **本文件主要写口**(_deserializeG 重置/恢复):
//   - G (整体 reset + Object.assign(G, snap))
//   - FAC_IDENTITY[fid].{type,stage,anchorState} (运行时字段恢复)
//   - 各 chain 模块级 let: _unitIdCounter (military) / _pendingPeaceOffer (diplomacy) /
//     _pendingVassalOffer (diplomacy) / _techEffectCache (politics) /
//     _supplyCache / _battleReports / _pendingBattleConfirms / _pendingSiegeArrival /
//     _currentBattleReport / _currentBattleConfirm / _duelChallenger / _marchAnimating (military) /
//     _deployedGensMoraleCache (economy) / _activeOverlay / _ovTerritoryCache / _ovTerritoryTurn (overlay)
//   - v181 inline let: _fastForward (L1157, classic <script> 共享 script-scope)
//   - module globals: _techEffectCacheTurn / _statsHistory.length
//   - window._pendingCourtCouncil
//
// **跨链读取/调用**:
//   - 数据: FAC_IDENTITY / ALL_FACS / ETHOS_INIT / COUNTY_DATA
//     §8.4 W6-pending: RETAINER_PRESET 已退役 → _scenarioMaterialized.initialRetainers (W4b 实装)
//   - helper: _rebuildGEN_MAP (chains/general) / initCityGentry / _aggregateGentry (chains/gentry)
//
// ── 加载顺序 ──
// 在 src/chains/* + src/render/overlay.js + src/core/tick.js 之后(let 声明已到位),
// 在 v181 inline script body 之前(_serializeG/_deserializeG 函数声明 hoist 到 global script scope,
// v181 内 saveToSlot/loadFromSlot 及 src/dev/debug.js 调用时函数可见)。
//
// ── 1d 各 sub-session ──
//   1d-α ✅ 抽离 _serializeG / _deserializeG (本文件)
//   1d-a ✅ WILD_GENS 集合操作 7 site migrate
//   1d-b ✅ 本文件 8 site FAC_IDENTITY/ALL_FACS/ETHOS_INIT → accessor (getAllFactionIdentities / getFactionIdentity / setFactionIdentity / getScenarioFactions / getEthos)
//        ✅ data/generals.js getGenMeta 内 WILD_GEN_META → getWildGenMeta
//   1d-c ✅ accessor backing 切 _scenarioMaterialized + G.facIdentity / G._wildGenDefs;
//        ✅ 删 6 个 top-level const (FAC/ALL_FACS/PLAYABLE_FACS/FAC_IDENTITY/ETHOS_INIT/DIPLO_INIT);
//        ✅ _serializeG meta.facIdentity 字段删 (G.facIdentity 已在 snap, 旧存档 meta.facIdentity 仍兼容).

// ── 存档序列化/反序列化 ──────────────────────────────
function _serializeG(){
  // 深拷贝G，处理Set→Array ★ v154fix M10: 排除已知运行时缓存字段减小存档体积
  const _CACHE_KEYS = new Set(['_corruptRate','_corruptLoss','_deployedGensCache','_deployedGensTurn']);
  const snap = JSON.parse(JSON.stringify(G, (key, val) => {
    if(val instanceof Set) return {__set:true, values:[...val]};
    if(_CACHE_KEYS.has(key)) return undefined;
    return val;
  }));
  // 保存额外全局状态
  snap.__meta = {
    version: 172,  // v172: 加入 stage/anchorState 序列化
    savedAt: new Date().toISOString(),
    _unitIdCounter: _unitIdCounter,
    _pendingPeaceOffer: _pendingPeaceOffer,
    _activePeaceOffer: _activePeaceOffer,
    _pendingCourtCouncil: window._pendingCourtCouncil,
    _activeCourtCouncil: _activeCourtCouncil,
    _pendingSiegeArrival: _pendingSiegeArrival,
    _pendingVassalOffer: _pendingVassalOffer,
    _activeVassalOffer: _activeVassalOffer,
    _statsHistory: _statsHistory,
    claudeAIState: _getClaudeAISaveState(),
    tutorialDone: G.tutorialDone || false,
    // 1d-c: facIdentity 字段删 — G.facIdentity 现 runtime mutable on G, 已随 snap 自动序列化.
    // 旧存档 (v172-v181 格式) 仍带 meta.facIdentity, _deserializeG 兼容 overlay (见下).
  };
  return JSON.stringify(snap);
}

// JSON 保留了触发时的目标和候选人，但事件方法和指向 G 的对象引用必须重新接回。
function _restoreSavedEvent(evt){
  if(!evt?.ctx) return null;
  if(evt.def?.id === '_promise_reminder') return _restorePromiseReminder(evt);
  if(evt.def?.id === '_c4_riot') return _restoreRiotNotice(evt);
  const fid = evt.fid ?? evt.ctx.fid;
  if(fid !== G.playerFac) return null;
  const def = EVENT_DEFS.find(d => d.id === evt.def?.id);
  if(!def) return null;
  const ctx = evt.ctx;
  if(ctx.city){
    ctx.city = G.cities[ctx.city.id];
    if(!ctx.city) return null;
  }
  for(const key of ['unit', 'enemyUnit']){
    if(!ctx[key]) continue;
    const id = ctx[key].id;
    ctx[key] = G.units.find(u => u.id === id);
    if(!ctx[key]) return null;
  }
  const findGen = saved => G.generals[fid].find(g => g.name === saved.name);
  if(ctx.gen) ctx.gen = findGen(ctx.gen);
  if(ctx.wildGen) ctx.wildGen = getWildGenDef(ctx.wildName);
  for(const key of ['localGentryGens', 'humbleNoOffice']){
    if(ctx[key]) ctx[key] = ctx[key].map(findGen).filter(Boolean);
  }
  evt.def = def;
  return _isQueuedEventStillValid(evt) ? evt : null;
}

function _deserializeG(jsonStr){
  const snap = JSON.parse(jsonStr, (key, val) => {
    // 旧版出城迎击撤退后可能把临时防御减益写进存档。
    if(key === '_siegeDebuff') return undefined;
    if(val && typeof val === 'object' && val.__set) return new Set(val.values);
    return val;
  });
  const meta = snap.__meta || {};
  delete snap.__meta;
  // 恢复G的所有字段
  Object.keys(G).forEach(k => delete G[k]);
  Object.assign(G, snap);
  _restoreClaudeAISaveState(meta.claudeAIState);
  _resetTurnOverlay();
  // 旧水战存档可能残留仅在当次战斗生效的火攻战力惩罚。
  clearFireDebuff(G.units || []);
  // 早期版本在两份战报之间暂存单个城市 ID。
  if(typeof G._pendingSiegeAftermath === 'string'){
    G._pendingSiegeAftermath = [G._pendingSiegeAftermath];
  }
  // Multi-scenario saves must restore the static scenario backing too. G carries
  // runtime state, while accessors such as getFactionDef() read _scenarioMaterialized.
  const _savedFacIdentity = G.facIdentity;
  const _savedWildGenDefs = G._wildGenDefs;
  const _scenarioId = G.scenarioId || (G.startYear === 190 ? '190' : '214');
  applyScenario(_scenarioId);
  G.scenarioId = _scenarioId;
  if(_savedFacIdentity) G.facIdentity = _savedFacIdentity;
  if(_savedWildGenDefs) G._wildGenDefs = _savedWildGenDefs;
  // 恢复全局变量
  if(meta._unitIdCounter) _unitIdCounter = meta._unitIdCounter;
  _pendingPeaceOffer = meta._pendingPeaceOffer || null;
  _pendingVassalOffer = canBeSuzerain(meta._pendingVassalOffer?.suzerain) ? meta._pendingVassalOffer : null;
  G.tutorialDone = meta.tutorialDone || false;
  // 1d-c backing 兼容:
  //   - 新存档 (post-1d-c): snap.facIdentity / snap._wildGenDefs 已在 Object.assign(G, snap) 后存在.
  //   - 旧存档 (v172-v181): snap 顶层无这两字段, 调 applyScenario 重新 init backing (含 _scenarioMaterialized).
  if(!G.facIdentity || !G._wildGenDefs){
    applyScenario('214');
    G.scenarioId = '214';
  }
  // 同步旧 214 存档的建宁都城标记，保留存档中的城池归属。
  if(G.scenarioId === '214' && G.cities?.jianning){
    G.cities.jianning.isCapital = CITY_MAP.jianning.isCapital;
  }
  // v172 旧存档兼容: meta.facIdentity overlay (runtime type/stage/anchorState 字段)
  // 新存档无 meta.facIdentity 字段, if check false, 不动 G.facIdentity (snap 已含完整状态).
  if(meta.facIdentity){
    Object.entries(meta.facIdentity).forEach(([f, s]) => {
      if(getFactionIdentity(f)){
        if(s.type != null)        setFactionIdentity(f, 'type', s.type);
        if(s.stage != null)       setFactionIdentity(f, 'stage', s.stage);
        if(s.anchorState !== undefined) setFactionIdentity(f, 'anchorState', s.anchorState);
      }
    });
  }
  // v172: 兜底——确保所有势力都有 stage 字段（旧存档加载时 initGame 已设过，双保险）
  getScenarioFactions().forEach(fid => {
    const id = getFactionIdentity(fid);
    if(id && !id.stage){
      setFactionIdentity(fid, 'stage', (fid === 'nanman') ? 'warlord' : 'regime');
      setFactionIdentity(fid, 'anchorState', null);
    }
  });
  // 恢复科技树Set（JSON.parse的reviver已处理，但双保险）
  getScenarioFactions().forEach(fid => {
    const tech = G.factions[fid]?._tech;
    if(tech && tech.researched && !(tech.researched instanceof Set)){
      tech.researched = new Set(tech.researched);
    }
  });
  // 恢复_eventFired如果是对象
  if(G._eventFired && typeof G._eventFired !== 'object') G._eventFired = {};
  // ★ v135fix+v149fix: 确保_unitIdCounter大于所有现有unit.id，避免id冲突
  // unit.id格式为'uN'字符串，需解析数字部分
  if(G.units && G.units.length > 0){
    // 旧档的咬牙坚持可叠加且不随复供清除；只保留当前断粮的一次缓冲。
    for (const unit of G.units) {
      if (unit.status === 'siege' && isUnitOnWater(unit)) {
        unit.status = 'halt';
        clearSiegeProgress(unit);
        unit.hexPath = [];
        unit.movePath = [];
      }
      if (unit._noSupplyTurns > 0 && unit._extraRations > 0) unit._extraRations = 2;
      else delete unit._extraRations;
    }
    const maxId = G.units.reduce((mx, u) => {
      // 仅普通部队 uN 和旧档数字占用序号。叛军 ID 末尾的数字是起义旬数。
      const n = Number(/^u?(\d+)$/.exec(u.id)?.[1]);
      return Number.isFinite(n) && n > mx ? n : mx;
    }, 0);
    if(_unitIdCounter <= maxId) _unitIdCounter = maxId + 1;
  }
  // ★ v149fix 中等2: 读档可能回到同一旬，清理上一局面的旬级缓存
  _techEffectCache = {}; _techEffectCacheTurn = -1;
  _facInfluenceCache = {}; _facInfluenceCacheTurn = -1;
  _supplyCache = {};
  // ★ v149fix 中等3: 清理残留战斗状态，防止幽灵战报
  _battleReports = [];
  _pendingBattleAnimations = [];
  _pendingBattleConfirms = [];
  _aiBattleProcessedThisTurn.clear();
  document.getElementById('siegeArrivalModal')?.remove();
  _pendingSiegeArrival = meta._pendingSiegeArrival ?? null;
  _currentBattleReport = null;
  _currentBattleConfirm = null;
  // ★ v149fix 中等4: 重置行军动画锁，防止读档后卡死
  _marchAnimating = false;
  // ★ v150fix: 清理遗漏的模块级缓存（士气/领土overlay/叠加层/朝议/单挑/统计）
  _deployedGensMoraleCache = null;
  _ovTerritoryCache = null; _ovTerritoryTurn = -1;
  _activeOverlay = null;
  window._pendingCourtCouncil = meta._pendingCourtCouncil ?? null;
  _activePeaceOffer = meta._activePeaceOffer ?? null;
  _activeVassalOffer = canBeSuzerain(meta._activeVassalOffer?.suzerain) ? meta._activeVassalOffer : null;
  _activeCourtCouncil = meta._activeCourtCouncil ?? null;
  _duelChallenger = null;
  _statsHistory.length = 0;
  if(Array.isArray(meta._statsHistory)){
    _statsHistory.push(...meta._statsHistory.slice(-_STATS_MAX));
  }
  // ★ v150fix A2+A3: 快进状态（offer已在meta恢复，不再重置）
  _fastForward = false;
  // ★ v167fix #6: 删除 _pendingPeaceOffer/_pendingVassalOffer = null（L29848已从meta恢复，此处重置会丢失读档时的求和/附庸请求）
  // ★ v151: 价值观系统旧存档兼容
  getScenarioFactions().forEach(fid => {
    if(G.factions[fid] && !G.factions[fid].ethos){
      G.factions[fid].ethos = {...(getEthos(fid) || {mandate:0,power:0,civil:0,military:0,strategy:0})};
      G.factions[fid]._ethosLog = [];
      G.factions[fid]._ethosSnap = {};
    }
  });
  // ★ v155fix P0: 重建GEN_MAP指向G.generals中的活跃对象（替代v154的Object.assign方案）
  _rebuildGEN_MAP();
  getScenarioFactions().forEach(refreshPostBuffs);
  // ★ v161: 旧存档无counties → 调用initCityGentry初始化
  const _hasCounties = Object.values(G.cities).some(c => c.counties && c.counties.length > 0);
  if(!_hasCounties) initCityGentry();
  // ★ v170: 存档counties迁移（同步到最新COUNTY_DATA，保留已有loyalty/_initPop，补全新增县，同步clanFamily字段）
  Object.entries(G.cities).forEach(([cityId, city]) => {
    const template = COUNTY_DATA[cityId];
    if(!template || !city.counties) return;
    // 建立旧county按name索引
    const oldByName = {};
    city.counties.forEach(c => { oldByName[c.name] = c; });
    // 按模板重建，保留旧loyalty
    const newCounties = template.map(t => {
      const old = oldByName[t.name];
      if(old){
        // 存在：更新 type/clanFamily/popShare/magnate 为模板值（可能变化），保留 loyalty/_initPop
        return {
          name: t.name,
          type: t.type,
          clanFamily: t.clanFamily, // 支持从单值迁移到数组
          popShare: t.popShare,
          magnate: t.magnate === true, // ★ v171: 同步magnate字段（未标记则false）
          loyalty: old.loyalty ?? 50,
          _initPop: old._initPop || Math.floor(city.pop * t.popShare),
        };
      } else {
        // 新县（v170新增）：用城均loyalty初始化
        return {
          name: t.name,
          type: t.type,
          clanFamily: t.clanFamily,
          popShare: t.popShare,
          magnate: t.magnate === true, // ★ v171
          loyalty: city.gentry ?? 50,
          _initPop: Math.floor(city.pop * t.popShare),
        };
      }
    });
    // 归一化popShare（防模板和存档总和不一致）
    const tot = newCounties.reduce((s,c) => s + c.popShare, 0);
    if(Math.abs(tot-1) > 0.001) newCounties.forEach(c => c.popShare /= tot);
    city.counties = newCounties;
    city.gentry = _aggregateGentry(city);
  });
  // ★ v164: genRetainers旧存档兼容（纯数字→{count,type}）
  if(G.genRetainers){
    Object.keys(G.genRetainers).forEach(name => {
      const v = G.genRetainers[name];
      if(typeof v === 'number'){
        // §8.4 W6-pending: RETAINER_PRESET const 收口 → _scenarioMaterialized.initialRetainers (W4b 已实装)
        G.genRetainers[name] = { count: v, type: _scenarioMaterialized.initialRetainers[name]?.type || null };
      }
    });
  }
  // ★ v164: 通商/通使旧存档兼容
  if(!G._tradeCD) G._tradeCD = {};
  if(!G._pendingEnvoyIntel) G._pendingEnvoyIntel = [];
  // ★ v165: 通商协定旧存档兼容
  if(!G._tradeAgreements) G._tradeAgreements = [];
  // ★ v166: 迁民系统旧存档兼容
  if(G._migratedThisTurn === undefined) G._migratedThisTurn = false;
  getScenarioFactions().forEach(fid => {
    if(G.strategyCD && G.strategyCD[fid] && G.strategyCD[fid].envoy === undefined){
      G.strategyCD[fid].envoy = 0;
    }
  });
  // §5.6 机制 2 迁移: 旧存档无 G.genNaturalDeathTurn 时按现 active 武将重算 (读 GEN_BASE 直接派生)
  //   entry.birthYear 不一定带 (pre-W4 存档), GEN_BASE 是 always-present global const
  //   deathTurn <= G.turn (death window 已过, e.g. 老存档跑很久) → reschedule 到未来 (G.turn + 1-36 旬)
  //   而不是 skip — codex round 2 P2: skip 会让武将 forever 免疫机制 2, 应该重排到 future
  if(!G.genNaturalDeathTurn){
    G.genNaturalDeathTurn = {};
    const _stY = G.startYear ?? 214;
    const _curT = G.turn || 1;
    Object.values(G.generals || {}).forEach(arr => (arr || []).forEach(g => {
      const gb = (typeof GEN_BASE !== 'undefined' && GEN_BASE) ? GEN_BASE[g.name] : null;
      if(!gb || gb.birthYear == null) return;
      let deathYearRoll;
      if(gb.deathCause === 'natural' && gb.deathYear != null){
        deathYearRoll = gb.deathYear + Math.floor(Math.random()*5) - 2;
      } else {
        deathYearRoll = gb.birthYear + 60 + Math.floor(Math.random()*21);
      }
      const yearOff = deathYearRoll - _stY;
      const turnInYear = 1 + Math.floor(Math.random()*36);
      const rawDeathTurn = yearOff*36 + turnInYear;
      // 已过死亡窗口 → 重排到 G.turn + 1~36 旬 (3 年内必死, 不让武将无限苟活); 否则用 raw
      G.genNaturalDeathTurn[g.name] = rawDeathTurn > _curT ? rawDeathTurn : (_curT + 1 + Math.floor(Math.random()*36));
    }));
  }
  _renderCeremonyPicker();
  G._eventQueue = (G._eventQueue || []).map(_restoreSavedEvent).filter(Boolean);
  G._pendingEvent = _restoreSavedEvent(G._pendingEvent);
  if(G._pendingEvent){
    _showEventToPlayer(G._pendingEvent);
  } else {
    document.getElementById('eventModal').style.display = 'none';
    _popEventQueue(); // 两个事件之间存档时，直接展示队首。
  }
  document.getElementById('_envoyModal')?.remove();
  _restoreDiplomacyDecisions();
  _resumeEnvoyIntel();
  if(G.factions[G.playerFac]?._eliminated && getFactionRuler(G.playerFac) === null){
    const alive = getScenarioFactions().filter(fid => !G.factions[fid]?._eliminated);
    showGameEndOverlay(false, alive.length === 1 ? alive[0] : undefined);
  }
}
