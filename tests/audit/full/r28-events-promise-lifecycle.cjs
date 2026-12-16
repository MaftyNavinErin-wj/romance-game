'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r28-events-promise-lifecycle', launch, async () => {
    const { assert, click, init, show } = eventAudit;
    init();
    delete G._eventPromises;
    checkEventPromises();
    assert(G._eventPromises, [], 'legacy save without promises initializes queue');
    const fid = 'wei', city = G.cities.ye;
    const officers = G.generals[fid].filter(g => g.role !== 'ruler').slice(0, 3);
    const [deploy, office, departed] = officers.map(g => g.name);
    const active = G.units.find(u => u.fac === fid && u.squads.length);
    G.genPost = {};
    for (const c of Object.values(G.cities)) if (c.fac === fid) c.prefect = null;
    for (const name of [deploy, office, departed]) G.genLoyalty[name] = 60;
    G.turn = 20;
    show('gen_restless', { genName: deploy });
    click(0);
    show('defector_test', { genName: office, war: 30, city });
    click(1);
    show('gen_restless', { genName: departed });
    click(1);
    assert(G._eventPromises.map(p => [p.type, p.deadline]), [['B1_deploy', 23], ['G7_office', 23], ['B1_office', 23]], 'ledger from actual event choices');
    G.generals[fid] = G.generals[fid].filter(g => g.name !== departed);
    active.squads[0].genName = deploy;
    const ai = G.generals.wu.find(g => g.role !== 'ruler');
    const rivalPromise = { fid: 'wu', genName: ai.name, type: 'B3_office', deadline: 23, penalty: 0 };
    G._eventPromises.push(rivalPromise);
    G.turn = 22;
    checkEventPromises();
    assert(G._eventPromises.map(p => p.genName), [office, ai.name], 'deployment fulfills and departed officer drops');
    assert([G._pendingEvent?.def.id, G._pendingEvent?.ctx.genName, rivalPromise._remindNeeded], ['_promise_reminder', office, undefined], 'one-turn reminder only for player');
    click(0);
    G.turn = 23;
    checkEventPromises();
    assert(G._eventPromises.length, 2, 'deadline turn is still eligible');
    G.turn = 24;
    delete G.loyaltyAccum;
    checkEventPromises();
    assert([G._eventPromises.length, G.genLoyalty[office], G.genLoyalty[deploy], G.genLoyalty[departed], G.loyaltyAccum],
      [0, 55, 68, 65, undefined], 'late promise charges the exact loyalty once');
    checkEventPromises();
    assert(G.genLoyalty[office], 55, 'duplicate evaluation cannot charge again');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
