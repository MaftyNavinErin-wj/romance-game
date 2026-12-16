'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-move-experience', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
    const read = () => page.evaluate(() => {
      const units = G.units.map(unit => [unit.level ?? null, unit.exp ?? null]);
      const merits = G.units.slice(0, 2).map(unit => G.genMerit[unit.squads[0].genName] || 0);
      return { units, merits, unnamedMerit: G.genMerit[''] ?? null, shown: Boolean(_currentBattleReport) };
    });

    const stage = attackWon => page.evaluate(attackWon => {
      const attacker = G.units.find(unit => unit.fac === 'wei');
      const defender = G.units.find(unit => unit.fac === 'shu');
      const regular = unit => ({ ...unit.squads[0], troops: 600 });
      const reserve = unit => ({
        ...structuredClone(unit), id: unit.id + '-reserve', level: 2, exp: 6,
        squads: [regular(unit)],
      });
      for (const unit of [attacker, defender]) {
        G.factions[unit.fac]._postBuffs.expGain = 0;
        unit.squads = [regular(unit), { type: 'light', troops: 300, genName: '' }];
        G.genMerit[unit.squads[0].genName] = 0;
      }
      attacker.level = attackWon ? 3 : undefined;
      attacker.exp = attackWon ? 2 : undefined;
      defender.level = attackWon ? 2 : UNIT_LEVEL_MAX - 1;
      defender.exp = attackWon ? 0 : UNIT_LEVEL_EXP.at(-1) - 10;
      G.units = [attacker, defender, reserve(attacker), reserve(defender)];

      // Stage the post-combat report so the normal modal and close handler settle it.
      const city = G.cities.chengdu;
      _battleReports.push({
        type: 'siege', atkWins: attackWon, atkFac: attacker.fac, defFac: defender.fac,
        cityName: city.name, citySize: city.size, atkNames: attacker.squads[0].genName,
        defNames: defender.squads[0].genName, atkTroops: 1200, defTroops: 1200,
        atkLost: 300, defLost: 300, _atkUnitIds: [attacker.id], _defUnitIds: [defender.id],
      });
      showNextBattleReport();
    }, attackWon);

    for (const attackWon of [false, true]) {
      await stage(attackWon);
      await close.waitFor();
      const before = await read();
      assert.equal(before.shown, true);
      assert.deepEqual(before.merits, [0, 0]);
      assert.deepEqual(before.units.slice(2), [[2, 6], [2, 6]]);
      assert.deepEqual(before.units.slice(0, 2), attackWon ? [[3, 2], [2, 0]] : [[null, null], [19, 140]]);

      await close.click();
      const settled = await read();
      assert.deepEqual(settled, {
        units: attackWon ? [[3, 17], [2, 5], [2, 6], [2, 6]] : [[1, 4], [20, 0], [2, 6], [2, 6]],
        merits: attackWon ? [8, 3] : [3, 8],
        unnamedMerit: null,
        shown: false,
      });
      await page.evaluate(() => closeBattleModal());
      assert.deepEqual(await read(), settled);
    }

    consoleCollector.assertClean();
    console.log('PASS siege report awards experience once to participants, handles legacy levels, and caps growth');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
