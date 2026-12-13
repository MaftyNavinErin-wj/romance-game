'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-duty-reassignment', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const faction = G.factions[fid];
      const [gentry, other] = ['gentry', 'humble'].map(origin =>
        G.generals[fid].find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.origin === origin));
      const city = G.cities.chengdu;
      const secondCity = Object.values(G.cities).find(c => c.fac === fid && c !== city);
      for (const c of Object.values(G.cities)) if (c.fac === fid) c.prefect = null;
      G.turn = 45;
      faction.strategist = null;
      const names = [gentry.name, other.name];
      for (const name of names) {
        G.genLoyalty[name] = 70;
        G.loyaltyAccum[name] = 70.4;
      }
      const account = () => ({
        appointments: [city.prefect, secondCity.prefect, faction.strategist],
        loyalty: names.map(n => [G.genLoyalty[n], G.loyaltyAccum[n]]),
        power: faction.ethos.power,
        changed: Object.keys(G._dutyChanges?.turn === G.turn ? G._dutyChanges.names : {}).sort(),
      });
      const invalid = [setPrefect('absent', gentry.name), setStrategist('absent', gentry.name),
        setStrategist(fid, G.generals.wei[0].name)];
      const founder = G.generals[fid].find(g => g !== gentry && g.role !== 'ruler' && seniority(g.name, fid) === 'founding');
      G.genJoinSource[gentry.name] = 'capture';
      G.genJoinTurn[gentry.name] = G.turn - 20;
      delete G.genOrigFac[gentry.name];
      G.genFactionMod = undefined;
      G.genFactionModLog = undefined;
      const initial = account();
      const appointed = setPrefect(city.id, gentry.name);
      const afterFirst = account();
      const founderLogs = G.genFactionModLog[founder.name].slice();
      const defectorLogs = G.genFactionModLog[gentry.name].slice();
      const founderBreakdown = getGenFactionModBreakdown(founder.name, fid).items;
      const defectorBreakdown = getGenFactionModBreakdown(gentry.name, fid).items;
      const founderReaction = founderLogs.find(e => e.event === '降将任太守');
      const applicantReaction = defectorLogs.find(e => e.event === '任命官职');
      const repeated = [setPrefect(city.id, gentry.name), setStrategist(fid, gentry.name), setPrefect(city.id, null)];
      const afterRepeated = account();
      G.turn++;
      const reassigned = setPrefect(secondCity.id, gentry.name);
      const strategist = setStrategist(fid, other.name);
      const afterMove = account();
      G.turn++;
      const replaced = setPrefect(secondCity.id, other.name);
      const sharedLock = setStrategist(fid, null);
      const afterReplace = account();
      G.turn++;
      const dismissed = setStrategist(fid, null);
      const afterDismissal = account();
      const rulerInt = getFactionRuler(fid) && getStrategistInt(fid);
      faction.strategist = 'stale';
      const staleInt = getStrategistInt(fid);
      const missingInt = getStrategistInt('absent');
      return { names, initial, invalid, appointed, afterFirst, repeated, afterRepeated, reassigned, strategist,
        afterMove, replaced, sharedLock, afterReplace, dismissed, afterDismissal, rulerInt, staleInt, missingInt,
        founderReaction, applicantReaction, founderBreakdown, defectorBreakdown };
    });
    const [gentry, other] = state.names;
    assert.deepEqual(state.invalid, [false, false, false]);
    assert.equal(state.appointed, true);
    assert.deepEqual(state.afterFirst.appointments, [gentry, null, null]);
    assert.equal(state.afterFirst.loyalty[0][0], 78);
    assert.ok(state.afterFirst.power < state.initial.power);
    assert.deepEqual(state.repeated, [false, false, false]);
    assert.deepEqual(state.afterRepeated, state.afterFirst);
    assert.deepEqual([state.reassigned, state.strategist], [true, true]);
    assert.deepEqual(state.afterMove.appointments, [null, gentry, other]);
    assert.deepEqual(state.afterMove.loyalty.map(([loyalty]) => loyalty), [86, 75]);
    assert.deepEqual([state.replaced, state.sharedLock, state.dismissed], [true, false, true]);
    assert.deepEqual(state.afterReplace.appointments, [null, other, other]);
    assert.deepEqual(state.afterReplace.loyalty.map(([loyalty]) => loyalty), [83, 83]);
    assert.deepEqual(state.afterDismissal.appointments, [null, other, null]);
    assert.deepEqual(state.afterDismissal.loyalty.map(([loyalty]) => loyalty), [83, 81]);
    assert.equal(state.founderReaction.delta, -3);
    assert.equal(state.applicantReaction.delta, 2);
    assert.ok(state.founderBreakdown.some(item => item.label.includes('创始团队不满') && item.delta === -0.1));
    assert.ok(state.defectorBreakdown.some(item => item.label === '本派系武将担任太守' && item.delta === 0.15));
    assert.equal(state.staleInt, state.rulerInt);
    assert.equal(state.missingInt, 60);
    console.log('PASS prefect relocation and shared duty lock with strategist dismissal');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
