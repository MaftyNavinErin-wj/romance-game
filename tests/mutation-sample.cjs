'use strict';

// Run each regression on a disposable copy before and after breaking one rule.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');

const mutations = [
  ['r8-ai-recruit', 'chains/military.js',
    'const goldCost = calcRecruitCost(fid, cityId, troops, troopDef.costMult || 1.0);',
    'const goldCost = 1 + calcRecruitCost(fid, cityId, troops, troopDef.costMult || 1.0);', /gold:/],
  ['r8-econ-supply-ownership', 'render/notifications.js',
    'destination?.fac!==G.playerFac||', '', /confirmFAOnce cannot ship/],
  ['r8-battle-deng-ai', 'chains/military.js',
    "applySkills('onCalcATK', {unit, terrain: ter})", "applySkills('onCalcATK', {unit})", /mountain|hill/],
  ['r8-ruler', 'chains/general.js',
    "if(getPrisonerRulerFaction(prisonerName)) return 'release';", '', /surrender/],
  ['r7-battle-succession', 'chains/general.js',
    'clanCandidates[0] || foundingCandidates[0]', 'foundingCandidates[0] || clanCandidates[0]', /程昱/],
  ['r10-ai-timeout', 'core/tick.js',
    'controller.abort();', '', /false !== true|old/],
  ['r12-ai-siege-move', 'chains/military.js',
    "if (unit.status === 'siege') { console.warn('[ClaudeAI] move: 围城中需先 cancel_siege', act.leader); return false; }",
    '', /deep-equal/],
  ['r12-siege-relief-arrival', 'chains/military.js',
    '              unit._arrivedThisTurn = true;', '', /xuchang/],
  ['r12-gentry-pressure-decay', 'chains/general.js',
    'total += decay.perTurn;', '', /row.total|0\.3|delta/i],
  ['r13-prefect-ruler', 'chains/general.js',
    "if(genName && city.fac && !G.generals[city.fac]?.some(g => g.name === genName && g.role !== 'ruler')) return false;",
    '', /denied|afterDenied/],
  // Phase 3
  ["r19-camp-foreign-city","chains/military.js","unit.status=G.cities[curNode]?.fac===unit.fac?","unit.status=G.cities[curNode]?"],
  ["r19-retreat-foreign-city","chains/military.js","u.status=G.cities[curNode]?.fac===u.fac?","u.status=G.cities[curNode]?"],
  ["r19-rebellion-last-city","chains/event.js","if(u.status === 'garrison') u.status = 'halt';",""],
  ["r19-player-sortie","chains/military.js","besiegers.forEach(u => { if(u.status !== 'siege') clearSiegeProgress(u); });",""],
  ["r17-siege-defender","chains/military.js","haozhaoInDef ? 0.15 : 0","haozhaoInDef ? 0.12 : 0"],
  ["r18-wild-order","chains/general.js","_doRecruitWild(genName, fid, true);","return _doRecruitWild(genName, fid, true);"],
  ["r18-wild-order","chains/general.js","until: G.turn + 3, failCount: newFailCount","until: G.turn + 2, failCount: newFailCount"],
  ["r16-ambush-cancel-location","chains/military.js","u.status=G.cities[curNode]?.fac === u.fac ?","u.status=G.cities[curNode] ?"],
  ["r16-ambush-cancel-location","chains/military.js","unit.status = G.cities[curNode]?.fac === unit.fac ?","unit.status = G.cities[curNode] ?"],
  ["r14-billet-wages","chains/military.js","return getFieldArmySalary(fid, units) + getBilletSalary(fid);","return getFieldArmySalary(fid, units);"],
  ["r14-billet-wages","chains/military.js","bp.troops*0.008*0.20","bp.troops*0.008*0.25"],
  ["r14-billet-wages","chains/military.js","if((bp.readyTurn||0) <= G.turn) s+=","if(true) s+="],
  ["r15-unit-details","render/map_interaction.js","!isEnemyAmbushHidden(u) && hkey","hkey"],
  ["r15-unit-details","render/tooltips.js","!isEnemyAmbushHidden(u) && hkey","hkey"],
  ["r14-military-discount","chains/economy.js","const discount = bld.cat === 'mil' ?","const discount = false ?"],
  ["r10-camp-relief","chains/military.js","if (city && !isOwnCity && unit.status === 'march' && unit.hexPath?.length) return;",""],
  ["r13-alerts","render/boot_screens.js","document.getElementById('foodAlerts')?.remove();",""],
  ["r13-tradepost-parity","chains/economy.js","(tag === '_tradepost' && !!_canBuildTradePost(city.id))","false"],
  ["r11-schemes-envoy","render/tabs.js","!onCD && !blockedReason && hasGold","!onCD && hasGold"],
  ["r11-breakdowns","render/tooltips.js","temperament === 'generous'){\n      qd += 0.02;","temperament === 'generous'){\n      if(qd>0) qd += 0.02;"],
  ["r9-rebels","chains/military.js","!(unit.fac === 'rebel' && squad.genName === '叛军')","true"],
  ["r9-reinforcement","chains/military.js","const base = 200;","const base = 350;"],
  ["r9-dip-boundaries","render/tabs.js","getPlayerArmisticeRate(fid, other) : 0","peaceWillingness(other, fid) : 0"],
  ["r9-dip-boundaries","chains/diplomacy.js","return 0.40 + jiaxuBonus;","return 0.40;"],
  ["r9-people-wild-death","chains/general.js","(G.deadGenerals ??= new Set()).add(genName);",""],
  ["r8-ai-siege-retreated-army","chains/military.js","if(unit.status !== 'siege' || !unit.siegeTarget || !G.units.includes(unit)) return;",""],
  ["r8-gentry-surrender-garrison","chains/gentry.js","if(u.fac === siegingFac && cityDef){","if(false){"],
  ["r8-siege-arriving-garrison","chains/military.js","if(city.fac !== conf.siegeDefFac) return false;",""],
  ["r8-diplo-ui","render/tabs.js","const allyRelOk = d.rel>=75","const allyRelOk = Math.round(d.rel)>=75"],
  ["r8-ai-orders","chains/diplomacy.js","![1, 2, 3].includes(level)","false"],
  ["r8-ai-dismiss","chains/politics.js","if (!genName || !_genInFac(genName, fid) || !G.genPost?.[genName]) return false;","if(!genName) return false;"],
  ["r8-ai-claims","chains/diplomacy.js","if (claimType !== null) {","if (false) {"],
  ["r8-ai-vassal","chains/diplomacy.js","if(fid === other || getSuzerain(other) !== fid) return false;",""],
  ["r8-ai-camp","chains/military.js","if (isUnitOnWater(unit) || unit.status === 'camp') return false;","if(isUnitOnWater(unit)) return false;"],
  ["r8-ai-camp","chains/military.js","if (isUnitOnWater(unit) || unit.status === 'camp') return false;","if(unit.status === 'camp') return false;"],
  ["r9-people-prisoners","chains/general.js","removePrisonerSquads(genName, targetFid);",""],
  ["r12-gentry-pressure-decay","core/tick.js","--decay.remaining <= 0","--decay.remaining <= 1"],
  ["r27-checkpoint-balance","core/persist.js","Object.assign(G, snap);","Object.assign(G, snap); G.factions[G.playerFac].res.gold++;"],
  ["r12-scenario-guards","core/scenario_accessors.js","return WILD_GEN_META[name] || null;","return null;","wild metadata"],
  ["r13-promise-contracts","core/hubs.js","if(G.turn > p.deadline){","if(G.turn >= p.deadline){","inclusive"],
  ["r14-ai-intel","core/claude_ai.js","filter(lc => lc.turn === G.turn)","filter(lc => lc.turn < G.turn)","city lost filter"],
  ["r11-ai-diagnostics","render/boot_screens.js","if (r.status === 429)","if (r.status === 499)","限流"],
  ["r27-fast-forward-load","core/tick.js","await nextTurn();\n    // A load or return to title has already reset the controls for another game.\n    if(gameEpoch !== _claudeAIGameEpoch) return;","await nextTurn();"],
  ["r28-final-turn","core/tick.js","if(_aliveFF.length <= 1 && !alreadyWon){","if(_aliveFF.length <= 1 && !G._victoryShown){"],
  ["r28-final-turn","core/tick.js","if(G.factions[G.playerFac]?._eliminated) break;",""],
  ["r23-rumor-stale-owner","chains/diplomacy.js","if(cityId && selectedCity?.fac !== target)","if(false)"],
];

const root = path.resolve(__dirname, '..');
const output = path.join(__dirname, 'artifacts', 'mutation');
fs.mkdirSync(output, { recursive: true });
const copy = fs.mkdtempSync(path.join(output, 'run-'));
console.log(copy);
const names = fs.readdirSync(__dirname).filter(name => !['artifacts', 'baseline'].includes(name));
for (const name of ['src', 'assets', 'project_romance_v181.html', ...names.map(name => path.join('tests', name))]) {
  fs.cpSync(path.join(root, name), path.join(copy, name), { recursive: true });
}

function run(test, stage) {
  const result = spawnSync(process.execPath, ['tests/audit/full/' + test + '.cjs'], {
    cwd: copy, encoding: 'utf8', timeout: 150000,
  });
  if (result.error) throw result.error;
  const log = result.stdout + result.stderr;
  fs.writeFileSync(path.join(copy, test + '-' + stage + '.log'), log);
  return { code: result.status, log };
}

// Group controls by script. Every change is applied to original bytes and reverted in finally.
const control = new Map();
let failed = 0;
for (const [i, [test, file, before, after, expected]] of mutations.entries()) {
  const target = path.join(copy, 'src', file);
  const raw = fs.readFileSync(target, 'utf8');
  const source = raw.replace(/\r\n/g, '\n');
  const label = String(i+1).padStart(2,'0')+' '+test;
  try {
    assert.notEqual(before,after);
    assert.equal(source.split(before).length, 2, 'Expected a unique site');
    if(!control.has(test)) control.set(test,run(test,'control'));
    assert.equal(control.get(test).code,0,'Control failed');
    fs.writeFileSync(target, source.replace(before,()=>after));
    const changed = run(test,'changed-'+(i+1));
    // The four browser-side check() assertions throw labeled errors, not node AssertionError.
    const rejected = changed.code === 1 && (typeof expected === 'string'
      ? changed.log.startsWith('page.evaluate: Error: '+expected) && changed.log.includes('at check (')
      : /AssertionError/.test(changed.log) && (!expected || expected.test(changed.log)));
    if(!rejected) failed++;
    console.log(rejected?'CAUGHT':'REVIEW',label,file);
  } catch(e) {
    failed++;
    console.log('ERROR',label,e.message.slice(0,150));
  } finally {
    fs.writeFileSync(target, raw);
  }
}
console.log(JSON.stringify({total:mutations.length, controls:control.size,failed}));
if(failed) process.exitCode=1;
