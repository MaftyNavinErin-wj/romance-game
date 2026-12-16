'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-ai-formation');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const city = G.cities.xuchang;
      const fac = G.factions[fid];
      const leader = '曹仁';
      const assigned = '满宠';
      const make = (name, troops) => ({ genName: name, type: 'heavy', troops, maxTroops: troops, morale: 75 });
      GEN_CLASS[leader] = ['commander'];
      GEN_CLASS[assigned] = ['minister', 'strategist'];
      const unit = createUnit({ fac: fid, spawnCityId: city.id, squads: [make(leader, 1000), make(assigned, 1000)] });
      const classes = unit.squads.map(getSquadClass);
      const originalBuff = getUnitClassBuffs(unit);
      G.units = [unit];
      const reserve = createUnit({ fac: fid, spawnCityId: city.id, squads: [make('曹洪', 3000)] });
      G.units.push(reserve);
      const stock = { gold: 20000, iron: 20000, wood: 20000, horses: 20000 };
      Object.assign(fac.res, stock);
      fac._aiBudget = { military: 20000 };
      city.pop = 250000;
      city.popQuality = 80;
      city.morale = 60;
      const snap = () => JSON.stringify({ gold: fac.res.gold, budget: fac._aiBudget, unit, reserve, city });
      const changes = [];
      const rejected = (label, act) => {
        const before = snap();
        act();
        if (snap() !== before) changes.push(label);
      };
      rejected('absent AI expansion', () => aiDoExpand('missing'));
      rejected('absent AI add squad', () => aiDoAddSquad('missing'));
      Object.assign(fac.res, { iron: 0, wood: 0, horses: 0 });
      rejected('expansion without materials', () => aiDoExpand(fid));
      rejected('extra squad without materials', () => aiDoAddSquad(fid));
      Object.assign(fac.res, stock);
      const expansionGold = calcRecruitCost(fid, city.id, 2000, 1);
      aiDoExpand(fid);
      const expansion = { troops: unit.squads[0].troops, cap: unit.squads[0].maxTroops,
        ready: unit.mobilizingTurns, ap: unit._apRemaining, gold: stock.gold - fac.res.gold,
        iron: stock.iron - fac.res.iron, wood: stock.wood - fac.res.wood,
        quality: city.popQuality, morale: city.morale };
      // The one-squad reserve has priority over the two-squad unit for an added squad.
      const start = { ...fac.res };
      const budget = fac._aiBudget.military;
      aiDoAddSquad(fid);
      const squad = reserve.squads[1];
      const material = squad && calcSlotMatCost(squad.type, squad.maxTroops);
      const add = squad && { troops: squad.troops, cap: squad.maxTroops, target: squad._musterTarget,
        mustered: squad._mustered, turns: reserve.mobilizingTurns, ap: reserve._apRemaining,
        budgetChange: budget - fac._aiBudget.military, gold: start.gold - fac.res.gold,
        material: Object.fromEntries(Object.keys(material).map(key => [key, start[key] - fac.res[key]])),
        expectedMaterial: material, duplicate: unit.squads.some(member => member.genName === squad.genName) };
      processMobilizing();
      processMuster();
      const full = !isUnitMustering(reserve);
      processMuster();
      return { classes, full, buff: originalBuff.morale, changes, expansion, expansionGold, add,
        settled: squad && [squad.troops, squad._musterTarget, reserve.mobilizingTurns, reserve._apRemaining > 0] };
    });
    assert.deepEqual(result.classes, ['commander', 'strategist']);
    assert.equal(result.buff, 5);
    assert.equal(result.full, true);
    assert.deepEqual(result.changes, []);
    assert.deepEqual(result.expansion, {
      troops: 3000, cap: 3000, ready: 1, ap: 0, gold: result.expansionGold,
      iron: 88, wood: 20, quality: 79.2, morale: 59.04,
    });
    assert.deepEqual(result.add, {
      troops: 3000, cap: 5000, target: 5000, mustered: 3000, turns: 1, ap: 0,
      budgetChange: result.add.gold, gold: result.add.gold, material: result.add.expectedMaterial,
      expectedMaterial: result.add.expectedMaterial, duplicate: false,
    });
    assert.ok(result.add.gold > 0);
    assert.deepEqual(result.settled, [5000, null, 0, true]);
    console.log('PASS AI class assignment, expansion debit and independent squad muster');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });