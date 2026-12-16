'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, near, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const source = g.cities.hanzhong;
    const destination = g.cities.yizhou_n;
    const rivalDestination = g.cities.bazhong;
    const faction = g.factions.shu;
    const map = w.eval('CITY_MAP');
    const hexes = Object.keys(w.eval('HEX_TERRAIN')).map(w.hparse);
    const range = (hex, city) => w.hexDist(hex.col, hex.row, map[city.id].q, map[city.id].r);
    const approach = hexes.find(hex => range(hex, source) >= 3 && range(hex, source) <= 6
      && range(hex, destination) >= 3 && range(hex, rivalDestination) <= 2);
    assert.ok(approach, 'one neighboring receiving city is exposed while another is safe');
    const unit = w.createUnit({ fac: 'wei', spawnCityId: 'changan',
      squads: [{ genName: g.generals.wei[0].name, type: 'infantry', troops: 4000, maxTroops: 4000 }] });
    Object.assign(unit, { hq: approach.col, hr: approach.row });
    g.units = [unit];
    for (const key of ['shu-wei', 'wei-shu']) g.diplo[key].status = 'enemy';
    setTech(w, 'shu', ['civ10']);
    for (const c of Object.values(g.cities).filter(c => c.fac === 'shu')) {
      c.pop = 90000;
      c._migrateCooldown = 0;
      c.base = { ...c.base, food: 0 };
      c.billetPool = [];
      c.storage = 0;
    }
    Object.assign(source, { pop: 120000, garrison: 2400, popQuality: 70, morale: 60, storage: 1000 });
    Object.assign(destination, { pop: 80000, popQuality: 70, morale: 60, storage: 10000 });
    const before = () => [source.pop, destination.pop, rivalDestination.pop, source.storage];
    const original = before();
    Object.assign(faction.ethos, { civil: 0, military: 0 });
    w._aiConsiderMigration('shu');
    assert.deepEqual(before(), original, 'the exact defensive threshold holds the town');
    source.garrison--;
    source._migrateCooldown = g.turn + 1;
    w._aiConsiderMigration('shu');
    assert.deepEqual(before(), original, 'cooldown blocks AI migration too');
    source._migrateCooldown = g.turn;
    g._migratedThisTurn = true;
    w._aiConsiderMigration('shu');
    assert.deepEqual(before(), original);
    g._migratedThisTurn = false;

    // Exercise migration with the missing county records accepted by legacy state.
    source.counties = undefined;
    destination.counties = undefined;
    w._aiConsiderMigration('shu');
    assert.deepEqual(before(), [60000, 122000, 90000, 800]);
    assert.equal(source.morale, 45);
    assert.equal(source.popQuality, 60);
    near(destination.morale, 60 - 8 * (42000 / 80000 / 0.3) * 0.7, 'migration morale');
    near(destination.popQuality, 70 - 5 * (42000 / 80000 / 0.3) * 0.7, 'migration quality');
    assert.equal(source._migrateCooldown, g.turn + 6);
    assert.equal(g._migratedThisTurn, true);
    assert.equal(faction.ethos.civil, 3);
    assert.equal(faction.ethos.military, 1);
    console.log('PASS AI migration checks exact defense, cooldown and target exposure before ledger write');
  }, 'wei');
}

if (require.main === module) main().catch(fail);
