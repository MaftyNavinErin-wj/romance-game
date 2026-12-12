'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('r8-diplo-ui');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const at = selector => page.locator(selector);
  const tab = name => at(`.tab[onclick="switchTab('${name}')"]`).click();
  const right = at('#rightContent');
  const wei = right.locator('.dip-item').filter({ has: at('[onclick*="showDiploBreakdown(event,\'wei\')"]') });
  const ally = wei.getByRole('button', { name: /^缔盟/ });
  const read = () => page.evaluate(() => ({
    gold: G.factions.shu.res.gold,
    turn: G.turn,
    sides: ['shu-wei', 'wei-shu'].map(key => {
      const { status, rel, _brokenAllyTurn, _actedThisTurn } = G.diplo[key];
      return { status, rel, broken: _brokenAllyTurn ?? null, acted: Boolean(_actedThisTurn) };
    }),
    claim: G.claims['shu-wei'] ?? null,
  }));
  const stageAlliance = async (rel, gold, roll) => {
    await page.evaluate(({ rel, gold, roll }) => {
      for (const key of ['shu-wei', 'wei-shu']) G.diplo[key] = { rel, status: 'neutral' };
      G.factions.shu.res.gold = gold;
      Math.random = () => roll;
    }, { rel, gold, roll });
    await tab('dip');
  };
  const expectPair = (state, status, relation) => assert.deepEqual(
    state.sides.map(({ status, rel }) => [status, rel]), [[status, relation], [status, relation]]);
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    await stageAlliance(74, 500, 0);
    assert.equal(await ally.isDisabled(), true);
    assert.equal(await wei.getByText('交情不够', { exact: true }).count(), 1);
    await stageAlliance(74.999, 500, 0);
    assert.equal(await ally.isDisabled(), true);
    assert.equal(await wei.getByText('交情不够', { exact: true }).count(), 1);
    const relation = wei.locator('[onclick*="showDiploBreakdown("]').first();
    assert.equal(await relation.innerText(), '74.99');
    await relation.click();
    assert.equal(await at('#bdTip .bd-val').first().innerText(), '74.99');
    await page.mouse.click(8, 8);
    await stageAlliance(75, 499, 0);
    assert.equal(await ally.isDisabled(), true);
    assert.equal(await wei.getByText('金币不足', { exact: true }).count(), 1);
    await stageAlliance(75, 500, 0.9999);
    await ally.click();
    const refused = await read();
    expectPair(refused, 'neutral', 77);
    assert.equal(refused.gold, 0);
    assert.equal(refused.sides[0].acted, true);
    assert.match(await wei.innerText(), /本旬已行动/);

    await stageAlliance(75, 500, 0);
    await ally.click();
    const allied = await read();
    expectPair(allied, 'ally', 75);
    assert.equal(allied.gold, 0);
    const breakAlly = wei.getByRole('button', { name: '解盟', exact: true });
    assert.equal(await breakAlly.count(), 0, 'the alliance consumes this turn’s diplomacy action');
    // Clear only the per-turn action flag to isolate the next diplomatic action.
    await page.evaluate(() => { delete G.diplo['shu-wei']._actedThisTurn; });
    await tab('dip');
    await breakAlly.click();
    const broken = await read();
    expectPair(broken, 'neutral', 55);
    assert.deepEqual(broken.sides.map(side => side.broken), [broken.turn, broken.turn]);
    assert.equal(broken.gold, allied.gold);
    assert.equal(broken.sides[0].acted, true);
    assert.match(await wei.innerText(), /本旬已行动/);
    assert.equal(await wei.getByRole('button', { name: /宣战|出兵|缔盟/ }).count(), 0);

    await page.evaluate(() => { delete G.diplo['shu-wei']._actedThisTurn; });
    await tab('dip');
    const prepare = wei.locator('button[onclick^="startClaimPrepUI(\'wei\',"]');
    const claimType = (await prepare.getAttribute('onclick')).match(/,'([^']+)'\)/)[1];
    await prepare.click();
    assert.deepEqual((await read()).claim, { type: claimType, prepTurns: 0, ready: false, readyTurn: null });
    assert.match(await wei.innerText(), /准备中（0\/\d旬）/);
    assert.equal(await prepare.count(), 0);
    assert.equal(await wei.locator('button[onclick^="diploWar(\'wei\',"]').count(), 0);

    const reputationAfter = [];
    for (const elapsed of [6, 7]) {
      await page.evaluate(({ since, elapsed }) => {
        G.turn = since + elapsed;
        G.reputation.shu = 80;
        for (const key of ['shu-wei', 'wei-shu']) {
          G.diplo[key] = { status: 'neutral', rel: 55, _brokenAllyTurn: since };
        }
      }, { since: broken.turn, elapsed });
      await tab('dip');
      await wei.locator('button[onclick="diploWar(\'wei\')"]').click();
      const after = await page.evaluate(() => ({
        reputation: G.reputation.shu,
        sides: ['shu-wei', 'wei-shu'].map(key => [G.diplo[key].status, Boolean(G.diplo[key]._betrayal)]),
      }));
      assert.deepEqual(after.sides, Array(2).fill(['enemy', elapsed === 6]));
      reputationAfter.push(after.reputation);
    }
    assert.equal(reputationAfter[1] - reputationAfter[0], 20,
      'war six turns after breaking the alliance carries the betrayal penalty; seven turns does not');

    const scout = right.getByRole('button', { name: /^细作探报/ });
    const target = at('#scout-city');
    const wolf = right.getByRole('button', { name: /^驱虎吞狼/ });
    const cityFixture = await page.evaluate(() => {
      const cities = Object.values(G.cities);
      const owned = cities.filter(city => city.fac === 'shu');
      return {
        adjacent: cities.filter(city => city.fac !== 'shu' && owned.some(ours =>
          (ROAD_ADJ[ours.id] || []).includes(city.id))).map(city => city.id).sort(),
        distant: cities.find(city => city.fac !== 'shu' && !owned.some(ours =>
          (ROAD_ADJ[ours.id] || []).includes(city.id))).id,
        cost: hasFacGen('shu', '张松') && genHasOffice('张松', 'shu') ? 400 : 800,
      };
    });
    const stageStrategy = async roll => {
      await page.evaluate(roll => {
        G.factions.shu.res.gold = 5000;
        Object.assign(G.strategyCD.shu, { scout: 0, driveWolf: 0 });
        G.scoutReveals = [];
        for (const key of ['wei-wu', 'wu-wei']) G.diplo[key] = { status: 'neutral', rel: 55 };
        Math.random = () => roll;
      }, roll);
      await tab('scheme');
    };
    const strategy = () => page.evaluate(() => ({
      gold: G.factions.shu.res.gold, turn: G.turn, reveals: G.scoutReveals,
      scout: G.strategyCD.shu.scout, wolf: G.strategyCD.shu.driveWolf,
      sides: ['wei-wu', 'wu-wei'].map(key => ({ status: G.diplo[key].status,
        rel: G.diplo[key].rel, declared: G.diplo[key]._warDeclaredTurn ?? null })),
      cds: [G._diploCD_wei_wu ?? null, G._diploCD_wu_wei ?? null],
    }));
    const pickWolf = async (second = 'wu') => {
      await at('#strat-a').selectOption('wei');
      await at('#strat-b').selectOption(second);
      await wolf.click();
    };
    await stageStrategy(0.9999);
    assert.deepEqual(await target.locator('option').evaluateAll(options => options.map(o => o.value).sort()), cityFixture.adjacent);
    assert.equal(await target.locator(`option[value="${cityFixture.distant}"]`).count(), 0);
    await target.selectOption(cityFixture.adjacent[0]);
    await scout.click();
    const scoutFailed = await strategy();
    assert.equal(scoutFailed.gold, 5000 - cityFixture.cost / 2);
    assert.deepEqual(scoutFailed.reveals, []);
    assert.equal(scoutFailed.scout, 6);
    assert.equal(await scout.isDisabled(), true);
    await pickWolf('wei');
    assert.deepEqual(await strategy(), scoutFailed, 'reject selecting the same faction twice before charging');
    await pickWolf();
    const wolfFailed = await strategy();
    assert.deepEqual(wolfFailed, { ...scoutFailed, gold: scoutFailed.gold - 750, wolf: 12 });
    assert.equal(await wolf.isDisabled(), true);

    await stageStrategy(0);
    const cityId = cityFixture.adjacent[0];
    await target.selectOption(cityId);
    await scout.click();
    const scouted = await strategy();
    assert.equal(scouted.gold, 5000 - cityFixture.cost);
    assert.deepEqual(scouted.reveals, [{ fid: 'shu', cityId, expiresAt: scouted.turn + 3 }]);
    assert.equal(scouted.scout, 6);
    assert.equal(await page.evaluate(id => G.fog.shu[hkey(CITY_MAP[id].q, CITY_MAP[id].r)] === FOG_VISIBLE, cityId), true);
    await pickWolf();
    const warring = await strategy();
    assert.equal(warring.gold, scouted.gold - 1500);
    assert.equal(warring.wolf, 12);
    assert.deepEqual(warring.sides, Array(2).fill({ status: 'enemy', rel: 40, declared: warring.turn }));
    assert.deepEqual(warring.cds, [15, 15]);
    assert.deepEqual(errors, []);
    console.log('PASS alliance thresholds and both outcomes, same-turn lock and bilateral breakup, claim preparation, scouting and drive-wolf outcomes');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
