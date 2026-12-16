'use strict';

const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r139-invariants', async page => {
  await page.evaluate(() => {
    const { army, stage } = battleFixture;
    const equal = (actual, expected, label) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw Error(label + ': ' + JSON.stringify(actual) + ' expected ' + JSON.stringify(expected));
      }
    };
    const cities = G.cities;
    const factions = G.factions;
    const officer = G.generals.wei.find(g => g.role !== 'ruler').name;
    const foreignOfficer = G.generals.shu[0].name;
    const unit = army('wei', officer, 1000);
    stage(unit);

    // White-box: corrupt the same runtime fields the integrity audit reads.
    // Capture the audit's two output surfaces and compare each injection to the
    // clean starting ledger. Restore every mutation and recheck the ledger.
    const originalConsoleLog = console.log;
    const originalAlert = window.alert;
    let report;
    let summary;
    console.log = value => { report = value; };
    window.alert = value => { summary = value; };
    try {
      const audit = () => {
        const result = runIntegrityAudit();
        equal(report, result.report, 'console report');
        equal(result.pass, result.errors.length === 0, 'pass flag');
        equal(summary.includes('检查组全部通过'), result.pass, 'dialog status');
        return result.errors.map(({ group, msg }) => [group, msg]);
      };
      const baseline = audit();
      equal(baseline, [], 'clean scenario');
      const changed = (setup, expected) => {
        const restore = setup();
        try {
          const actual = audit().filter(error => !baseline.some(base =>
            base[0] === error[0] && base[1] === error[1]));
          equal(actual.map(([group]) => group).sort(), expected.map(([group]) => group).sort(),
            'diagnostic groups');
          for (const [group, fragment] of expected) {
            equal(actual.some(([name, message]) => name === group && message.includes(fragment)), true,
              group + ' ' + fragment);
          }
        } finally {
          restore();
        }
        equal(audit(), baseline, 'restored audit');
      };
      const replace = (record, key, value) => {
        const existed = Object.hasOwn(record, key);
        const previous = record[key];
        record[key] = value;
        return () => { if (existed) record[key] = previous; else delete record[key]; };
      };
      const field = (record, key, value, ...expected) => changed(
        () => replace(record, key, value), expected
      );

      const city = cities.xuchang;
      field(factions.wei, 'res', null, ['资源', 'G.factions[wei].res']);
      field(factions.wei.res, 'gold', null, ['资源', 'wei.res.gold = undefined/null']);
      field(factions.wei.res, 'wood', NaN, ['资源', 'wei.res.wood = NaN']);
      field(factions.wei.res, 'iron', -1, ['资源', 'wei.res.iron = -1']);
      field(city, 'pop', undefined, ['资源', 'city[xuchang].pop = undefined/null']);
      field(city, 'garrison', NaN, ['资源', 'city[xuchang].garrison = NaN'], ['兵力', 'city[xuchang].garrison = NaN']);
      field(city, 'garrison', -1, ['资源', 'city[xuchang].garrison = -1'], ['兵力', 'city[xuchang].garrison = -1']);
      field(city, 'morale', -1, ['资源', 'city[xuchang].morale = -1']);
      field(city, 'popQuality', NaN, ['资源', 'city[xuchang].popQuality = NaN']);
      field(unit.squads[0], 'troops', NaN,
        ['兵力', 'getUnitTroops=0'], ['兵力', 'troops=NaN']);
      field(unit, 'squads', [{ troops: Infinity }, { troops: -Infinity }],
        ['兵力', 'getUnitTroops=NaN'], ['兵力', 'troops=-Infinity']);
      field(unit.squads[0], 'troops', -3,
        ['兵力', 'getUnitTroops=-3'], ['兵力', 'troops=-3']);
      field(G, 'loyaltyAccum', undefined);
      field(G.genLoyalty, officer, undefined, ['忠诚同步', 'genLoyalty[' + officer + '] = undefined']);
      field(G.loyaltyAccum, officer, undefined, ['忠诚同步', 'loyaltyAccum[' + officer + '] 不存在']);
      field(G.loyaltyAccum, officer, NaN, ['忠诚同步', 'loyaltyAccum[' + officer + '] = NaN']);
      field(G.loyaltyAccum, officer, G.genLoyalty[officer] - 2, ['忠诚同步', officer + ': genLoyalty=']);
      field(city, 'fac', 'r139-invalid', ['城市fac', "fac = 'r139-invalid'"],
        ...(city.prefect ? [['城市fac', '不在 G.generals[r139-invalid] 中'],
          ['结构', '实际属于wei']] : []));
      field(city, 'prefect', 'r139-missing', ['城市fac', "prefect='r139-missing'"],
        ['死将残留', "prefect='r139-missing'"]);
      field(city, 'prefect', foreignOfficer, ['城市fac', '不在 G.generals[wei] 中'], ['结构', '实际属于shu']);
      field(unit.squads[0], 'genName', 'r139-missing', ['死将残留', "genName='r139-missing'"]);
      field(factions.wei, 'strategist', 'r139-missing', ['死将残留', "strategist='r139-missing'"]);
      field(G.genPost, 'r139-missing', 'test', ['死将残留', "genPost['r139-missing']"]);
      field(unit, 'squads', [], ['兵力', 'getUnitTroops=0'], ['部队结构', 'squads为空']);
      field(unit, 'fac', 'r139-invalid', ['部队结构', "fac='r139-invalid'"]);
      field(unit, 'status', 'r139-invalid', ['部队结构', "status='r139-invalid'"]);
      field(unit, 'hq', undefined, ['部队结构', 'hq/hr 未定义']);
      field(unit, 'hr', NaN, ['部队结构', 'hr=NaN']);
      field(city, 'counties', []);
      field(city, 'counties', [{ popShare: 0.5, type: 'clan_base' }],
        ['属县', 'popShare之和=0.5000'], ['属县', '.loyalty=undefined'], ['属县', 'clan_base无clanFamily']);
      field(G, 'units', [unit, { ...unit }], ['结构', '重复 unit.id='], ['结构', '同时出现在']);
      field(G.genLoyalty, 'r139-missing', 70, ['结构', "genLoyalty['r139-missing']"]);
      field(cities, 'r139-extra', { ...city }, ['结构', '城市数=']);
      field(factions.wei, 'ethos', null, ['价值观', 'wei missing ethos object']);
      field(factions.wei.ethos, ETHOS_DIMS[0], 101, ['价值观', 'wei.ethos.' + ETHOS_DIMS[0]]);
    } finally {
      console.log = originalConsoleLog;
      window.alert = originalAlert;
    }
  });
});

module.exports = { run };
