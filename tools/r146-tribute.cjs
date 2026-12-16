'use strict';

const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

async function run(launch) {
  for (const recaptureBeforeSettlement of [false, true]) {
    const name = recaptureBeforeSettlement ? 'recapture-before-settlement' : 'release-then-recapture';
    await battleCase('r146-tribute-' + name, async page => {
      await page.evaluate(async recaptureBeforeSettlement => {
        const check = (ok, message) => { if (!ok) throw Error(message); };
        const { army, at, stage } = battleFixture;
        const vassals = ['shu', 'nanman'];
        const owned = fid => Object.values(G.cities).filter(city => city.fac === fid);
        const food = fid => owned(fid).reduce((total, city) => total + (city.storage || 0), 0);
        const city = G.cities.jianye;
        const { q, r } = CITY_MAP[city.id];
        const gate = hexNeighbors(q, r).find(p => !HEX_CITY[hkey(...at(p))] &&
          !isWaterHex(...at(p)) && getHexMoveCost(...at(p), 'heavy') < 999);
        G.playerFac = G.selFac = 'shu';
        check(city.fac === 'wu' && owned('wu').length > 1, 'expected Wu to own Jianye and other cities');
        for (const other of owned('wu').filter(other => other !== city)) {
          other.fac = 'wei';
          other.prefect = null;
        }
        setFactionIdentity('wu', 'stage', 'regional');
        for (const fid of [...vassals, 'wu']) {
          G.diplo[fid + '-wei'].status = G.diplo['wei-' + fid].status = 'enemy';
        }
        for (const fid of vassals) _setVassalStatus(fid, 'wu');

        const attacker = army('wei', '\u66F9\u64CD', 9000);
        const survivor = army('wu', '\u9646\u900A', 9000);
        function takeJianye(unit, other) {
          city.garrison = 50;
          Object.assign(unit, { hq: gate.col, hr: gate.row, status: 'siege', siegeTarget: city.id });
          stage(unit, other);
          const random = Math.random;
          try {
            Math.random = () => 0.47;
            const report = resolveSiegeBattle([unit], [], city, city.name);
            check(report?.atkWins && city.fac === unit.fac, unit.fac + ' failed to take Jianye');
          } finally {
            Math.random = random;
          }
        }

        takeJianye(attacker, survivor);
        check(owned('wu').length === 0, 'Wu still owns a city after the siege');
        checkElimination('wu');
        check(!G.factions.wu._eliminated, 'Wu must survive the loss of Jianye');
        for (const fid of vassals) check(getSuzerain(fid) === 'wu', fid + ' lost its treaty before settlement');

        async function advance({ keepsTreaties, hasCity, hadTreaties }) {
          const settle = processFacEconomy;
          const turn = G.turn;
          let calls = 0;
          processFacEconomy = function () {
            calls++;
            const rates = getTributeRates('wu');
            const before = vassals.map(fid => ({
              fid, food: food(fid),
              relations: [G.diplo[fid + '-wu'].rel, G.diplo['wu-' + fid].rel],
            }));
            const wuFood = food('wu');
            const warKeys = [...vassals, 'wu'].flatMap(fid => [fid + '-wei', 'wei-' + fid]);
            check(Boolean(owned('wu').length) === hasCity, 'unexpected Wu ownership entering settlement');
            for (const { fid } of before) {
              check((getSuzerain(fid) === 'wu') === hadTreaties, fid + ' treaty entering settlement');
            }
            for (const key of warKeys) check(G.diplo[key].status === 'enemy', key + ' war before settlement');

            const result = settle();
            let totalFoodDue = 0;
            for (const { fid, food: oldFood, relations } of before) {
              const due = keepsTreaties ? Math.floor(oldFood * rates.food) : 0;
              totalFoodDue += due;
              check(!keepsTreaties || due > 0, fid + ' must have tribute food to pay');
              check(Math.abs(oldFood - food(fid) - due) < 1e-7, fid + ' incorrect food payment');
              check(keepsTreaties && fid === 'shu' ? G.factions[fid]._tributePaid > 0 : G.factions[fid]._tributePaid === 0,
                fid + ' incorrect gold tribute');
              const keys = [fid + '-wu', 'wu-' + fid];
              check(getSuzerain(fid) === (keepsTreaties ? 'wu' : null), fid + ' treaty after settlement');
              keys.forEach((key, index) => {
                const relation = G.diplo[key];
                check(relation.status === (keepsTreaties ? 'vassal' : 'neutral'), key + ' status');
                const expected = relations[index] + (keepsTreaties ? 0.2 : 0);
                check(Math.abs(relation.rel - expected) < 1e-7, key + ' diplomacy score');
              });
            }
            check(Math.abs(food('wu') - wuFood - totalFoodDue) < 1e-7, 'Wu received incorrect food tribute');
            for (const key of warKeys) check(G.diplo[key].status === 'enemy', key + ' war after settlement');
            return result;
          };
          try {
            await fastForwardTurns(1);
          } finally {
            processFacEconomy = settle;
          }
          check(G.turn === turn + 1 && calls === 1, 'expected one turn and one economy settlement');
        }

        if (recaptureBeforeSettlement) {
          takeJianye(survivor, attacker);
          await advance({ keepsTreaties: true, hasCity: true, hadTreaties: true });
        } else {
          await advance({ keepsTreaties: false, hasCity: false, hadTreaties: true });
          takeJianye(survivor, attacker);
          await advance({ keepsTreaties: false, hasCity: true, hadTreaties: false });
        }
      }, recaptureBeforeSettlement);
    })(launch);
  }
}

module.exports = { run };
