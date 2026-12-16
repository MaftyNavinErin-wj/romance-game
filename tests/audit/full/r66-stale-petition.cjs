'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r66-stale-petition', launch, () => {
    const { assert, click, init, isolate } = eventAudit;
    init('wu');
    isolate('gentry_pressure');
    const names = ['陆逊', '顾雍', '全琮', '朱桓', '骆统'];
    const roster = G.generals.wu;
    G.generals.wu = roster.filter(g => g.role === 'ruler' || names.includes(g.name));
    G.genPost = {};
    G.units = [];
    for (const city of Object.values(G.cities)) if (city.fac === 'wu') city.prefect = null;
    G.turn = 20;
    rollEventsV2();
    const petition = G._pendingEvent?.ctx.noOfficeGens;
    assert(petition?.length, 3, 'three eligible petitioners roll a real event');
    const departed = petition[0];
    const before = 24;
    G.genJoinTurn[departed] = 1;
    G.genLoyalty[departed] = G.loyaltyAccum[departed] = before;
    checkLoyaltyThresholds();
    assert(G.generals.wu.some(g => g.name === departed), false, 'the same-turn loyalty check makes the petitioner leave');
    const save = _serializeG();
    click(0);
    assert([G._pendingEvent, G._eventPromises.length, G.genLoyalty[departed], G._eventCooldown.gentry_pressure],
      [null, 0, before, undefined], 'a departed petitioner invalidates the choice before settlement');
    _deserializeG(save);
    assert([G._pendingEvent, G._eventPromises.length], [null, 0], 'load drops the invalid petition');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
