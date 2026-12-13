'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-wangzuo-county');
  try {
    const result = await page.evaluate(async () => {
      const fid = 'caocao';
      const name = '荀彧';
      document.getElementById('titleScreen')?.remove();
      startAs(fid, '190');
      if (document.getElementById('tutOverlay')) closeTutorial();
      const queued = G.genPendingPool.find(g => g.name === name);
      if (!queued) throw new Error('Missing 191 officer arrival');
      G.turn = queued.minTurn - 1;
      G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 50]));
      runAI = async () => {};
      _fastForward = true;
      try { await nextTurn(); } finally { _fastForward = false; }
      const appeared = hasFacGen(fid, name);
      const city = G.cities.chenliu;
      const county = city.counties.find(c => c.type === 'seat');
      const reset = () => {
        city.gentry = 50;
        city.counties.forEach(c => { c.loyalty = 50; });
      };
      reset();
      const previouslyOffice = genHasOffice(name, fid);
      processGentry();
      const unappointed = county.loyalty;
      reset();
      const post = ALL_POSTS.find(p => p.track === 'civ' && p.tier === 3 && getPostSlots(fid).civ[0] > 0);
      if (!post) throw new Error('No appointment in 190');
      G.genMerit[name] = post.merit;
      const appointment = _execOneAction(fid, { type: 'appoint_post', general: name, post: post.name });
      processGentry();
      const appointed = county.loyalty;
      return { appeared, previouslyOffice, appointment, office: genHasOffice(name, fid),
        effect: appointed - unappointed, expected: 0.3 * COUNTY_TYPE_SENS_V170[county.type] };
    });
    assert.deepEqual([result.appeared, result.previouslyOffice, result.appointment, result.office], [true, false, true, true]);
    assert.ok(Math.abs(result.effect - result.expected) < 1e-9, JSON.stringify(result));
    console.log('PASS 190 pending officer enters service and Wangzuo increases county support only after appointment');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });