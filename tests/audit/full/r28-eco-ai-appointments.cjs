'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = g.cities.xuchang;
    const officers = g.generals.wei.filter(gen => gen.role !== 'ruler');
    const [governor, deployed, reserved] = officers.slice(-3);
    const assigned = officers.slice(0, -3);
    const otherCities = Object.values(g.cities).filter(c => c.fac === 'wei' && c !== city);
    assert.ok(assigned.length >= otherCities.length);
    otherCities.forEach((c, index) => { c.prefect = assigned[index].name; });
    city.prefect = null;
    for (const gen of officers) {
      g.genMerit[gen.name] = 0;
      delete g.genPost[gen.name];
    }
    governor.pol = 39;
    deployed.pol = 99;
    reserved.pol = 100;
    const unit = w.createUnit({ fac: 'wei', spawnCityId: 'changan',
      squads: [{ genName: deployed.name, type: 'infantry', troops: 500, maxTroops: 500 }] });
    g.units = [unit];
    assert.equal(w.reserveDutyChange('wei', reserved.name), true);
    for (const gen of assigned.slice(otherCities.length)) w.reserveDutyChange('wei', gen.name);
    const oldSalary = w.calcPostSalary('wei');
    w.aiDoAppointments('wei');
    assert.equal(city.prefect, null);
    assert.equal(w.calcPostSalary('wei'), oldSalary);

    governor.pol = 80;
    g.genMerit[governor.name] = 1000;
    g.genLoyalty[governor.name] = 75;
    g.loyaltyAccum[governor.name] = 75;
    w.aiDoAppointments('wei');
    assert.equal(city.prefect, governor.name);
    assert.equal(g.genPost[governor.name], undefined, 'appointment consumes this turn’s duty change');
    assert.equal(w.calcPostSalary('wei'), oldSalary);

    g.turn++;
    w.aiDoAppointments('wei');
    const post = w.getGenPostDef(governor.name);
    assert.ok(post?.salary > 0);
    assert.equal(city.prefect, governor.name);
    assert.equal(w.isPrefectDutyReduced(city), true);
    assert.equal(w.calcPostSalary('wei'), oldSalary + post.salary);
    assert.equal(g.genLoyalty[governor.name], 83);
    assert.equal(g.loyaltyAccum[governor.name], 83);
    assert.equal(g.genPost[deployed.name], undefined);
    assert.equal(g.genPost[reserved.name], undefined);
    console.log('PASS AI prefect selection and next-turn dual duty alter salary and loyalty exactly once');
  });
}

if (require.main === module) main().catch(fail);
