'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r19-player-sortie');
  try {
    await setup(page, 'field');
    const control = await page.evaluate(() => {
      const city = G.cities.xuchang;
      const { q, r } = CITY_MAP[city.id];
      const positions = hexNeighbors(q, r).filter(p =>
        !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)]);
      const army = (fac, genName, troops, p, status, type = 'heavy') => Object.assign(createUnit({
        fac, spawnCityId: city.id,
        squads: [{ genName, troops, maxTroops: troops, morale: 75, type }],
      }), { hq: p.col, hr: p.row, status, _retreatedThisTurn: true });
      const atCity = { col: q, row: r };
      const state = { observations: [] };
      const resolveReal = resolveBattle;
      resolveBattle = (attackers, defenders, terrain, ...options) => {
        function penalty(unit) {
          const baseline = { ...unit, squads: unit.squads.map(sq => {
            const { _siegeDebuff, ...rest } = sq;
            return rest;
          }) };
          return calcUnitDEF(unit, terrain) / calcUnitDEF(baseline, terrain);
        }
        state.observations.push({
          ratios: [...attackers, ...defenders].map(penalty),
          armies: [attackers.map(u => u.id), defenders.map(u => u.id)],
        });
        return resolveReal(attackers, defenders, terrain, ...options);
      };
      state.stage = kind => {
        const [guardCount, besiegerCount] = kind === 'win' ? [4400, 2500] :
          kind === 'loss' ? [2300, 5100] : [5500, 500];
        const p1 = army('wei', '曹仁', guardCount, atCity, 'garrison');
        const p2 = army('wei', '满宠', guardCount, atCity, 'garrison');
        const e1 = army('shu', '王平', besiegerCount, positions[0], 'siege', kind === 'evade' ? 'cavalry' : 'heavy');
        const e2 = army('shu', '伊籍', besiegerCount, positions[1], 'siege', kind === 'evade' ? 'cavalry' : 'heavy');
        const outsider = army('shu', '马谡', 1200, positions[2], 'halt');
        [e1, e2].forEach(unit => Object.assign(unit, { siegeTarget: city.id, _siegeTurnCount: 3,
          _retreatedThisTurn: kind !== 'evade' }));
        state.units = [p1, p2, e1, e2, outsider];
        G.units = [...state.units];
        Math.random = () => kind === 'evade' ? 0.01 : 0.5;
        G.logs = [];
        selCity(city.id);
      };
      state.read = () => ({ owner: city.fac,
        troops: state.units.map(getUnitTroops), statuses: state.units.map(u => u.status),
        positions: state.units.map(u => [u.hq, u.hr]),
        fields: state.units.slice(2, 4).map(u => [u.siegeTarget, u._siegeTurnCount]),
        temporary: state.units.some(u => u.squads.some(sq => Object.hasOwn(sq, '_siegeDebuff'))),
        report: _currentBattleReport,
        log: G.logs.map(l => l.msg),
        count: state.observations.length,
        observation: state.observations.at(-1),
      });
      window.sortieAudit = state;
      state.stage('win');
      G.units = G.units.slice(2);
      selCity(city.id);
      const noArmy = !document.querySelector('button[onclick^="sortieFromCity"]');
      state.stage('win');
      G.units = G.units.filter(u => u.status !== 'siege');
      selCity(city.id);
      const noSiege = !document.querySelector('button[onclick^="sortieFromCity"]');
      return { noArmy, noSiege };
    });
    assert.deepEqual(control, { noArmy: true, noSiege: true });

    const button = page.locator('button[onclick="sortieFromCity(\'xuchang\')"]');
    const fight = page.locator('#bcBtnFight');
    const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
    for (const [index, kind] of ['win', 'loss', 'evade'].entries()) {
      const starting = await page.evaluate(kind => {
        window.sortieAudit.stage(kind);
        return {
          units: window.sortieAudit.units.map(u => u.id),
          troops: window.sortieAudit.units.map(getUnitTroops),
          positions: window.sortieAudit.units.map(u => [u.hq, u.hr]),
        };
      }, kind);
      await button.click();
      assert.match(await page.locator('#bcLocation').innerText(), /出城迎击/);
      assert.equal(await page.evaluate(() => window.sortieAudit.read().temporary), false);
      await fight.click();
      if (kind === 'evade') {
        await page.waitForFunction(() => window.sortieAudit.read().log.some(msg => msg.includes('成功撤退')));
      } else {
        await close.waitFor();
      }
      const after = await page.evaluate(() => window.sortieAudit.read());
      assert.equal(after.owner, 'wei');
      assert.equal(after.troops.at(-1), starting.troops.at(-1));
      assert.equal(after.temporary, false);
      if (kind === 'evade') {
        assert.equal(after.count, 2);
        assert.equal(after.report, null);
        assert.ok(after.log.some(msg => msg.includes('避开曹仁部、满宠部')));
        assert.deepEqual(after.troops, starting.troops);
        assert.deepEqual(after.statuses.slice(2, 4), ['halt', 'halt']);
        assert.notDeepEqual(after.positions[2], starting.positions[2]);
        assert.notDeepEqual(after.positions[3], starting.positions[3]);
        assert.deepEqual(after.fields, [[null, 0], [null, 0]]);
        continue;
      }
      assert.equal(after.count, index + 1);
      assert.equal(after.report.atkWins, kind === 'win');
      assert.deepEqual(after.observation.armies, [starting.units.slice(0, 2), starting.units.slice(2, 4)]);
      after.observation.ratios.forEach((value, squad) =>
        assert.ok(Math.abs(value - (squad < 2 ? 1 : 0.95)) < 1e-10));
      assert.equal(after.report.atkTroops, starting.troops[0] + starting.troops[1]);
      assert.equal(after.report.defTroops, starting.troops[2] + starting.troops[3]);
      assert.ok(after.report.atkLost > 0 && after.report.defLost > 0);
      if (kind === 'win') {
        assert.deepEqual(after.fields, [[null, 0], [null, 0]]);
        assert.deepEqual(after.statuses.slice(2, 4), ['halt', 'halt']);
      } else {
        assert.deepEqual(after.fields, [['xuchang', 3], ['xuchang', 3]]);
        assert.deepEqual(after.statuses.slice(2, 4), ['siege', 'siege']);
      }
      await close.click();
    }
    console.log('PASS city-panel sortie, fighting and evasion, and scoped siege defense penalty');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

