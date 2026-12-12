'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('r9-dip-boundaries');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const at = selector => page.locator(selector);
  const tab = name => at(`.tab[onclick="switchTab('${name}')"]`).click();
  const pair = ['wei-shu', 'shu-wei'];
  const readDiplomacy = () => page.evaluate(keys => ({
    gold: G.factions.wei.res.gold,
    turn: G.turn,
    sides: keys.map(key => {
      const d = G.diplo[key];
      return [d.status, d.rel, d._peaceTurn ?? null, Boolean(d._actedThisTurn)];
    }),
    cooldowns: keys.map(key => G[`_diploCD_${key.replace('-', '_')}`] ?? null),
    claims: keys.map(key => G._warClaimStrength[key] ?? null),
  }), pair);
  const stageDiplomacy = async (status, gold, roll, reputation = 30) => {
    await page.evaluate(({ keys, status, gold, roll, reputation }) => {
      G.factions.wei.res.gold = gold;
      G.factions.wei._postBuffs = {};
      G.reputation.wei = reputation;
      G._warClaimStrength = {};
      for (const key of keys) {
        G.diplo[key] = { status, rel: 10 };
        G._warClaimStrength[key] = 2;
      }
      Math.random = () => roll;
    }, { keys: pair, status, gold, roll, reputation });
    await tab('dip');
  };
  try {
    page.setDefaultTimeout(5000);
    await at('#titleScreen .primary').click();
    await at('[onclick="onScenarioSelect(\'214\')"]').click();
    await at('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await at('.tut-skip').isVisible()) await at('.tut-skip').click();

    const shu = at('#rightContent .dip-item').filter({ has: at('[onclick*="showDiploBreakdown(event,\'shu\')"]') });
    const gift = shu.getByRole('button', { name: '遣使·重礼', exact: true });
    const armistice = shu.getByRole('button', { name: /^求和·/ });

    await stageDiplomacy('neutral', 1999, 0);
    assert.equal(await gift.isDisabled(), true);
    const beforeGift = await readDiplomacy();
    await page.evaluate(() => diploGift('shu', 3));
    assert.deepEqual(await readDiplomacy(), beforeGift);

    await stageDiplomacy('neutral', 2000, 0);
    await gift.click();
    const gifted = await readDiplomacy();
    assert.equal(gifted.gold, 0);
    assert.deepEqual(gifted.sides, [['neutral', 25, null, true], ['neutral', 25, null, false]]);
    assert.match(await shu.innerText(), /本旬已行动/);
    await page.evaluate(() => diploGift('shu', 3));
    assert.deepEqual(await readDiplomacy(), gifted);

    await stageDiplomacy('neutral', 1000, 0);
    const neutral = await readDiplomacy();
    assert.equal(await armistice.count(), 0);
    await page.evaluate(() => diploArmistice('shu'));
    assert.deepEqual(await readDiplomacy(), neutral);

    await stageDiplomacy('enemy', 999, 0);
    assert.equal(await armistice.isDisabled(), true);
    const short = await readDiplomacy();
    await page.evaluate(() => diploArmistice('shu'));
    assert.deepEqual(await readDiplomacy(), short);

    await stageDiplomacy('enemy', 1000, 0.61, 0);
    assert.equal(await armistice.innerText(), '求和·尚可一谈');
    await armistice.click();
    const rejected = await readDiplomacy();
    assert.equal(rejected.gold, 700);
    assert.deepEqual(rejected.sides, [['enemy', 13, null, true], ['enemy', 13, null, false]]);
    assert.deepEqual(rejected.claims, [2, 2]);
    assert.match(await shu.innerText(), /本旬已行动/);
    await page.evaluate(() => diploArmistice('shu'));
    assert.deepEqual(await readDiplomacy(), rejected);

    await stageDiplomacy('enemy', 1000, 0.61, 60);
    assert.equal(await armistice.innerText(), '求和·颇有诚意');
    await armistice.click();
    const peace = await readDiplomacy();
    assert.equal(peace.gold, 0);
    assert.deepEqual(peace.sides, [['neutral', 40, peace.turn, true], ['neutral', 40, peace.turn, false]]);
    assert.deepEqual(peace.cooldowns, [15, 15]);
    assert.deepEqual(peace.claims, [null, null]);
    console.log('PASS diplomacy', JSON.stringify({ gifted, rejected, peace }));

    const twoTigers = at('#rightContent').getByRole('button', { name: /^二虎竞食/ });
    const pickTigers = async (second = 'wu') => {
      await at('#strat-c').selectOption('shu');
      await at('#strat-d').selectOption(second);
      await twoTigers.click();
    };
    const stageTigers = async (gold, roll) => {
      await page.evaluate(({ gold, roll }) => {
        G.factions.wei.res.gold = gold;
        G.strategyCD.wei.twoTigers = 0;
        G._factionSchemeCount = {};
        G.diplo['shu-wu'] = { status: 'neutral', rel: 55 };
        G.diplo['wu-shu'] = { status: 'neutral', rel: 55 };
        Math.random = () => roll;
      }, { gold, roll });
      await tab('scheme');
    };
    const readTigers = () => page.evaluate(() => ({
      gold: G.factions.wei.res.gold,
      cd: G.strategyCD.wei.twoTigers,
      uses: G._factionSchemeCount.wei ?? 0,
      relations: ['shu-wu', 'wu-shu'].map(key => [G.diplo[key].status, G.diplo[key].rel]),
    }));

    await stageTigers(799, 0);
    assert.equal(await twoTigers.isDisabled(), true);
    assert.equal(await twoTigers.getAttribute('title'), '金币不足（需800）');
    const notEnough = await readTigers();
    await page.evaluate(() => stratTwoTigers('shu', 'wu'));
    assert.deepEqual(await readTigers(), notEnough);
    await stageTigers(800, 0.9999);
    const staged = await readTigers();
    assert.match(await twoTigers.innerText(), /^二虎竞食·800金·/);
    await pickTigers('shu');
    assert.deepEqual(await readTigers(), staged);
    await pickTigers();
    const failed = await readTigers();
    assert.deepEqual(failed, { ...staged, gold: 400, cd: 8, uses: 1 });
    assert.equal(await twoTigers.isDisabled(), true);
    assert.equal(await twoTigers.getAttribute('title'), '冷却中（剩8旬）');
    await page.evaluate(() => stratTwoTigers('shu', 'wu'));
    assert.deepEqual(await readTigers(), failed);

    await stageTigers(800, 0);
    await pickTigers();
    const success = await readTigers();
    assert.deepEqual(success, {
      gold: 0, cd: 8, uses: 1, relations: [['neutral', 35], ['neutral', 35]],
    });
    console.log('PASS two tigers', JSON.stringify({ failed, success }));
    for (const appointed of [false, true]) {
      const victim = await page.evaluate(appointed => {
        const jiaxu = '贾诩';
        if (appointed) G.genPost[jiaxu] = ALL_POSTS[0].name;
        else delete G.genPost[jiaxu];
        const target = G.generals.shu.find(g => g.role !== 'ruler').name;
        G.genLoyalty[target] = 80;
        G.factions.wei.res.gold = 1200;
        G.strategyCD.wei.spy = 0;
        G._factionSchemeCount = {};
        G.factions.wei._postBuffs = { stratRate: 0 };
        // Set the ordinary rate to 42% so the 20-point office bonus crosses the 50% label.
        G.factions.wei._postBuffs.stratRate = 0.42 - _strategyRate('wei', 0.40);
        Math.random = () => 0.52;
        return { name: target, onRoster: hasFacGen('wei', jiaxu), hasOffice: genHasOffice(jiaxu, 'wei') };
      }, appointed);
      assert.deepEqual([victim.onRoster, victim.hasOffice], [true, appointed]);
      await tab('scheme');
      const spy = at('#rightContent').locator('button[onclick^="stratSpy(\'shu\'"]');
      assert.equal(await spy.innerText(), `反间计·1200金·${appointed ? '尚有把握' : '胜负难料'}`);
      await at('#spy-gen-shu').selectOption(victim.name);
      await spy.click();
      const spyResult = await page.evaluate(name => ({
        gold: G.factions.wei.res.gold,
        loyalty: G.genLoyalty[name],
        cooldown: G.strategyCD.wei.spy,
      }), victim.name);
      assert.deepEqual(spyResult, appointed
        ? { gold: 0, loyalty: 65, cooldown: 8 }
        : { gold: 600, loyalty: 80, cooldown: 8 });
      console.log('PASS spy preview and settlement', JSON.stringify({ appointed, ...spyResult }));
    }

    const settled = await page.evaluate(() => {
      const fid = 'shu', target = 'wei';
      const owned = Object.values(G.cities).filter(city => city.fac === fid);
      const enemies = Object.values(G.cities).filter(city => city.fac === target);
      const adjacent = id => owned.some(city => (ROAD_ADJ[city.id] || []).includes(id));
      const near = enemies.find(city => adjacent(city.id));
      const far = enemies.find(city => !adjacent(city.id));
      const top = [...enemies].sort((a, b) => b.pop - a.pop)[0];
      const own = owned[0];
      const fac = G.factions[fid];
      const cost = hasFacGen(fid, '张松') && genHasOffice('张松', fid) ? 400 : 800;
      const cd = G.strategyCD[fid];
      const order = (type, fields) => executeClaudeActions(fid, [{ type, ...fields }]).executed;
      const scout = city => order('scheme_scout', { city });
      const rumor = city => order('scheme_rumor', { target, city });
      const scoutState = () => ({ gold: fac.res.gold, cd: cd.scout, reveals: [...G.scoutReveals] });
      const rumorState = () => ({ gold: fac.res.gold, cd: cd.rumor, top: top.morale, own: own.morale });
      const activeReveal = { fid, cityId: near.id, expiresAt: G.turn + 1 };
      G.scoutReveals = [activeReveal];
      fac.res.gold = cost;
      cd.scout = 0;
      const invalidScouts = [scout('missing-city'), scout(own.id), scout(far.id), scout(near.id)];
      const invalidScout = scoutState();
      G.scoutReveals = [{ ...activeReveal, expiresAt: G.turn }];
      Math.random = () => 0.9999;
      const failedScout = scout(near.id);
      const failedScoutState = scoutState();

      top.morale = 50;
      own.morale = 70;
      fac.res.gold = 600;
      cd.rumor = 0;
      const failedRumor = rumor(own.id);
      const failedRumorState = rumorState();
      fac.res.gold = 600;
      cd.rumor = 0;
      Math.random = () => 0;
      const fallbackRumor = rumor(own.id);
      const fallbackRumorState = rumorState();
      return {
        cost, turn: G.turn, activeReveal, invalidScouts, invalidScout, failedScout, failedScoutState,
        failedRumor, failedRumorState, fallbackRumor, fallbackRumorState,
      };
    });
    const { cost, turn, activeReveal } = settled;
    assert.deepEqual(settled.invalidScouts, [0, 0, 0, 0]);
    assert.deepEqual(settled.invalidScout, { gold: cost, cd: 0, reveals: [activeReveal] });
    assert.equal(settled.failedScout, 1, 'an expired reveal no longer blocks a new attempt');
    assert.deepEqual(settled.failedScoutState, {
      gold: cost / 2, cd: 6, reveals: [{ ...activeReveal, expiresAt: turn }],
    });
    assert.equal(settled.failedRumor, 1);
    assert.deepEqual(settled.failedRumorState, { gold: 300, cd: 6, top: 50, own: 70 });
    assert.equal(settled.fallbackRumor, 1);
    assert.deepEqual(settled.fallbackRumorState, { gold: 0, cd: 6, top: 30, own: 70 });
    console.log('PASS AI scout and rumor', JSON.stringify(settled));
    await page.reload();
    await start214ShuViaClicks(page);
    for (const appointed of [false, true]) {
      const office = await page.evaluate(appointed => {
        const dengzhi = '邓芝';
        if (appointed) G.genPost[dengzhi] = ALL_POSTS[0].name;
        else delete G.genPost[dengzhi];
        for (const key of ['shu-wei', 'wei-shu']) G.diplo[key] = { status: 'enemy', rel: 10 };
        G.factions.shu.res.gold = 1000;
        // Set the rate without 邓芝 to 49%, so his bonus crosses the 50% label.
        const raw = peaceWillingness('wei', 'shu');
        const reputation = 60 - (raw - 0.49) / 0.003;
        G.reputation.shu = reputation;
        Math.random = () => 0.5;
        return { onRoster: hasFacGen('shu', dengzhi), hasOffice: genHasOffice(dengzhi, 'shu'), reputation };
      }, appointed);
      assert.deepEqual([office.onRoster, office.hasOffice], [true, appointed]);
      assert.ok(office.reputation >= 0 && office.reputation <= 60, JSON.stringify(office));
      await tab('dip');
      const seekPeace = at('button[onclick="diploArmistice(\'wei\')"]');
      const label = await seekPeace.innerText();
      assert.equal(label, appointed ? '求和·尚可一谈' : '求和·态度冷淡');
      await seekPeace.click();
      const result = await page.evaluate(() => ({
        gold: G.factions.shu.res.gold,
        sides: ['shu-wei', 'wei-shu'].map(key => [G.diplo[key].status, G.diplo[key].rel]),
      }));
      assert.deepEqual(result, appointed
        ? { gold: 0, sides: [['neutral', 40], ['neutral', 40]] }
        : { gold: 700, sides: [['enemy', 13], ['enemy', 13]] });
      console.log('PASS armistice preview and settlement', JSON.stringify({ appointed, label, ...office, ...result }));
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
