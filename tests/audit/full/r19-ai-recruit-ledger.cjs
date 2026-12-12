'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r19-ai-recruit-ledger');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const faction = G.factions[fid];
      const city = G.cities.xuchang;
      const [deployed, prefect, strategist, researcher, best, second] = G.generals[fid]
        .filter(g => g.role !== 'ruler').sort((a, b) => b.com - a.com).slice(0, 6).map(g => g.name);
      city.prefect = prefect;
      faction.strategist = strategist;
      faction._tech.current = { techId: 'mil13', genName: researcher, turnsLeft: 3 };
      const army = createUnit({ fac: fid, spawnCityId: city.id,
        squads: [{ genName: deployed, type: 'heavy', troops: 500, maxTroops: 500, morale: 70 }],
      });
      G.units = [army];
      city.recruitedThisTurn = false;
      city.pop = 10005;
      const troops = Math.floor(city.pop * 0.1);
      const type = 'cavalry';
      const gold = calcRecruitCost(fid, city.id, troops, 1);
      const materials = calcSlotMatCost(type, troops);
      const full = { gold, wood: 74, iron: materials.iron, horses: materials.horses };
      Object.assign(faction.res, full);
      const balance = () => Object.fromEntries(Object.keys(full).map(key => [key, faction.res[key]]));
      function snapshot() {
        return { resources: balance(), pop: city.pop, recruited: city.recruitedThisTurn,
          units: G.units.map(u => ({ id: u.id, state: u.status, leader: u.squads[0].genName,
            holds: getUnitTroops(u), path: [...u.hexPath] })) };
      }
      const recruit = { type: 'recruit', city: city.id, troop_type: type, troops: 5001 };
      const open = action => executeClaudeActions(fid, [action]).executed;
      function attempt(action) {
        const before = snapshot();
        return { before, count: open(action), after: snapshot() };
      }
      const invalidMove = attempt({ type: 'move', army_leader: '不存在的将', target_city: 'luoyang' });
      const invalid = [attempt({ ...recruit, general: '不存在的将' }),
        attempt({ ...recruit, general: G.generals.shu[0].name }),
        attempt({ ...recruit, general: deployed }), attempt({ ...recruit, general: prefect }),
        attempt({ ...recruit, general: researcher })];
      faction.res.gold--;
      const noGold = attempt({ ...recruit });
      faction.res.gold++;
      faction.res.horses--;
      const noHorses = attempt({ ...recruit });
      faction.res.horses++;
      const accepted = attempt({ ...recruit });
      const recruited = G.units.at(-1);
      const actual = { leader: recruited.squads[0].genName, troops: getUnitTroops(recruited),
        morale: recruited.squads[0].morale, max: recruited.squads[0].maxTroops, type: recruited.squads[0].type,
        turn: recruited.mobilizingTurns, ap: recruited._apRemaining, node: getUnitNodeId(recruited) };
      const duplicate = attempt({ ...recruit, general: second });
      return { invalid, invalidMove, noGold, noHorses, accepted, actual, duplicate,
        full, best, troops, cityId: city.id };
    });
    for (const denial of [result.invalidMove, ...result.invalid, result.noGold, result.noHorses, result.duplicate]) {
      assert.equal(denial.count, 0);
      assert.deepEqual(denial.after, denial.before);
    }
    assert.equal(result.accepted.count, 1);
    assert.equal(result.troops, 1000);
    assert.deepEqual(result.accepted.before.resources, result.full);
    assert.deepEqual(result.accepted.after.resources, { gold: 0, wood: 74, iron: 0, horses: 0 });
    assert.equal(result.accepted.after.pop, 9005);
    assert.equal(result.accepted.after.recruited, true);
    assert.equal(result.accepted.after.units.length, 2);
    assert.deepEqual(result.accepted.after.units[0], result.accepted.before.units[0]);
    assert.deepEqual(result.actual, { leader: result.best, troops: 1000, morale: 70, max: 1000,
      type: 'cavalry', turn: 3, ap: 0, node: result.cityId });
    console.log('PASS AI omitted leader selects eligible command, rejected orders preserve the ledger');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

