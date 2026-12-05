// tests/phase0_inventory.js — 阶段 0：机制存在性清单
//
// 目的：不是测"有没有 bug"，是测"哪些机制在真实模拟里从来没有发生过"。
// 方法：
//   1. jsdom 加载游戏，固定 seed，快进 N 旬（走 headless 分支，自动消化事件/战报）
//   2. 对关键函数做只读包装，统计调用次数
//   3. 每旬抓状态：势力/城池/部队/忠诚/豪族/科技/承诺
//   4. 结束时输出：事件触发表（34 个逐个）、机制调用表、数值触顶统计
//
// 用法: node tests/phase0_inventory.js [turns] [seed]
// 输出: tests/phase0_report.json

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const seedrandom = require('./vendor/seedrandom.js');

const TURNS = parseInt(process.argv[2] || '200', 10);
const SEED = process.argv[3] || 'project_romance_test_seed_001';
const HTML_PATH = path.resolve(__dirname, '..', 'project_romance_v181.html');
const OUT_PATH = path.resolve(__dirname, `phase0_report_${SEED.replace(/[^\w]/g, '_')}.json`);

function waitFor(fn, timeout) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      if (fn()) return resolve();
      if (Date.now() - t0 > timeout) return reject(new Error('timeout'));
      setTimeout(tick, 50);
    };
    tick();
  });
}

// 只读包装：统计调用次数，不改行为
function wrapAll(window, names, counts, missing, errors) {
  names.forEach(name => {
    const orig = window[name];
    if (typeof orig !== 'function') { missing.push(name); return; }
    window[name] = function (...args) {
      counts[name] = (counts[name] || 0) + 1;
      try { return orig.apply(this, args); }
      catch (e) { errors.push(`${name}: ${e.message}`); throw e; }
    };
  });
}

async function main() {
  console.log(`[phase0] seed=${SEED} turns=${TURNS}`);
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    resources: 'usable',
    url: 'file://' + HTML_PATH,
    beforeParse(window) {
      window.Math.random = seedrandom(SEED);
      window.__PHASE0__ = true;
      window.addEventListener('error', e => {
        console.error('[phase0] window error:', e.error ? (e.error.stack || e.error.message) : e.message);
      });
    },
  });
  const window = dom.window;

  await waitFor(() => typeof window.initGame === 'function', 15000);

  // 同 realm 注入：暴露 G / _fastForward / 常量索引
  const expose = window.document.createElement('script');
  expose.textContent = `
    window.__G__ = G;
    window.__setFF__ = function(v){ _fastForward = !!v; };
    window.__IDS__ = {
      events: (typeof EVENT_DEFS !== 'undefined') ? EVENT_DEFS.map(e => ({ id: e.id, name: e.name, cat: e.category, playerOnly: !!e.playerOnly })) : [],
      techs: (typeof TECH_TREE !== 'undefined') ? Object.keys(TECH_TREE) : [],
      gens: (typeof GEN_BASE !== 'undefined') ? Object.keys(GEN_BASE).length : 0,
      cities: (typeof CITIES_DEF !== 'undefined') ? CITIES_DEF.length : 0
    };
  `;
  window.document.head.appendChild(expose);

  window.initGame();
  const G = window.__G__;
  const IDS = window.__IDS__;
  console.log(`[phase0] init ok: factions=${Object.keys(G.factions).length} cities=${Object.keys(G.cities).length} events=${IDS.events.length} techs=${IDS.techs.length}`);

  // ── 包装关键机制入口 ──
  const counts = {};
  const missing = [];
  const errors = [];
  wrapAll(window, [
    'resolveBattle', 'resolveSiegeBattle', 'resolveNavalBattle',
    'rollEventsV2', '_showEventToPlayer', 'resolveEventChoice',
    'stratDriveWolf', 'stratTwoTigers', 'stratSpy', 'stratRumor', 'stratScout', 'stratEnvoy',
    'diploWar', 'applyWarDeclarationEffects', 'acceptPeaceOffer', 'diploAlly', 'diploGift',
    'diploDemandVassal', 'diploSubmitVassal',
    'triggerCourtCouncil', 'startTechResearch',
    'applyGentryOnCapture', '_applySiegeAftermath',
    'resolvePrisoners', 'triggerFactionEvent', 'killGen',
    'refreshWildPool', 'recruitWild', 'poachGen',
    'playerEnthrone', 'aiConsiderEnthrone', 'applyEthosShock',
    'appointGenPost', 'dismissGenPost', 'createUnit', 'billetUnit',
  ], counts, missing, errors);

  window.__setFF__(true);

  // ── 每旬采集 ──
  const series = [];
  const firedEvents = new Set();
  const pin = {
    loyaltyAt0: 0, loyaltyAt100: 0, loyaltySamples: 0,
    moraleAt10: 0, moraleAt100: 0, moraleSamples: 0,
    gentryAt0: 0, gentryAt100: 0, gentrySamples: 0,
    storageZero: 0, goldZero: 0, occupiedCities: 0,
    ghostUnits: 0,
  };
  let maxPromises = 0, maxWildPool = 0, maxRecruitable = 0;

  function sample(turn) {
    const facs = Object.keys(G.factions).filter(f => f !== 'rebel');
    const row = { turn, alive: 0, fac: {}, units: 0, troops: 0, statuses: {}, occupied: 0, promises: (G._eventPromises || []).length };
    facs.forEach(fid => {
      const fac = G.factions[fid];
      if (!fac || fac._eliminated) return;
      row.alive++;
      const cities = Object.values(G.cities).filter(c => c.fac === fid);
      const units = G.units.filter(u => u.fac === fid);
      const gens = G.generals[fid] || [];
      const loy = gens.filter(g => g.role !== 'ruler').map(g => G.genLoyalty[g.name]).filter(v => typeof v === 'number');
      const gentry = cities.map(c => c.gentry ?? 50);
      row.fac[fid] = {
        cities: cities.length,
        units: units.length,
        troops: cities.reduce((s, c) => s + (c.garrison || 0), 0) + units.reduce((s, u) => s + (u.squads || []).reduce((a, q) => a + (q.troops || 0), 0), 0),
        gold: Math.round(fac.res?.gold || 0),
        horses: Math.round(fac.res?.horses || 0),
        tech: fac._tech?.researched ? fac._tech.researched.size : 0,
        gens: gens.length,
        avgLoy: loy.length ? +(loy.reduce((a, b) => a + b, 0) / loy.length).toFixed(1) : null,
        avgGentry: gentry.length ? +(gentry.reduce((a, b) => a + b, 0) / gentry.length).toFixed(1) : null,
      };
      loy.forEach(v => { pin.loyaltySamples++; if (v <= 0.001) pin.loyaltyAt0++; if (v >= 99.999) pin.loyaltyAt100++; });
      cities.forEach(c => {
        pin.moraleSamples++;
        if ((c.morale || 0) <= 10) pin.moraleAt10++;
        if ((c.morale || 0) >= 100) pin.moraleAt100++;
        pin.gentrySamples++;
        if ((c.gentry || 0) <= 0) pin.gentryAt0++;
        if ((c.gentry || 0) >= 100) pin.gentryAt100++;
        if ((c.storage || 0) <= 0) pin.storageZero++;
        if ((c.occupied || 0) > 0) row.occupied++;
      });
      if ((fac.res?.gold || 0) <= 0) pin.goldZero++;
    });
    row.units = G.units.length;
    row.troops = G.units.reduce((s, u) => s + (u.squads || []).reduce((a, q) => a + (q.troops || 0), 0), 0);
    G.units.forEach(u => {
      row.statuses[u.status || '?'] = (row.statuses[u.status || '?'] || 0) + 1;
      if ((u.squads || []).reduce((a, q) => a + (q.troops || 0), 0) < 100) pin.ghostUnits++;
    });
    pin.occupiedCities += row.occupied;
    // 事件：冷却 >0 或一次性已触发，都算"本局发生过"
    Object.keys(G._eventCooldown || {}).forEach(k => { if (G._eventCooldown[k] > 0 || G._eventFired?.[k]) firedEvents.add(k); });
    Object.keys(G._eventFired || {}).forEach(k => firedEvents.add(k));
    maxPromises = Math.max(maxPromises, (G._eventPromises || []).length);
    maxWildPool = Math.max(maxWildPool, (G.wildPool || []).length);
    maxRecruitable = Math.max(maxRecruitable, Object.keys(G.recruitableGens || {}).length);
    return row;
  }

  series.push({ ...sample(G.turn), t: 0 });
  for (let i = 1; i <= TURNS; i++) {
    await window.nextTurn();
    if (i % 20 === 0) console.log(`[phase0] turn ${i}/${TURNS} (G.turn=${G.turn}, alive=${series[series.length - 1].alive})`);
    series.push({ ...sample(G.turn), t: i });
    if (series[series.length - 1].alive <= 1) { console.log(`[phase0] 天下已定于第 ${i} 旬，提前结束`); break; }
  }
  window.__setFF__(false);

  // ── 事件触发表 ──
  const eventTable = IDS.events.map(e => ({ id: e.id, name: e.name, cat: e.cat, playerOnly: e.playerOnly, fired: firedEvents.has(e.id) }));
  const neverFired = eventTable.filter(e => !e.fired);

  // ── 汇总 ──
  const last = series[series.length - 1];
  const summary = {
    meta: {
      seed: SEED, turns_requested: TURNS, turns_run: series.length - 1,
      generated_at: new Date().toISOString(), html: path.basename(HTML_PATH),
    },
    end_state: {
      turn: G.turn, year: G.year, alive: last.alive,
      factions: last.fac, units: last.units, total_field_troops: last.troops,
      city_changes: (G._cityChangeLog || []).length,
      city_change_detail: (G._cityChangeLog || []).slice(-25),
    },
    mechanics: counts,
    missing_hooks: missing,
    hook_errors: errors.slice(0, 20),
    events: {
      total: eventTable.length,
      fired_kinds: eventTable.filter(e => e.fired).length,
      never_fired: neverFired,
      by_category: IDS.events.reduce((acc, e) => {
        const k = e.cat || 'unknown';
        acc[k] = acc[k] || { total: 0, fired: 0 };
        acc[k].total++;
        if (firedEvents.has(e.id)) acc[k].fired++;
        return acc;
      }, {}),
    },
    pins: pin,
    maxima: { promises: maxPromises, wild_pool: maxWildPool, recruitable: maxRecruitable },
    series,
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(summary, null, 1), 'utf8');

  // ── 控制台报告 ──
  console.log('\n===== 阶段 0：机制存在性 =====');
  console.log(`模拟 ${summary.meta.turns_run} 旬（第 ${G.turn} 旬），存活势力 ${last.alive}`);
  console.log('\n[机制调用次数]');
  Object.entries(counts).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`  ${k}: ${v}`));
  if (missing.length) console.log(`  (未找到的钩子: ${missing.join(', ')})`);
  console.log(`\n[事件] ${eventTable.length} 个，本局发生过 ${eventTable.length - neverFired.length} 个，从未触发 ${neverFired.length} 个`);
  neverFired.forEach(e => console.log(`  从未触发: ${e.id} (${e.cat}${e.playerOnly ? ' · 玩家专属' : ' · 全势力'})`));
  console.log('\n[数值触顶]');
  console.log(`  忠诚: 0 值 ${pin.loyaltyAt0}/${pin.loyaltySamples}，100 值 ${pin.loyaltyAt100}/${pin.loyaltySamples}`);
  console.log(`  民心: 10 值 ${pin.moraleAt10}/${pin.moraleSamples}，100 值 ${pin.moraleAt100}/${pin.moraleSamples}`);
  console.log(`  豪族: 0 值 ${pin.gentryAt0}/${pin.gentrySamples}，100 值 ${pin.gentryAt100}/${pin.gentrySamples}`);
  console.log(`  存粮为 0: ${pin.storageZero} 城旬；金为 0: ${pin.goldZero} 势力旬；幽灵部队: ${pin.ghostUnits} 队旬`);
  console.log(`  占领期城池: ${pin.occupiedCities} 城旬`);
  console.log(`\n[最大值] 承诺 ${maxPromises} 条，在野池 ${maxWildPool} 人，可挖角 ${maxRecruitable} 人`);
  console.log(`[城市易手] ${(G._cityChangeLog || []).length} 次`);
  console.log(`\n输出: ${OUT_PATH}`);
}

main().catch(e => { console.error('[phase0] FATAL', e); process.exit(1); });
