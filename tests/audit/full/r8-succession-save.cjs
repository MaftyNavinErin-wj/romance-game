'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');

function state(page) {
  return page.evaluate(() => ['wei', 'shu'].map(fid => {
    const ruler = getFactionRuler(fid);
    const roster = G.generals[fid];
    return {
      fid, ruler, roles: roster.filter(g => g.role === 'ruler').map(g => g.name),
      deceased: roster.filter(g => ['曹操', '刘备'].includes(g.name)).map(g => g.name),
      loyalty: G.genLoyalty[ruler], indexed: GEN_MAP[ruler] === roster.find(g => g.name === ruler),
    };
  }));
}

async function advance(page) {
  const turn = await page.evaluate(() => G.turn);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(old => G.turn === old + 1 && !document.getElementById('btnTurn').disabled, turn);
}

async function run() {
  const { browser, page } = await launchGame('r8-succession-save');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    // Older saves lack the death calendar and store identity updates in metadata.
    const restored = await page.evaluate(() => {
      const save = JSON.parse(_serializeG());
      delete save.genNaturalDeathTurn;
      save.__meta.facIdentity = { wei: { stage: 'warlord', anchorState: null } };
      _deserializeG(JSON.stringify(save));
      const dates = G.genNaturalDeathTurn;
      return { stage: getFactionIdentity('wei').stage, future: Object.values(dates).every(t => t > G.turn),
        scheduled: ['曹操', '刘备'].every(name => Number.isInteger(dates[name])) };
    });
    assert.deepEqual(restored, { stage: 'warlord', future: true, scheduled: true });
    await page.evaluate(() => {
      runAI = async () => {};
      G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(e => [e.id, 50]));
      for (const name of Object.keys(G.genNaturalDeathTurn)) G.genNaturalDeathTurn[name] = G.turn + 50;
      G.genNaturalDeathTurn['曹操'] = G.genNaturalDeathTurn['刘备'] = G.turn + 1;
    });
    await advance(page);
    const after = await state(page);
    for (const side of after) {
      assert.deepEqual(side.roles, [side.ruler]);
      assert.deepEqual(side.deceased, []);
      assert.equal(side.loyalty, 100);
      assert.ok(side.indexed);
    }
    assert.notEqual(after[0].ruler, after[1].ruler);
    assert.equal(await page.locator('.fc.wei .fc-r').innerText(), after[0].ruler);
    await saveSlot(page, 1);
    const next = await reopenSlot(page, 1);
    assert.deepEqual(await state(next), after);
    await advance(next);
    assert.deepEqual(await state(next), after);
    console.log('PASS two rulers replaced on the same turn', after.map(s => s.ruler));
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
