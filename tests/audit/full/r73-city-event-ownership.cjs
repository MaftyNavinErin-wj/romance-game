'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r73-city-event-ownership', launch, async () => {
    const { assert, click, def, init } = eventAudit;
    const failures = [];
    const check = (actual, expected, label) => {
      try { assert(actual, expected, label); }
      catch (error) { failures.push(error.message); }
    };
    const target = () => G.cities.xiangyang;
    const state = () => [
      target().pop, target().morale, target().siegeDecay,
      G.reputation.wei, G._eventCooldown.flood_siege ?? null,
      G._eventCatCooldown.military ?? null,
      G.logs.filter(entry => entry.msg.includes('被水淹')).length,
    ];
    const prompt = () => [
      G._pendingEvent?.def.id ?? null,
      G._eventQueue.map(event => event.def.id),
      document.getElementById('eventModal').style.display === 'flex',
    ];

    function setup(withPlague = false) {
      init();
      const allowed = withPlague ? ['plague', 'flood_siege'] : ['flood_siege'];
      G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(event => !allowed.includes(event.id))
        .map(event => [event.id, 100]));
      G._eventCatCooldown = {};
      G.seasonIdx = SEASONS.indexOf('夏');
      const army = G.units.find(unit => unit.fac === 'wei');
      Object.assign(army, { status: 'siege', siegeTarget: target().id });
      Object.assign(target(), { fac: 'shu', pop: 10000, morale: 60, siegeDecay: 0 });
      G.diplo['wei-shu'].status = 'enemy';
      invalidateCityCache();
      G.reputation.wei = 50;
      G.factions.wei.ethos.civil = 0;
      return army;
    }

    function transfer() {
      _triggerMajorRebellion(target());
      check([target().fac, isHostile('wei', target().fac)], ['rebel', true],
        'Xiangyang changes from Shu to another hostile owner');
    }

    const originalRoll = rollEventsV2;
    function roll() {
      originalRoll();
      const event = [G._pendingEvent, ...G._eventQueue].find(event => event?.def.id === 'flood_siege');
      assert(event?.ctx.cityId, 'xiangyang', 'the real event roll chooses Xiangyang');
    }
    const queueDelay = () => new Promise(resolve => setTimeout(resolve, 160));
    const expectedEffects = [9000, 45, 0.4, 47, 24, EVENT_CAT_COOLDOWN, 1];

    for (const changed of [false, true]) {
      const army = setup();
      roll();
      assert(prompt(), ['flood_siege', [], true], 'real rolled choice is shown');
      if (changed) transfer();
      const before = state();
      assert([army.status, army.siegeTarget], ['siege', 'xiangyang'], 'the same siege army remains alive and in place');
      click(0);
      check(state(), changed ? before : expectedEffects, 'active choice, city changed: ' + changed);
      check(prompt(), [null, [], false], 'selected or discarded active choice closes');
    }

    for (const changed of [false, true]) {
      setup(true);
      roll();
      assert(prompt(), ['plague', ['flood_siege'], true], 'the earlier plague leaves the real siege choice queued');
      if (changed) transfer();
      const before = state();
      click(0);
      await queueDelay();
      check(prompt(), changed ? [null, [], false] : ['flood_siege', [], true],
        'queued choice, city changed: ' + changed);
      if (G._pendingEvent?.def.id === 'flood_siege') click(0);
      check(state(), changed ? before : expectedEffects, 'queued choice effects, city changed: ' + changed);
    }

    for (const queued of [false, true]) {
      for (const changed of [false, true]) {
        setup(queued);
        roll();
        if (changed) transfer();
        const before = state();
        assert(await saveToSlot(1), true, 'save the real pending events to a slot');
        assert(await loadFromSlot(1), true, 'restore pending events from the slot');
        if (queued) {
          check(prompt(), ['plague', changed ? [] : ['flood_siege'], true], 'loaded queue keeps the earlier plague');
          click(0);
          await queueDelay();
        }
        check(prompt(), changed ? [null, [], false] : ['flood_siege', [], true],
          'loaded choice, queued: ' + queued + ', city changed: ' + changed);
        if (G._pendingEvent?.def.id === 'flood_siege') click(0);
        check(state(), changed ? before : expectedEffects,
          'loaded choice effects, queued: ' + queued + ', city changed: ' + changed);
      }
    }

    for (const change of ['cancel','retarget','disband','truce','own','switch']) {
      const army = setup();
      roll();
      if (change === 'cancel') cancelSiege(army.id);
      if (change === 'retarget') army.siegeTarget = 'chengdu';
      if (change === 'disband') G.units = G.units.filter(u=>u!==army);
      if (change === 'truce') G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'neutral';
      if (change === 'own') target().fac = G.playerFac;
      if (change === 'switch') army.fac = 'wu';
      const before = state();
      click(0);
      check(state(),before,'stale siege: '+change);
      check(prompt(),[null,[],false],'stale prompt closed: '+change);
    }

    const plague = def('plague');
    const originalChoices = plague.choices;
    const originalAI = runAI;
    for (const changed of [false, true]) {
      setup(true);
      let before;
      let after;
      plague.choices = function (ctx) {
        const choices = originalChoices(ctx);
        if (ctx.fid !== 'wei') return choices;
        return choices.map(choice => ({
          ...choice,
          effect() {
            choice.effect();
            // A prior same-turn event can settle before the queued siege decision.
            if (changed) transfer();
            before = state();
          },
        }));
      };
      rollEventsV2 = () => {
        G.seasonIdx = SEASONS.indexOf('夏');
        originalRoll();
        after = state();
      };
      runAI = async () => {};
      try {
        await fastForwardTurns(1);
        assert([G.turn, Boolean(before)], [2, true], 'fast-forward reaches the real earlier event');
        const [pop, morale, decay, rep, , , logs] = before;
        const expected = [pop - Math.floor(pop * 0.1), morale - 15, decay + 0.4,
          rep - 3, 24, EVENT_CAT_COOLDOWN, logs + 1];
        check(after, changed ? before : expected, 'automatic choice, city changed: ' + changed);
        check(prompt(), [null, [], false], 'fast-forward leaves no siege pop-up');
      } finally {
        rollEventsV2 = originalRoll;
        plague.choices = originalChoices;
        runAI = originalAI;
      }
    }

    if (failures.length) throw new Error(failures.join('\n'));
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });