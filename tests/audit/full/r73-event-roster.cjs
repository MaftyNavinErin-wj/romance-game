'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r73-event-roster');
  try {
    await start214ShuDirect(page);

    const results = [];
    for (const change of ['stays', 'leaves', 'poached', 'dies']) {
      const result = await page.evaluate(async change => {
        const fid = 'shu';
        const counterpart = 'wu';
        const name = '张飞';
        G.playerFac = fid;
        initGame('214');
        _fastForward = false;
        G.turn = 18;
        G.units = [];
        G.genNaturalDeathTurn = {};
        G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(event => !['drought', 'general_ceremony'].includes(event.id))
          .map(event => [event.id, 100]));
        G._eventCatCooldown = {};
        for (const city of Object.values(G.cities)) city.morale = 75;
        const dryCity = Object.values(G.cities).find(city => city.fac === fid && CITY_MAP[city.id].r < 19)
          || Object.values(G.cities).find(city => CITY_MAP[city.id].r < 19 && !city.isCapital);
        dryCity.fac = fid;
        Math.random = () => 0;

        G.genJoinTurn[name] = 1;
        G.genLoyalty[name] = G.loyaltyAccum[name] = change === 'leaves' ? 5 : change === 'poached' ? 35 : 75;
        if (change === 'poached') checkLoyaltyThresholds();
        G.wildPoolTurn = G.turn;
        let queuedWhilePresent;
        runAI = async () => {
          const queued = G._eventQueue.find(event => event.def.id === 'general_ceremony');
          queuedWhilePresent = queued?.ctx.allCands.includes(name) && hasFacGen(fid, name);
          // Inject just the roster-changing AI action in its usual phase, after the roll.
          if (change === 'poached') _aiDoPoach(name, counterpart, fid, 3000);
          if (change === 'dies') killGen(name, null);
        };
        await nextTurn();
        const rosterState = hasFacGen(fid, name) ? 'stays' : hasFacGen(counterpart, name) ? 'poached'
          : G.deadGenerals.has(name) ? 'dies' : G.wildPool.includes(name) ? 'leaves' : 'missing';
        if (G._pendingEvent?.def.id !== 'drought') throw Error('The drought must precede the ceremony');
        document.querySelector('#eventModal [onclick="resolveEventChoice(0)"]').click();

        return { turn: G.turn, queuedWhilePresent, rosterState };
      }, change);

      await page.waitForFunction(() => G._pendingEvent?.def.id === 'general_ceremony');
      const settlement = await page.evaluate(() => {
        const name = '张飞';
        const fid = 'shu';
        const ledger = general => [G.genLoyalty[general], G.genStatExp[general]?.com ?? 0, G.genStatExp[general]?.war ?? 0];
        const expectedExp = 25 * (1 + getTechEffect(fid, 'statExpMult')) *
          (hasFacGen(fid, '董允') && genHasOffice('董允', fid) ? 1.2 : 1);
        document.querySelector('#eventModal [onclick="resolveEventChoice(0)"]').click();
        const options = Array.from(document.querySelectorAll('#ceremonyModal .crm-cb'));
        const ghost = options.find(option => option.value === name);
        const picks = ghost ? [ghost, ...options.filter(option => option !== ghost).slice(0, 4)] : options.slice(0, 5);
        const control = picks.find(option => option.value !== name).value;
        const before = { target: ledger(name), control: ledger(control) };
        for (const option of picks) option.click();
        document.querySelector('#crm-confirm').click();
        return {
          listed: !!ghost, before, target: ledger(name), control: ledger(control), expectedExp,
          fired: G._eventFired.general_ceremony, confirmed: !document.getElementById('ceremonyModal')
        };
      });
      results.push({ change, ...result, ...settlement });
    }

    console.log(JSON.stringify(results));
    for (const result of results) {
      assert.equal(result.turn, 19);
      assert.equal(result.queuedWhilePresent, true, `${result.change}: the real roll finds the serving candidate`);
      assert.equal(result.rosterState, result.change, `${result.change}: the roster changes before the ceremony`);
      assert.equal(result.confirmed, true, `${result.change}: five valid officers can still accept the ceremony`);
      assert.equal(result.fired, 19);
      assert.equal(result.control[0], Math.min(100, result.before.control[0] + 10));
      assert.equal(result.listed, result.change === 'stays', `${result.change}: the picker only offers serving officers`);
      assert.deepEqual(result.target, result.change === 'stays'
        ? [Math.min(100, result.before.target[0] + 10), result.before.target[1] + result.expectedExp,
          result.before.target[2] + result.expectedExp]
        : result.before.target, `${result.change}: settlement only rewards serving officers`);
    }
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
