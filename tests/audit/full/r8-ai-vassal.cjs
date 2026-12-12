'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r8-ai-vassal');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei', target = 'shu';
      const keys = [fid + '-' + target, target + '-' + fid];
      const status = kind => keys.forEach(key => Object.assign(G.diplo[key], { status: kind, rel: 60 }));
      const snapshot = () => keys.map(key => ({ ...G.diplo[key] }));
      const run = (type, issuer = fid, receiver = target) => executeClaudeActions(issuer, [{ type, target: receiver }]).executed;
      status('enemy');
      const before = snapshot();
      const invalid = ['diplo_demand_vassal', 'diplo_submit_vassal', 'diplo_release_vassal'].map(type => run(type));
      const after = snapshot();

      Math.random = () => 0;
      status('neutral');
      const demanded = run('diplo_demand_vassal');
      const seigneur = getSuzerain(target);
      const reversed = run('diplo_release_vassal', target, fid);
      const afterReverse = getSuzerain(target);
      const released = run('diplo_release_vassal');
      const afterRelease = snapshot();
      const alreadyActed = run('diplo_submit_vassal');
      delete G['_diploActed_' + fid];
      const submitted = run('diplo_submit_vassal');
      return { invalid, before, after, demanded, seigneur, reversed, afterReverse, released, afterRelease,
        alreadyActed, submitted, submitSuzerain: getSuzerain(fid) };
    });
    assert.deepEqual(result.invalid, [0, 0, 0]);
    assert.deepEqual(result.after, result.before);
    assert.equal(result.demanded, 1);
    assert.equal(result.seigneur, 'wei');
    assert.equal(result.reversed, 0);
    assert.equal(result.afterReverse, 'wei');
    assert.equal(result.released, 1);
    assert.deepEqual(result.afterRelease.map(relation => relation.status), ['neutral', 'neutral']);
    assert.equal(result.alreadyActed, 0);
    assert.equal(result.submitted, 1);
    assert.equal(result.submitSuzerain, 'shu');
    console.log('PASS AI vassal orders count actual attempts and only a suzerain can release its vassal');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
