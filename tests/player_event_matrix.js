'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

const CASES = [
  ['gen_restless', 'wei', '闲将低忠、未部署未任官、入仕满6旬'],
  ['gen_conflict', 'wu', '同部两将亲密度低于−30，至少一人在任', 2],
  ['gen_overpowered', 'wei', '非君主主将武统总和超过170，入仕满12旬，无忠义'],
  ['gen_referral', 'shu', '在野武将与在仕引荐人有合格关系，引荐人忠诚为80'],
  ['gentry_offer', 'wei', '城豪族大于70，当地士族份额超过20%'],
  ['gentry_pressure', 'wu', '江东士族份额超过35%，至少三人无官职', 2],
  ['humble_complaint', 'wu', '至少三名寒门无官职，士族占在任武将逾60%', 1],
  ['gentry_unrest', 'wei', '城豪族20、当地士族份额低于10%、无本地太守'],
  ['general_ceremony', 'wei', '至少五名非君主武将武统总和达到165'],
  ['bronze_tower', 'wei', '曹操仍在位，拥有至少15城'],
  ['chu_shi_biao', 'shu', '占汉中、诸葛亮任丞相、与魏敌对、至少三支部队'],
  ['scout_report', 'wei', '野战部队四格内有已探索未照亮地块'],
  ['lure_ambush', 'wei', '己方部队停驻林地，可见敌军位于四格内'],
  ['supply_crisis', 'wei', '己方存活部队已断补给一旬'],
  ['enemy_starving', 'wei', '己方部队位于敌境，六格内有可见断粮敌军'],
  ['envoy_visit', 'wei', '非敌对、非附庸目标至少三城，友好度30至60'],
  ['distant_alliance', 'wei', '蜀与魏敌对，吴邻接蜀且对蜀低于20、对魏高于30'],
  ['three_kingdoms_settled', 'wei', '第72旬，三方各10城以上，近12旬无易手，彼此友好度不低于−10'],
  ['scholar_visit', 'wei', '己方有城，并从城附近找听讲武将'],
  ['refugee_influx', 'wei', '本旬非叛军城市易手，易手城八格内有己方城市'],
  ['harvest_bounty', 'wei', '秋季，己方一城存粮足够超过8旬', 1],
  ['warrior_rivalry', 'shu', '两位武力至少90的非君主，至少一人傲，亲密度在门槛内'],
  ['defector_test', 'wei', '未编入部队的降将入仕满6旬且未逾120旬'],
  ['propaganda_war', 'wei', '与蜀交战，存在满足智力或政治门槛的文官'],
  ['reckless_trouble', 'wei', '鲁莽武将担任太守或在城中驻军'],
  ['anti_corruption', 'wei', '至少四城，金产加权腐败率至少15%，有政治至少80的非君主'],
  ['juxiaolian', 'wei', '至少四城、三名有士族标签的非君主'],
];

function prepare({ id, choiceIndex }) {
  const fid = G.playerFac;
  const cities = Object.values(G.cities).filter(city => city.fac === fid);
  const unit = G.units.find(unit => unit.fac === fid);
  const enemy = G.units.find(unit => unit.fac === 'shu');
  const loyalty = G.genLoyalty;
  const res = G.factions[fid].res;
  const check = (value, message) => { if (!value) throw new Error(`${id}: ${message}`); };
  const setRelation = (a, b, status, rel) => {
    G.diplo[`${a}-${b}`] = { status, rel };
    G.diplo[`${b}-${a}`] = { status, rel };
  };
  const setPosition = (unit, q, r) => { unit.hq = q; unit.hr = r; };
  const makeIdle = name => {
    delete G.genPost[name];
    cities.filter(city => city.prefect === name).forEach(city => { city.prefect = null; });
    G.units.forEach(unit => { unit.squads = unit.squads.filter(squad => squad.genName !== name); });
  };
  // Keep conditions and effects intact. Only make the fixture's chance rolls deterministic.
  Math.random = () => 0;

  switch (id) {
    case 'gen_restless':
      makeIdle('乐进');
      G.turn = 7;
      G.genJoinTurn['乐进'] = 1;
      loyalty['乐进'] = 60;
      break;
    case 'gen_overpowered': {
      const commander = G.generals[fid].find(g => g.role !== 'ruler' && g.war + g.com > 170 &&
        !getGenMeta(g.name).values.includes('忠义'));
      check(commander, 'no qualifying commander');
      const squad = { ...unit.squads[0], genName: commander.name };
      makeIdle(commander.name);
      unit.squads.unshift(squad);
      G.turn = 13;
      G.genJoinTurn[commander.name] = 1;
      break;
    }
    case 'gen_referral': {
      G.turn = (218 - G.startYear) * 36 + 1;
      refreshWildPool();
      const relationshipTypes = ['义兄弟', '义友', '同乡', '同窗', '挚友', '同僚', '同谋'];
      const match = G.wildPool.find(name => getGenMeta(name).relations.some(rel =>
        relationshipTypes.includes(rel.type) && G.generals[fid].some(gen => gen.name === rel.name)));
      check(match, 'no eligible wild general with an in-service relation');
      const referrer = getGenMeta(match).relations.find(rel =>
        relationshipTypes.includes(rel.type) && G.generals[fid].some(gen => gen.name === rel.name));
      loyalty[referrer.name] = 80;
      G.wildPool = [match];
      break;
    }
    case 'gentry_pressure': {
      const retained = new Set(['陆逊', '顾雍', '全琮', '朱桓', '骆统']);
      G.generals[fid] = G.generals[fid].filter(g => g.role === 'ruler' || retained.has(g.name));
      retained.forEach(name => { makeIdle(name); loyalty[name] = 80; });
      G.turn = 2; // Start from a fresh turn's influence calculation for the reduced roster.
      break;
    }
    case 'gentry_unrest': {
      const influence = calcFactionInfluence(fid);
      const affected = cities.find(city => {
        const local = STATE_TO_GENTRY_FAC[CITY_TO_STATE[city.id]];
        return local && (influence.factions[local]?.influence ?? 0) / influence.total < 0.1;
      });
      check(affected, 'no owned city with low local influence');
      affected.counties?.forEach(county => { county.loyalty = 20; });
      affected.gentry = 20;
      affected.prefect = null;
      break;
    }
    case 'chu_shi_biao': {
      G.cities.hanzhong.fac = fid;
      G.genPost['诸葛亮'] = '丞相';
      setRelation('shu', 'wei', 'enemy', 20);
      // Add the missing third squad using a real general and troop template.
      const reserve = structuredClone(unit);
      reserve.id = 'test-reserve';
      reserve.squads = [{ ...reserve.squads[0], genName: '庞统' }];
      G.units.push(reserve);
      unit.squads[0].morale = 80;
      break;
    }
    case 'scout_report': {
      unit.status = 'halt';
      const near = fogBFS(unit.hq, unit.hr, 4)[1];
      G.fog[fid][near] = FOG_EXPLORED;
      break;
    }
    case 'lure_ambush': {
      const [forest] = Object.entries(HEX_TERRAIN).find(([, type]) => type === 'forest');
      const { col, row } = hparse(forest);
      setPosition(unit, col, row);
      const next = hexNeighbors(col, row).find(({ col, row }) => HEX_TERRAIN[hkey(col, row)] === 'forest');
      check(next, 'test forest has no neighboring forest tile');
      setPosition(enemy, next.col, next.row);
      setRelation(fid, 'shu', 'enemy', 20);
      unit.status = 'halt';
      G.fog[fid][hkey(enemy.hq, enemy.hr)] = FOG_VISIBLE;
      break;
    }
    case 'supply_crisis':
      unit._noSupplyTurns = 1;
      break;
    case 'enemy_starving': {
      const city = Object.values(G.cities).find(c => c.fac === 'shu');
      const { q, r } = CITY_MAP[city.id];
      setPosition(unit, q, r);
      setPosition(enemy, q, r);
      setRelation(fid, 'shu', 'enemy', 20);
      enemy._noSupplyTurns = 1;
      G.fog[fid][hkey(q, r)] = FOG_VISIBLE;
      break;
    }
    case 'distant_alliance':
      setRelation(fid, 'shu', 'enemy', 20);
      setRelation('wu', 'shu', 'neutral', 10);
      setRelation('wu', fid, 'neutral', 40);
      break;
    case 'three_kingdoms_settled':
      G.turn = 72;
      Object.values(G.cities).slice(0, 30).forEach((city, index) => {
        city.fac = ['wei', 'shu', 'wu'][Math.floor(index / 10)];
      });
      setRelation('wei', 'shu', 'neutral', 20);
      setRelation('wei', 'wu', 'neutral', 20);
      setRelation('shu', 'wu', 'neutral', 20);
      break;
    case 'refugee_influx': {
      const nearby = Object.values(G.cities).find(c => c.fac === 'shu' &&
        cities.some(own => hexDist(CITY_MAP[c.id].q, CITY_MAP[c.id].r, CITY_MAP[own.id].q, CITY_MAP[own.id].r) <= 8));
      check(nearby, 'no enemy city near player border');
      nearby.fac = 'wu';
      G._cityChangeLog.push({ turn: G.turn, cityId: nearby.id, from: 'shu', to: 'wu' });
      break;
    }
    case 'harvest_bounty':
      G.seasonIdx = SEASONS.indexOf('秋');
      cities[0].storage = 100000;
      break;
    case 'defector_test':
      makeIdle('张郃');
      G.turn = 7;
      G.genJoinTurn['张郃'] = 1;
      G.genJoinSource['张郃'] = 'capture';
      loyalty['张郃'] = 60;
      break;
    case 'propaganda_war':
      setRelation(fid, 'shu', 'enemy', 20);
      break;
  }

  const def = EVENT_DEFS.find(def => def.id === id);
  check(def?.playerOnly, 'not a player-only event definition');
  let blocked;
  switch (id) {
    case 'bronze_tower':
      blocked = def.condition('shu');
      break;
    case 'chu_shi_biao':
      blocked = def.condition('wei');
      break;
    case 'supply_crisis':
      unit._noSupplyTurns = 0;
      blocked = def.condition(fid);
      unit._noSupplyTurns = 1;
      break;
    case 'three_kingdoms_settled':
      G.turn = 71;
      blocked = def.condition(fid);
      G.turn = 72;
      break;
    case 'refugee_influx': {
      const changes = G._cityChangeLog;
      G._cityChangeLog = [];
      blocked = def.condition(fid);
      G._cityChangeLog = changes;
      break;
    }
    default:
      Math.random = () => 0.99;
      blocked = def.condition(fid);
      Math.random = () => 0;
  }
  check(!blocked, 'condition triggered in the blocked control');
  const context = def.condition(fid);
  check(context, 'condition did not trigger for the fixture');
  const ctx = { ...context, fid };
  const options = def.choices(ctx);
  const choice = options[choiceIndex];
  check(choice && !choice.disabled, 'selected option is unavailable');

  const outcome = () => {
    switch (id) {
      case 'gen_restless': return [loyalty[ctx.genName], G._eventPromises.at(-1)?.type ?? null];
      case 'gen_conflict': return [res.gold, getIntimacy(ctx.genA, ctx.genB)];
      case 'gen_overpowered': return [G.factions[fid].ethos.power, loyalty[ctx.genName]];
      case 'gen_referral': return [G.generals[fid].some(g => g.name === ctx.wildName), G.wildPool.includes(ctx.wildName)];
      case 'gentry_offer': return [res.gold, ctx.city.gentry];
      case 'gentry_pressure': return loyalty[ctx.noOfficeGens[0]];
      case 'humble_complaint': return loyalty[ctx.complainerName];
      case 'gentry_unrest': return [res.gold, ctx.city.gentry];
      case 'general_ceremony': return !!document.getElementById('ceremonyModal');
      case 'bronze_tower': return res.gold;
      case 'chu_shi_biao': return unit.squads[0].morale;
      case 'scout_report': return [res.gold, ctx.unit._scoutBonus?.radius ?? null];
      case 'lure_ambush': return ctx.unit.status;
      case 'supply_crisis': return ctx.unit._extraRations ?? 0;
      case 'enemy_starving': return [ctx.unit.status, ctx.unit._starvWatch?.targetId ?? null];
      case 'envoy_visit': return [res.gold, G.diplo[`${fid}-${ctx.targetFid}`].rel];
      case 'distant_alliance': return [res.gold, G._threatBonus?.[ctx.allyFid]?.[ctx.enemyFid] ?? 0];
      case 'three_kingdoms_settled': return G.diplo['wei-shu'].rel;
      case 'scholar_visit': return [res.gold, ctx.city.popQuality];
      case 'refugee_influx': return [ctx.city.pop, ctx.city.morale];
      case 'harvest_bounty': return ctx.city._grainBonus ?? 0;
      case 'warrior_rivalry': return getIntimacy(ctx.genA, ctx.genB);
      case 'defector_test': return [loyalty[ctx.genName], G._eventPromises.at(-1)?.type ?? null];
      case 'propaganda_war': return G.reputation[fid];
      case 'reckless_trouble': return [res.gold, loyalty[ctx.genName]];
      case 'anti_corruption': return G.courtDecrees?.filter(d => d.name === '严刑峻法').length ?? 0;
      case 'juxiaolian': return G._juxiaolianBonus?.[fid] ?? 0;
    }
    throw new Error(`Missing effect reader for ${id}`);
  };

  if (id === 'humble_complaint') loyalty[ctx.complainerName] = 80;
  const before = outcome();
  const expected = () => {
    switch (id) {
      case 'gen_restless': return [before[0] + 8, 'B1_deploy'];
      case 'gen_conflict': return [before[0] - 100, before[1] + (before[1] < -50 ? 5 : 10)];
      case 'gen_overpowered': return [before[0] - 3, Math.min(100, before[1] + (getGenMeta(ctx.genName).values.includes('野心') ? 3 : 8))];
      case 'gen_referral': return [true, false];
      case 'gentry_offer': return [before[0] + 500, Math.min(100, before[1] + 8)];
      case 'gentry_pressure': return before - 5;
      case 'humble_complaint': return before + 2;
      case 'gentry_unrest': return [before[0] - 400, before[1] + 15];
      case 'general_ceremony': return true;
      case 'bronze_tower': return before - 800;
      case 'chu_shi_biao': return before + 10;
      case 'scout_report': return [before[0] - 100, 3];
      case 'lure_ambush': return 'ambush';
      case 'supply_crisis': return before + 2;
      case 'enemy_starving': return ['camp', ctx.enemyUnit.id];
      case 'envoy_visit': return [before[0] - 300, before[1] + 20];
      case 'distant_alliance': return [before[0] - 200, before[1] + 50];
      case 'three_kingdoms_settled': return 29;
      case 'scholar_visit': return [before[0] - 100, Math.min(100, (before[1] ?? 80) + 3)];
      case 'refugee_influx': return [Math.floor(before[0] * 1.08), Math.max(0, before[1] - 3)];
      case 'harvest_bounty': return before + 0.15;
      case 'warrior_rivalry': return before + 25;
      case 'defector_test': return [before[0] + 15, 'G7_deploy'];
      case 'propaganda_war': return before + 3;
      case 'reckless_trouble': return [before[0] - 200, before[1] - 5];
      case 'anti_corruption': return before + 1;
      case 'juxiaolian': return before + 2;
    }
    throw new Error(`Missing effect expectation for ${id}`);
  };
  window.readPlayerEventOutcome = outcome;
  G._eventQueue.push({ def, fid, ctx, forPlayer: true });
  check(_popEventQueue(), 'existing player event queue rejected the event');
  return { name: def.name, label: choice.label, optionCount: options.length, before, expected: expected(),
    cooldown: def.cooldown, category: def.category, oneTime: !!def.oneTime, turn: G.turn };
}

async function main(launch = launchGame) {
  const { browser, context, page: title } = await launch('player_event_matrix');
  const url = title.url();
  try {
    const ids = await title.evaluate(() => EVENT_DEFS.filter(def => def.playerOnly).map(def => def.id));
    assert.equal(ids.length, 27);
    assert.deepEqual(CASES.map(([id]) => id).sort(), ids.sort());
    let passed = 0;
    let offeredOptions = 0;
    const failures = [];
    for (const [id, fid, condition, choiceIndex = 0] of CASES) {
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await page.locator('#titleScreen .primary').click();
        await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
        await page.locator(`[onclick="startAs('${fid}','214')"]`).click();
        await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
        const fixture = await page.evaluate(prepare, { id, choiceIndex });
        offeredOptions += fixture.optionCount;
        const modal = page.locator('#eventModal');
        assert.match(await modal.locator('#eventModalTitle').textContent(), new RegExp(fixture.name));
        await modal.getByText(fixture.label, { exact: true }).click({ timeout: 3000 });
        const after = await page.evaluate(({ id, category }) => ({
          outcome: window.readPlayerEventOutcome(), pending: G._pendingEvent?.def.id ?? null,
          queue: G._eventQueue.length, turn: G.turn, cooldown: G._eventCooldown[id],
          categoryCooldown: G._eventCatCooldown[category], fired: G._eventFired[id] ?? null,
        }), { id, category: fixture.category });
        assert.deepEqual(after, {
          outcome: fixture.expected, pending: null, queue: 0, turn: fixture.turn,
          cooldown: fixture.cooldown, categoryCooldown: 3, fired: fixture.oneTime ? fixture.turn : null,
        });
        assert.equal(await modal.isVisible(), false);
        assert.deepEqual(pageErrors, []);
        passed++;
        console.log(`PASS ${id}（${fid}）${condition} → ${fixture.label} → ${JSON.stringify(fixture.before)} → ${JSON.stringify(after.outcome)}`);
      } catch (error) {
        failures.push(id);
        console.error(`FAIL ${id}（${fid}）${condition}`, error);
      } finally {
        await page.close();
      }
    }
    console.log(`已验证原定义的触发与阻断对照、排队展示、至少一项手选并结算：${passed}/${ids.length}；欠缺：${failures.length}。受控场景共展示 ${offeredOptions} 个选项，手选 ${passed} 个。自然对局与快进抽样另跑 player_event_paths.js。`);
    assert.deepEqual(failures, []);
  } finally {
    await browser.close();
  }
}

if (require.main === module) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { CASES, prepare, run: main };
