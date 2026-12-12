'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r18-formation-and-profile');
  const action = handler => page.locator(`[onclick="${handler}"]:visible`).first();
  const click = handler => action(handler).click();
  const recruit = page.locator('#recruitModal');
  const expand = page.locator('#expandModal');
  const profile = page.locator('#genProfileModal');
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    const fixture = await page.evaluate(() => {
      const busy = getDeployedGens('shu');
      const names = G.generals.shu.filter(g => g.role !== 'ruler' && !busy.has(g.name) &&
        !getRetainers(g.name) && !_getBilletRetainerType(g.name)).slice(0, 3).map(g => g.name);
      GEN_CLASS[names[0]] = ['warrior', 'commander'];
      GEN_CLASS[names[1]] = ['warrior', 'commander'];
      GEN_CLASS[names[2]] = ['strategist', 'minister'];
      Object.assign(G.factions.shu.res, { gold: 20000, iron: 20000, wood: 20000 });
      selCity('chengdu');
      return names;
    });
    const [main, first, second] = fixture;
    await click("openRecruitModal('chengdu')");
    await click(`rmPickGen('main','${main}')`);
    await click("rmPickType('main','heavy')");
    await click("_rmSetClass('main','commander')");
    const enable = slot => recruit.locator(`[onclick="rmEditSlot('${slot}')"] input[type=checkbox]`).click();
    await enable('sub1');
    const duplicate = recruit.locator('.rm-gen-card.disabled').filter({
      has: page.locator('.rm-gen-name').getByText(main, { exact: false }),
    });
    assert.equal(await duplicate.count(), 1);
    assert.equal(await duplicate.getAttribute('onclick'), '');
    await duplicate.click({ force: true });
    assert.equal(await recruit.locator("[onclick=\"rmEditSlot('sub1')\"] .rm-gen-badge").count(), 0);
    await click(`rmPickGen('sub1','${first}')`);
    await click("rmPickType('sub1','light')");
    await click("_rmSetClass('sub1','commander')");
    assert.match(await recruit.locator('.rm-buffs').innerText(), /双统帅冲突/);
    assert.doesNotMatch(await recruit.locator('.rm-buffs').innerText(), /战斗士气\+5/);
    await enable('sub2');
    await click(`rmPickGen('sub2','${second}')`);
    await click("rmPickType('sub2','archer')");
    await click("_rmSetClass('sub2','minister')");
    assert.match(await recruit.locator('.rm-buffs').innerText(), /补给\+1格/);
    await click("_rmSetClass('sub1','warrior')");
    assert.match(await recruit.locator('.rm-buffs').innerText(), /战斗士气\+5/);
    assert.match(await recruit.locator('.rm-buffs').innerText(), /补给\+2格/);
    assert.doesNotMatch(await recruit.locator('.rm-buffs').innerText(), /双统帅冲突/);
    await click('confirmRecruit()');
    await recruit.waitFor({ state: 'hidden' });
    const unit = await page.evaluate(() => {
      const army = G.units.at(-1);
      const buffs = getUnitClassBuffs(army);
      return { id: army.id, choices: army.squads.map(squad => squad._classChoice),
        morale: buffs.morale, range: buffs.supplyRange, duel: buffs.duelPct };
    });
    assert.deepEqual(unit.choices, ['commander', 'warrior', 'minister']);
    assert.deepEqual([unit.morale, unit.range, unit.duel], [5, 2, 0.05]);
    console.log('PASS duplicate officer prevention and independent class changes settle in all three slots');

    const start = await page.evaluate(id => {
      const army = G.units.find(unit => unit.id === id);
      const { q, r } = CITY_MAP.chengdu;
      Object.assign(army, { hq: q, hr: r, status: 'garrison', mobilizingTurns: 0, level: 12 });
      const troops = getSquadMax('shu') - 750;
      army.squads.forEach((squad, index) => {
        if (index === 0) squad.maxTroops = troops;
        squad.troops = squad.maxTroops;
        squad._musterTarget = squad._mustered = null;
      });
      G.selUnitId = id;
      renderAll();
      return troops;
    }, unit.id);
    const resources = () => page.evaluate(() => ({ ...G.factions.shu.res }));
    const opening = await resources();
    await click(`openExpandModal('${unit.id}',0)`);
    const field = expand.locator('input.rm-num-input');
    assert.equal(await field.inputValue(), '750');
    await click('exAdj(-500)');
    assert.equal(await field.inputValue(), '500');
    await click('exAdj(-500)');
    assert.equal(await field.inputValue(), '500');
    await click('exAdj(500)');
    assert.equal(await field.inputValue(), '750');
    await field.fill('99999');
    await field.press('Tab');
    assert.equal(await field.inputValue(), '750');
    await click('closeExpandModal()');
    assert.deepEqual(await resources(), opening);
    await click(`openExpandModal('${unit.id}',0)`);
    const shown = (await expand.innerText()).match(/Lv12→Lv(\d+)/);
    assert.ok(shown);
    const gold = Number((await expand.locator('.rm-cost-ok').first().innerText()).replaceAll(',', ''));
    await click('confirmExpand()');
    await expand.waitFor({ state: 'hidden' });
    assert.equal(opening.gold - (await resources()).gold, gold);
    const raised = await page.evaluate(id => {
      const army = G.units.find(unit => unit.id === id);
      return [army.squads[0].maxTroops, army.level, army.mobilizingTurns, army._apRemaining];
    }, unit.id);
    assert.deepEqual(raised, [start + 750, Number(shown[1]), 1, 0]);
    console.log('PASS expansion step clamp, over-cap input, cancellation, preview and resulting level');

    const olderGeneral = await page.evaluate(({ main, first, second }) => {
      const gen = G.generals.shu.find(g => g.name === main);
      for (const key of Object.keys(G.intimacy)) {
        if (key.split('|').includes(main)) delete G.intimacy[key];
      }
      setIntimacy(main, first, 20);
      setIntimacy(main, second, -20);
      addGenChronicle(main, '此役后仍驻成都。');
      return ['com', 'war', 'int', 'pol', 'cha'].map(field => String(gen[field]));
    }, { main, first, second });
    await page.locator(".tab[onclick=\"switchTab('gen')\"]").click();
    // Reuse the roster as the authoritative fallback while the secondary index is absent.
    await page.evaluate(name => { delete GEN_MAP[name]; }, main);
    await click(`openGenProfile('${main}','shu')`);
    assert.equal(await profile.locator('#gpmName').innerText(), main);
    assert.deepEqual(await profile.locator('.gpm-stat-val').allTextContents(), olderGeneral);
    assert.match(await profile.locator('.gpm-bio').innerText(), /此役后仍驻成都/);
    const relations = profile.locator('.gpm-sec').filter({ hasText: '亲密度' }).locator('xpath=following-sibling::div[1]');
    assert.equal(await relations.getByText(first, { exact: true }).count(), 1);
    assert.equal(await relations.getByText(second, { exact: true }).count(), 1);
    assert.deepEqual(await relations.getByText(/^[+-]20$/, { exact: true }).allTextContents(), ['+20', '-20']);
    await click('closeGenProfile()');
    await profile.waitFor({ state: 'hidden' });
    console.log('PASS profile roster fallback, chronicle and exact relationship thresholds');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
