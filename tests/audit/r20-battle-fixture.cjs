'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../visual_common');
const { setup } = require('./full/r4-battles.cjs');

function battleCase(name, audit) {
  const run = async (launch = launchGame) => {
    const { browser, page, consoleCollector } = await launch(name);
    try {
      await setup(page, 'field');
      await page.evaluate(() => {
        const at = ({ col, row }) => [col, row];
        const tile = (terrain, predicate = () => true) =>
          Object.keys(HEX_TERRAIN).map(hparse).find(p =>
            !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === terrain && predicate(p));
        const field = tile('plain', ({ col, row }) =>
          hexNeighbors(col, row).every(p => !HEX_CITY[hkey(p.col, p.row)] &&
            getTerrainAt(p.col, p.row) === 'plain'));
        const home = { wei: 'xuchang', shu: 'chengdu', wu: 'jianye', rebel: 'xuchang' };
        const army = (fac, name, count, {
          pos = field, type = 'heavy', morale = 80, status = 'halt', squads, ...state
        } = {}) => Object.assign(createUnit({
          fac, spawnCityId: home[fac],
          squads: squads ?? [{ genName: name, troops: count, maxTroops: count, type, morale }],
        }), { hq: pos.col, hr: pos.row, status, mobilizingTurns: 0, ...state });
        const stage = (...units) => {
          G.units = units;
          G.logs = [];
          G.selUnitId = null;
          _battleReports.length = 0;
          _pendingBattleAnimations.length = 0;
        };
        const roll = (...values) => {
          let n = 0;
          Math.random = () => values[Math.min(n++, values.length - 1)];
        };
        window.battleFixture = { at, tile, field, army, stage, roll };
      });
      await audit(page);
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
      console.log('PASS', name);
    } finally {
      await browser.close();
    }
  };
  return run;
}

module.exports = { battleCase };
