'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');

async function checkResearch(scenario, faction, techId) {
  const { browser, page: first } = await launchGame('research-charm-exp');
  let page = first;
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
    await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    await page.locator(".tab[onclick*='tech']").click();
    await page.locator(`[onclick="openTechResearchPicker('${techId}')"]`).click();
    assert.match(await page.locator('#genericModal').innerText(), /完成后魅力\+5经验/);

    const choice = page.locator(`#genericModal [onclick^="confirmTechResearch('${techId}',"]`).first();
    const name = (await choice.getAttribute('onclick')).match(/,'([^']+)'\)$/)[1];
    const inspect = () => page.evaluate(({ name, faction, techId }) => ({
      charm: GEN_MAP[name].cha,
      experience: G.genStatExp[name],
      base: G.genStatBase[name],
      researched: G.factions[faction]._tech.researched.has(techId),
    }), { name, faction, techId });
    // A preexisting growth record lacks charm experience and a charm baseline.
    await page.evaluate(name => {
      G.genStatExp[name] = { com: 3, war: 7, int: 12, pol: 1 };
      G.genStatBase[name] = { int: GEN_MAP[name].int };
    }, name);
    await choice.click();
    const turns = await page.evaluate(faction => G.factions[faction]._tech.current.turnsLeft, faction);
    await page.evaluate(turns => fastForwardTurns(turns - 1), turns);
    const before = await inspect();
    assert.equal(before.researched, false);
    assert.equal(before.experience.cha, undefined);
    assert.equal(before.base.cha, undefined);
    await page.evaluate(() => processTechResearch());
    const awarded = {
      ...before,
      experience: { ...before.experience, cha: 5 },
      base: { ...before.base, cha: before.charm },
      researched: true,
    };
    assert.deepEqual(await inspect(), awarded);
    await saveSlot(page, 1);
    page = await reopenSlot(page, 1);
    assert.deepEqual(await inspect(), awarded);

    const growth = await page.evaluate(name => {
      const increments = [44, 1, 200, 50].map(amount => {
        addStatExp(name, 'cha', amount);
        return { charm: GEN_MAP[name].cha, exp: G.genStatExp[name].cha };
      });
      return { increments, experience: G.genStatExp[name] };
    }, name);
    assert.deepEqual(growth, {
      increments: [
        { charm: before.charm, exp: 49 },
        { charm: before.charm + 1, exp: 0 },
        { charm: before.charm + 5, exp: 0 },
        { charm: before.charm + 5, exp: 0 },
      ],
      experience: { ...before.experience, cha: 0 },
    });
    console.log(JSON.stringify({ scenario, faction, techId, name, turns, awarded, growth }));
  } finally {
    await browser.close();
  }
}

(async () => {
  await checkResearch('190', 'caocao', 'pol1');
  await checkResearch('214', 'wei', 'pol3');
})().catch(error => { console.error(error); process.exitCode = 1; });
