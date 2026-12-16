'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r66-post-quota', launch, () => {
    const { assert, click, init, isolate } = eventAudit;
    init('wu');
    isolate('gentry_pressure');
    const names = ['陆逊', '顾雍', '全琮', '朱桓', '骆统'];
    const roster = G.generals.wu;
    G.generals.wu = roster.filter(g => g.role === 'ruler' || names.includes(g.name));
    G.genPost = {};
    G.units = [];
    for (const city of Object.values(G.cities)) if (city.fac === 'wu') city.prefect = null;
    G.turn = 7;
    rollEventsV2();
    const petition = G._pendingEvent?.ctx.noOfficeGens;
    assert(petition?.length, 3, 'three eligible petitioners roll a real event');
    setFactionIdentity('wu', 'stage', 'warlord');
    for (const city of Object.values(G.cities)) {
      if (city.fac === 'wu' && city.id !== 'jianye') city.fac = 'shu';
    }
    const slots = getPostSlots('wu');
    const fill = roster.filter(g => g.role !== 'ruler' && !names.includes(g.name)).slice(0, slots.mil[0]);
    assert(fill.length, slots.mil[0], 'enough incumbents to fill military offices');
    for (const [index, officer] of fill.entries()) {
      G.generals.wu.push(officer);
      assert(appointGenPost(officer.name, MIL_POSTS.tier3[index].name, 'wu'), true, 'fill a military office');
    }
    assert(countPostsByTier('wu').mil[3], slots.mil[0], 'military track is full at choice time');
    click(1);
    assert([countPostsByTier('wu').mil[3], getGenPostDef(petition[0])?.track, G._eventPromises.length],
      [slots.mil[0], 'civ', 0], 'the only available posts are civil');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
