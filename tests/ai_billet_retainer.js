'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function runBilletCase(page, mixed) {
  return page.evaluate(mixed => {
    const fid = 'shu';
    const city = G.cities.chengdu;
    const faction = G.factions[fid];
    const records = [
      { name: '赵云', troops: 1000, retainers: 1000, type: 'cavalry' },
    ];
    if (mixed) records.push(
      { name: '关羽', troops: 1300, retainers: 600, type: 'light' },
      { name: '张飞', troops: 800, retainers: 800, type: 'heavy' },
    );
    const create = records => createUnit({
      fac: fid,
      spawnCityId: city.id,
      squads: records.map(({ name, troops, type }) => ({ genName: name, type, troops, maxTroops: troops, morale: 75 })),
    });

    const retirement = [create(records.slice(0, 2))];
    if (mixed) retirement.push(create(records.slice(2)));
    for (const unit of retirement) unit.level = BILLET_LEVEL_THRESHOLD + 1;
    const reserve = create([{ name: '刘备', troops: 5000, type: 'light' }]);
    G.units = [...G.units.filter(unit => unit.fac !== fid), reserve, ...retirement];
    city.billetPool = [];
    for (const { name, retainers, type } of records) setRetainers(name, retainers, type);
    faction.res.gold = 0;
    faction._salaryDebtTurns = 3;

    const snapshot = () => ({
      reserve: G.units.includes(reserve) ? getUnitTroops(reserve) : null,
      generals: records.map(({ name }) => {
        const squads = G.units.filter(unit => unit.fac === fid)
          .flatMap(unit => unit.squads).filter(squad => squad.genName === name);
        return {
          name,
          field: squads.reduce((sum, squad) => sum + squad.troops, 0),
          ledger: getRetainers(name),
          squads: squads.length,
        };
      }),
      billet: city.billetPool.map(({ genName, type, troops, readyTurn }) =>
        ({ name: genName ?? null, type, troops, ready: readyTurn === G.turn })),
    });

    const before = snapshot();
    aiDoDisband(fid);
    const disbanded = snapshot();
    faction.res.gold = 1000;
    faction._aiBudget = { military: 1000 };
    for (const record of records) aiDoRecruit(fid);
    const reassembled = snapshot();
    return { before, disbanded, reassembled };
  }, mixed);
}

async function main() {
  const { browser, page } = await launchGame('ai_billet_retainer');
  try {
    for (const mixed of [false, true]) {
      await page.evaluate(() => {
        document.getElementById('titleScreen')?.remove();
        startAs('wei', '214');
        if (document.getElementById('tutOverlay')) closeTutorial();
      });
      const result = await runBilletCase(page, mixed);
      console.log('#62 214 AI 蜀成都屯田及重编', JSON.stringify({ mixed, ...result }));
      const { before, disbanded, reassembled } = result;

      const expectedGenerals = [
        { name: '赵云', field: 1000, ledger: 1000, squads: 1 },
      ];
      if (mixed) expectedGenerals.push(
        { name: '关羽', field: 1300, ledger: 600, squads: 1 },
        { name: '张飞', field: 800, ledger: 800, squads: 1 },
      );
      assert.deepEqual(before, { reserve: 5000, generals: expectedGenerals, billet: [] });
      assert.equal(disbanded.reserve, 5000);
      assert.deepEqual(disbanded.generals,
        expectedGenerals.map(({ name }) => ({ name, field: 0, ledger: 0, squads: 0 })));

      const zhao = { name: '赵云', type: 'cavalry', troops: 1000, ready: true };
      assert.deepEqual(disbanded.billet, mixed ? [
        { name: '张飞', type: 'heavy', troops: 800, ready: true },
        zhao,
        { name: '关羽', type: 'light', troops: 600, ready: true },
        { name: null, type: 'light', troops: 700, ready: true },
      ] : [zhao]);
      assert.deepEqual(reassembled, before);
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });