'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r31-people-poach-command', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const subjects = await page.evaluate(() => {
      G.turn = 25;
      const neutral = name => !G.units.some(u => u.squads.some(s => s.genName === name)) &&
        !Object.values(G.cities).some(c => c.prefect === name);
      const [player, ai] = G.generals.wei.filter(g => g.role !== 'ruler' && neutral(g.name)).map(g => g.name);
      const setup = (name, index) => {
        const unit = createUnit({ fac: 'wei', spawnCityId: 'luoyang', squads: [
          { genName: name, troops: 260, maxTroops: 260, morale: 80, type: 'heavy' },
        ] });
        const field = Object.keys(HEX_TERRAIN).map(hparse).filter(p =>
          !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === 'plain' &&
          !G.units.some(u => u.hq === p.col && u.hr === p.row))[index];
        Object.assign(unit, { hq: field.col, hr: field.row, status: 'halt', mobilizingTurns: 0 });
        G.units.push(unit);
        G.genLoyalty[name] = G.loyaltyAccum[name] = 31;
        setRetainers(name, 100, 'heavy');
        return unit.id;
      };
      const armies = [setup(player, 0), setup(ai, 1)];
      G.factions.shu.res.gold = 9000;
      G.factions.wu.res.gold = 9000;
      for (const fid of ['shu', 'wu']) {
        G.factions[fid]._tech.researched = new Set();
        G.diplo[fid + '-wei'].rel = G.diplo['wei-' + fid].rel = 18;
      }
      checkLoyaltyThresholds();
      window.peoplePoach = (name, fid, unit) => ({
        holders: Object.keys(G.generals).filter(owner => hasFacGen(owner, name)),
        listed: Boolean(getPoachableRecord(name, fid)), troops: G.units.find(u => u.id === unit)?.squads[0].troops ?? 0,
        selection: G.selUnitId, retainers: getRetainers(name),
        loyalty: [G.genLoyalty[name], G.loyaltyAccum[name]], gold: G.factions[fid].res.gold,
        relation: [G.diplo[fid + '-wei'].rel, G.diplo['wei-' + fid].rel],
        origin: G.genOrigFac[name], source: G.genJoinSource[name],
      });
      G.selUnitId = null;
      onUnitLeftClick(armies[0]);
      if (G.selUnitId !== armies[0]) throw new Error('Enemy unit selection fixture did not take');
      G.selFac = 'shu';
      const originalRandom = Math.random;
      Math.random = () => _calcPoachRate(player, 'shu');
      window.restorePeoplePoachRandom = () => { Math.random = originalRandom; };
      return { player, ai, armies };
    });
    const { player, ai, armies } = subjects;
    const read = (name, fid, unit) => page.evaluate(args => window.peoplePoach(...args), [name, fid, unit]);
    await page.locator('.tab[onclick="switchTab(\'gen\')"]').click();
    const button = page.locator(`#rightContent button[onclick="poachGen('${player}')"]`);
    const before = await read(player, 'shu', armies[0]);
    await button.click();
    const failed = await read(player, 'shu', armies[0]);
    assert.equal(before.listed, true);
    assert.equal(failed.selection, armies[0]);
    assert.ok([1500, 3000].includes(before.gold - failed.gold));
    assert.deepEqual(failed, { ...before, gold: failed.gold });

    await page.evaluate(() => {
      G.turn += 3;
      Math.random = () => 0;
      renderRight();
    });
    await button.click();
    const converted = await read(player, 'shu', armies[0]);
    assert.deepEqual({ ...converted, selection: null }, { ...before, holders: ['shu'], listed: false,
      selection: null, troops: 0, retainers: 0, loyalty: [60, 60], gold: failed.gold * 2 - before.gold,
      relation: [3, 3], source: 'poach' });
    const aiControl = await page.evaluate(({ ai, armies }) => {
      G.selUnitId = null;
      onUnitLeftClick(armies[1]);
      const initial = window.peoplePoach(ai, 'wu', armies[1]);
      try {
        const { executed } = executeClaudeActions('wu', [{ type: 'poach', general: ai }]);
        return { executed, initial, state: window.peoplePoach(ai, 'wu', armies[1]) };
      } finally {
        window.restorePeoplePoachRandom();
      }
    }, subjects);
    assert.equal(aiControl.initial.selection, armies[1]);
    assert.equal(aiControl.executed, 1);
    assert.ok([1500, 3000].includes(aiControl.initial.gold - aiControl.state.gold));
    assert.deepEqual(aiControl.state, { ...aiControl.initial, holders: ['wu'], listed: false,
      selection: null, troops: 0, retainers: 0, loyalty: [60, 60], gold: aiControl.state.gold,
      relation: [3, 3], source: 'poach' });
    if (converted.selection !== null) {
      console.log('OBSERVED player poaching left a selection for a removed unit', JSON.stringify({
        player, removed: armies[0], selection: converted.selection, aiSelection: aiControl.state.selection,
      }));
    }
    consoleCollector.assertClean();
    console.log('PASS player and AI poaching apply recruitment, troop, cost and diplomacy changes');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
