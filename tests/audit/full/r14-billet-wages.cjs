'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r14-billet-wages');
  try {
    await setup(page, 'field');
    const data = await page.evaluate(() => {
      const fid = 'wei';
      const city = G.cities.xuchang;
      const fac = G.factions[fid];
      G.units = [];
      Object.values(G.cities).forEach(c => { c.billetPool = []; });
      const entry = (id, troops, readyTurn) => ({ id, troops, readyTurn });
      city.billetPool = [entry('old-save', 1500), entry('arrived', 750, G.turn),
        entry('small', 624, G.turn), entry('traveling', 1900, G.turn + 1)];
      G.cities.chengdu.billetPool = [entry('foreign', 10000, G.turn)];
      fac._postBuffs = { upkeep: 0.2 };
      fac._tech.researched.add('mil13');
      _techEffectCache = {};
      function sample(gold) {
        fac.res.gold = gold;
        showFacBreakdown(new MouseEvent('click'), 'gold', fid);
        const row = label => [...document.querySelectorAll('#bdTip .bd-row')]
          .find(r => r.querySelector('.bd-label')?.textContent === label)?.querySelector('.bd-val')?.textContent;
        const fieldText = row('野战军饷'), billetText = row('屯田军饷');
        const quote = getFacUnitSalary(fid);
        const field = getFieldArmySalary(fid);
        processUnitSalary();
        return { fieldText, billetText, quote, field, actual: gold - fac.res.gold,
          debt: fac._salaryDebt, turns: fac._salaryDebtTurns };
      }
      const billetsOnly = sample(100);
      const insufficient = sample(1);
      const cleared = sample(3);
      G.turn++;
      const unit = createUnit({ fac: fid, spawnCityId: city.id,
        squads: [{ genName: '曹仁', type: 'heavy', troops: 1000, maxTroops: 1000, morale: 80 }],
      });
      G.units = [unit];
      const combined = sample(100);
      return { billetsOnly, insufficient, cleared, combined };
    });
    assert.equal(data.billetsOnly.field, 0);
    assert.equal(data.billetsOnly.quote, 3);
    assert.equal(data.billetsOnly.actual, 3);
    assert.match(data.billetsOnly.billetText, /^-3\/旬/);
    assert.equal(data.billetsOnly.debt, 0);
    assert.equal(data.insufficient.actual, 1);
    assert.equal(data.insufficient.debt, 2 / 3);
    assert.equal(data.insufficient.turns, 1);
    assert.equal(data.cleared.actual, 3);
    assert.equal(data.cleared.debt, 0);
    assert.equal(data.cleared.turns, 0);
    assert.equal(data.combined.field, 9);
    assert.match(data.combined.fieldText, /^-9\/旬/);
    assert.match(data.combined.billetText, /^-6\/旬/);
    assert.equal(data.combined.quote, 15);
    assert.equal(data.combined.actual, 15);
    console.log('PASS arrived billet wage charging, field modifiers, budget, display, and arrears');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

