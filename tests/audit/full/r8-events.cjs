'use strict';

const assert = require('node:assert/strict');
const { boot } = require('../../rules/economy_harness.cjs');
const { prepare } = require('../../player_event_matrix');

async function game(faction, verify) {
  const { window, state, errors } = await boot(faction, '214');
  try {
    await verify(window, state);
    assert.deepEqual(errors, []);
  } finally {
    window.close();
  }
}

function isolate(window, state, id) {
  const defs = window.eval('EVENT_DEFS');
  state._eventCooldown = Object.fromEntries(defs.filter(def => def.id !== id).map(def => [def.id, 100]));
  state._eventCatCooldown = {};
  state._eventQueue = [];
  for (const [fid, faction] of Object.entries(state.factions)) faction._eliminated = fid !== state.playerFac;
  return defs.find(def => def.id === id);
}

function choose(window, state, def, index, narrative) {
  assert.equal(state._pendingEvent?.def, def);
  const modal = window.document.querySelector('#eventModal');
  assert.equal(modal.style.display, 'flex');
  assert.match(modal.textContent, narrative);
  const button = modal.querySelector(`[onclick="resolveEventChoice(${index})"]`);
  assert.ok(button && !button.disabled);
  button.click();
  assert.equal(state._pendingEvent, null);
  assert.equal(state._eventCooldown[def.id], def.cooldown);
}

async function flood() {
  await game('wu', (window, state) => {
    const def = isolate(window, state, 'flood');
    const faction = state.factions.wu;
    const gold = faction.res.gold;
    state.seasonIdx = window.eval("SEASONS.indexOf('夏')");
    window.Math.random = () => 0.06;
    window.rollEventsV2();
    assert.ok(!state._pendingEvent);
    window.Math.random = () => 0;
    window.rollEventsV2();
    const { city } = state._pendingEvent.ctx;
    const { morale, storage, pop } = city;
    choose(window, state, def, 2, /江水暴涨/);
    assert.deepEqual([city.morale, city.storage, city.pop, faction.res.gold],
      [Math.max(0, morale - 8), Math.floor(storage * 0.9), pop, gold]);
  });
}

async function horses() {
  for (const [faction, gold, choice, expected, narrative] of [
    ['wu', 800, 0, [0, 349], /江东虽水乡富庶/],
    ['shu', 399, 2, [399, 199], /陇西入蜀/],
  ]) {
    await game(faction, (window, state) => {
      const def = isolate(window, state, 'horse_trader');
      const stock = state.factions[faction].res;
      Object.assign(stock, { gold, horses: 200 });
      window.Math.random = () => 0;
      window.rollEventsV2();
      assert.ok(!state._pendingEvent);
      stock.horses = 199;
      window.rollEventsV2();
      if (choice === 2) {
        window.resolveEventChoice(0);
        assert.equal(state._pendingEvent?.def, def);
        assert.deepEqual([stock.gold, stock.horses], [gold, 199]);
      }
      choose(window, state, def, choice, narrative);
      assert.deepEqual([stock.gold, stock.horses], expected);
    });
  }
}

async function emperor() {
  await game('wei', (window, state) => {
    const def = isolate(window, state, 'return_emperor');
    const faction = state.factions.wei;
    const han = window.eval("G.generals.wei.filter(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.politics === 'uniHan').map(g => g.name)");
    assert.ok(han.length);
    state.emperor.holder = 'wei';
    faction.ethos.mandate = 24;
    window.rollEventsV2();
    assert.ok(!state._pendingEvent);
    faction.ethos.mandate = 25;
    state.genFactionMod = {};
    const reputation = state.reputation.wei;
    window.rollEventsV2();
    choose(window, state, def, 1, /天子蒙尘/);
    assert.equal(faction.ethos.mandate, 28);
    assert.equal(state.reputation.wei, reputation);
    assert.deepEqual(Object.keys(state.genFactionMod).sort(), Array.from(han).sort());
    for (const name of han) assert.equal(state.genFactionMod[name], -3);
  });
}

async function siege() {
  await game('wei', (window, state) => {
    const def = isolate(window, state, 'flood_siege');
    const unit = state.units.find(unit => unit.fac === 'wei');
    const city = state.cities.xiangyang;
    Object.assign(unit, { status: 'siege', siegeTarget: city.id });
    Object.assign(city, { fac: 'shu', siegeDecay: 0.7, pop: 12345, morale: 50 });
    state.seasonIdx = window.eval("SEASONS.indexOf('秋')");
    window.Math.random = () => 0.35;
    window.rollEventsV2();
    assert.ok(!state._pendingEvent);
    window.Math.random = () => 0.349;
    window.rollEventsV2();
    assert.equal(state._pendingEvent?.ctx.hist, true);
    const reputation = state.reputation.wei;
    choose(window, state, def, 0, /昔日水淹之法/);
    assert.deepEqual([city.siegeDecay, city.pop, city.morale, state.reputation.wei],
      [1, 11111, 35, reputation - 3]);
  });
}

async function localPrefect() {
  await game('wei', (window, state) => {
    const def = isolate(window, state, 'gentry_unrest');
    const faction = state.factions.wei;
    const city = state.cities.ye;
    const names = ['郭淮', '华歆', '郭女王'];
    for (const name of names) delete state.genPost[name];
    for (const place of Object.values(state.cities)) if (names.includes(place.prefect)) place.prefect = null;
    for (const unit of state.units) unit.squads = unit.squads.filter(squad => !names.includes(squad.genName));
    for (const place of Object.values(state.cities)) if (place.fac === 'wei' && place.gentry < 30) place.gentry = 50;
    city.counties.forEach(county => { county.loyalty = 20; });
    Object.assign(city, { prefect: null, gentry: 20 });
    faction.res.gold = 399;
    state.turn++;
    window.Math.random = () => 0;
    const candidates = def.condition('wei').localGentryGens;
    assert.ok(candidates.length >= 2);
    const best = Array.from(candidates).sort((a, b) => b.pol - a.pol)[0];
    window.eval('_fastForward = true');
    window.rollEventsV2();
    assert.equal(state._pendingEvent, null);
    assert.equal(state._eventCooldown[def.id], def.cooldown);
    assert.equal(city.prefect, best.name);
    assert.equal(city.gentry, 32);
    assert.equal(faction.res.gold, 399);
  });
}

async function fastForward() {
  for (const [id, faction, option] of [
    ['gen_restless', 'wei', 0], ['gen_conflict', 'wu', 2], ['gentry_pressure', 'wu', 1],
    ['humble_complaint', 'wu', 1], ['gentry_unrest', 'wei', 0],
    ['three_kingdoms_settled', 'wei', 0], ['defector_test', 'wei', 0],
  ]) {
    await game(faction, (window, state) => {
      const def = isolate(window, state, id);
      const prepared = window.eval(`(${prepare.toString()})(${JSON.stringify({ id, choiceIndex: option })})`);
      const event = state._pendingEvent;
      const otherLoyalty = event.ctx.noOfficeGens?.slice(1, 3).map(name => state.genLoyalty[name]);
      state._pendingEvent = null;
      window.document.querySelector('#eventModal').style.display = 'none';
      window.eval('_fastForward = true');
      if (id === 'gen_conflict') {
        const { genA } = event.ctx;
        delete state.genPost[genA];
        const city = Object.values(state.cities).find(city => city.fac === faction);
        city.prefect = genA;
      }
      if (id === 'three_kingdoms_settled') {
        const changes = ['wei', 'wu'].map(to => ({ turn: state.turn - 1, from: 'shu', to }));
        state._cityChangeLog = changes;
        window.rollEventsV2();
        assert.equal(state._eventCooldown[id], undefined);
        changes[0].from = 'rebel';
      }
      window.rollEventsV2();
      assert.equal(state._pendingEvent, null, id);
      assert.equal(state._eventCooldown[id], def.cooldown, id);
      if (id === 'gentry_pressure') {
        assert.ok(window.readPlayerEventOutcome() > prepared.before, id);
        event.ctx.noOfficeGens.slice(1, 3).forEach((name, index) => {
          assert.equal(state.genLoyalty[name], otherLoyalty[index] - 5, name);
        });
      } else {
        assert.deepEqual(window.readPlayerEventOutcome(), prepared.expected, id);
      }
    });
  }
}

(async () => {
  await flood();
  await horses();
  await emperor();
  await siege();
  await localPrefect();
  await fastForward();
  console.log('PASS: disaster, resource, court and siege choices, plus silent player event resolution');
})().catch(error => { console.error(error); process.exitCode = 1; });
