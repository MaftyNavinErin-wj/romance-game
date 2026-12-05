'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('./visual_common');

async function startScenario(page, scenario, faction) {
  await page.evaluate(([scenario, faction]) => {
    document.getElementById('titleScreen')?.remove();
    document.getElementById('scenarioScreen')?.remove();
    document.getElementById('factionSelectOverlay')?.remove();
    startAs(faction, scenario);
    if (document.getElementById('tutOverlay')) closeTutorial();
  }, [scenario, faction]);
}

async function appointPost(page, postName, genName) {
  await page.evaluate(name => openPostAppoint(name, G.playerFac), postName);
  await page.getByText(genName, { exact: true }).filter({ visible: true }).last().click();
}

async function schemePreviews(page) {
  await start214ShuViaClicks(page);
  const before = await page.evaluate(() => {
    G.genPost['庞统'] = ALL_POSTS.find(post => post.tier === 3).name;
    G.factions.shu.res.gold = 5000;
    G._factionSchemeCount = {};
    const count = () => G._factionSchemeCount.shu || 0;
    const baseRate = 0.5 + Math.max(-0.15, Math.min(0.15, (getStrategistInt('shu') - 60) / 200))
      + (G.factions.shu._postBuffs?.stratRate || 0);
    switchTab('scheme');
    renderRight();
    renderRight();
    Math.random = () => baseRate + 0.01;
    return { count: count(), baseRate, active: hasFacGen('shu', '庞统') && genHasOffice('庞统', 'shu') };
  });
  await page.locator('#rightContent button').filter({ hasText: '二虎竞食' }).click();
  const after = await page.evaluate(() => ({
    count: G._factionSchemeCount.shu,
    cooldown: G.strategyCD.shu.twoTigers,
    failed: G.logs.some(l => l.msg.includes('二虎竞食失败')),
  }));
  console.log('36', { before, after });
  assert.equal(before.active, true);
  assert.equal(before.count, 0);
  assert.deepEqual(after, { count: 1, cooldown: 8, failed: true });
}

async function selectPrefect(page, cityId, genName) {
  await page.evaluate(id => openPrefectModal(id), cityId);
  await page.locator('#genericModalBody').getByText(genName, { exact: true }).click();
}

async function confirmPrefect(page) {
  await page.locator('#genericModalBody').getByRole('button', { name: '确认', exact: true }).click();
}

async function changeStrategist(page, genName) {
  await page.evaluate(() => openStrategistModal());
  const selection = genName ?
    page.locator(`#genericModalBody button[onclick*="'${genName}'"]`) :
    page.locator('#genericModalBody').getByRole('button', { name: '撤销', exact: true });
  await selection.click();
}

async function zeroLoyalty(page) {
  await start214ShuViaClicks(page);
  const names = ['诸葛亮', '赵云', '庞统', '张飞'];
  const [, newPrefect, , newStrategist] = names;
  await page.evaluate(names => {
    G.cities.chengdu.prefect = names[0];
    G.factions.shu.strategist = names[2];
    for (const name of names) {
      G.genLoyalty[name] = G.loyaltyAccum[name] = 0;
    }
  }, names);
  await selectPrefect(page, 'chengdu', newPrefect);
  await confirmPrefect(page);
  await changeStrategist(page, newStrategist);
  const result = await page.evaluate(names => ({
    positions: [G.cities.chengdu.prefect, G.factions.shu.strategist],
    current: names.map(name => G.genLoyalty[name]),
    accumulated: names.map(name => G.loyaltyAccum[name]),
  }), names);
  console.log('37', result);
  assert.deepEqual(result, {
    positions: [newPrefect, newStrategist], current: [0, 8, 0, 5], accumulated: [0, 8, 0, 5],
  });
}

async function fractionalLoyalty(page) {
  await start214ShuViaClicks(page);
  await page.evaluate(() => {
    G.cities.chengdu.prefect = null;
    G.factions.shu.strategist = null;
    G.genLoyalty['赵云'] = 75;
    G.loyaltyAccum['赵云'] = 75.35;
    G.genLoyalty['张飞'] = 90;
    G.loyaltyAccum['张飞'] = 90.184444;
  });
  await selectPrefect(page, 'chengdu', '赵云');
  await confirmPrefect(page);
  await changeStrategist(page, '张飞');
  const result = await page.evaluate(() => ['赵云', '张飞'].map(name =>
    [G.genLoyalty[name], G.loyaltyAccum[name]]));
  console.log('38', result);
  assert.deepEqual(result, [[83, 83.35], [95, 95.184444]]);
}

async function cappedPrefectPreview(page) {
  await start214ShuViaClicks(page);
  await page.evaluate(() => {
    G.genLoyalty['赵云'] = 93;
    G.loyaltyAccum['赵云'] = 93.184444;
    G.genLoyalty['张飞'] = G.loyaltyAccum['张飞'] = 100;
    G.cities.chengdu.prefect = null;
    G.cities.hanzhong.prefect = null;
  });
  const results = [];
  for (const [cityId, name, initial] of [['chengdu', '赵云', 93], ['hanzhong', '张飞', 100]]) {
    await selectPrefect(page, cityId, name);
    const preview = await page.locator('#genericModalBody').innerText();
    await confirmPrefect(page);
    const loyalty = await page.evaluate(name => G.genLoyalty[name], name);
    results.push([preview.match(/本人忠诚 (\+\d+)/)?.[1], loyalty - initial]);
  }
  console.log('39', results);
  assert.deepEqual(results, [['+7', 7], ['+0', 0]]);
}

async function currentFactionInfluence(page) {
  await startScenario(page, '214', 'wu');
  const foundingTitle = page.locator('#rightContent [title^="创始团队 "]');
  await page.evaluate(() => switchTab('faction'));
  const before = await foundingTitle.getAttribute('title');
  await page.evaluate(() => switchTab('post'));
  await appointPost(page, '主簿', '程普');
  await page.evaluate(() => switchTab('faction'));
  const after = await foundingTitle.getAttribute('title');
  const post = await page.evaluate(() => G.genPost['程普']);
  console.log('45', { before, after, post });
  assert.equal(post, '主簿');
  assert.equal(before, '创始团队 11%');
  assert.equal(after, '创始团队 12%');
}

async function prepareRecruitment(page, cityId, troops) {
  return page.evaluate(([cityId, troops]) => {
    const fid = G.playerFac;
    const deployed = getDeployedGens(fid);
    const gen = G.generals[fid].find(g => g.role !== 'ruler' && !deployed.has(g.name));
    for (const city of Object.values(G.cities)) {
      if (city.billetPool) city.billetPool = city.billetPool.filter(entry => entry.genName !== gen.name);
    }
    setRetainers(gen.name, 0);
    openRecruitModal(cityId);
    rmPickGen('main', gen.name);
    rmPickType('main', 'light');
    rmSetTroops('main', troops);
    return {
      gold: G.factions[fid].res.gold,
      sample: document.querySelector('#rmContent .rm-cost-row .rm-cost-ok')?.textContent,
    };
  }, [cityId, troops]);
}

async function recruitAfterDecree(page) {
  const results = [];
  for (const [scenario, faction, cityId, troops] of [
    ['190', 'dongzhuo', 'luoyang', 1000], ['214', 'shu', 'chengdu', 2000],
  ]) {
    await startScenario(page, scenario, faction);
    const expected = await page.evaluate(([cityId, troops]) => {
      const fid = G.playerFac;
      const city = G.cities[cityId];
      const office = calcPostBuffs(fid);
      G.factions[fid]._postBuffs = office;
      const postDef = ALL_POSTS.find(post => post.name === '前将军');
      const proposer = G.generals[fid].find(g => g.role !== 'ruler');
      const [proposal, other] = COURT_PROPOSALS_MIL;
      const effectVal = proposal.baseVal - Math.min(0.05, Math.max(0, (proposer.com - 70) * 0.001));
      showCourtCouncil([
        { proposal, proposer, postDef, effectVal },
        { proposal: other, proposer, postDef, effectVal: other.baseVal },
      ]);
      const base = 1200 * troops / 5000 * getGentryRecruitMult(cityId) * getBarracksDiscount(city);
      return { before: Math.floor(base * (1 + office.recruitCost)),
        after: Math.floor(base * (1 + office.recruitCost + effectVal)), effectVal };
    }, [cityId, troops]);
    await page.locator('#courtModal .court-card').getByText('征兵令', { exact: true }).click();
    await page.locator('#_courtBtnOk').click();
    const order = await prepareRecruitment(page, cityId, troops);
    await page.locator('#recruitModal [onclick="confirmRecruit()"]').click();
    const currentGold = await page.evaluate(() => G.factions[G.playerFac].res.gold);
    results.push({ scenario, expected, displayed: Number(order.sample), spent: order.gold - currentGold });
  }
  console.log('46', results);
  for (const { expected, displayed, spent } of results) {
    assert.ok(expected.after < expected.before);
    assert.equal(displayed, expected.after);
    assert.equal(spent, expected.after);
  }
}

async function officeRecruitmentPrices(page) {
  const results = [];
  for (const [scenario, faction, cityId] of [
    ['190', 'caocao', 'chenliu'], ['214', 'wei', 'xuchang'],
  ]) {
    await startScenario(page, scenario, faction);
    const before = await page.evaluate(cityId => {
      const fid = G.playerFac;
      const expectedBuff = calcPostBuffs(fid).recruitCost;
      const initialBuff = G.factions[fid]._postBuffs?.recruitCost ?? 0;
      G.factions[fid]._postBuffs = calcPostBuffs(fid);
      const price = calcRecruitCost(fid, cityId, 1000, 1);
      openPostAction('夏侯惇', fid);
      return { expectedBuff, initialBuff, price };
    }, cityId);
    await page.getByRole('button', { name: '罢免', exact: true }).click();
    const after = await page.evaluate(cityId => {
      const fid = G.playerFac;
      return {
        expectedBuff: calcPostBuffs(fid).recruitCost,
        currentBuff: G.factions[fid]._postBuffs?.recruitCost ?? 0,
        price: calcRecruitCost(fid, cityId, 1000, 1),
        currentPost: G.genPost['夏侯惇'] ?? null,
      };
    }, cityId);
    const order = await prepareRecruitment(page, cityId, 1000);
    await page.locator('#recruitModal [onclick="confirmRecruit()"]').click();
    const currentGold = await page.evaluate(() => G.factions[G.playerFac].res.gold);
    results.push({ scenario, before, after, displayed: Number(order.sample), spent: order.gold - currentGold });
  }
  console.log('57', results);
  for (const { before, after, displayed, spent } of results) {
    assert.equal(before.initialBuff, before.expectedBuff);
    assert.ok(before.initialBuff < 0);
    assert.equal(after.currentPost, null);
    assert.equal(after.currentBuff, after.expectedBuff);
    assert.ok(after.price > before.price);
    assert.equal(displayed, after.price);
    assert.equal(spent, after.price);
  }
}

async function ethosCapLogs(page) {
  const results = [];
  for (const [scenario, faction, cityId] of [
    ['190', 'caocao', 'chenliu'], ['214', 'shu', 'chengdu'],
  ]) {
    await startScenario(page, scenario, faction);
    const genName = await page.evaluate(cityId => {
      const fid = G.playerFac;
      G.factions[fid].ethos.power = 99;
      G.cities[cityId].prefect = null;
      return G.generals[fid].find(g => g.role !== 'ruler'
        && ['humble', 'clan'].includes(GEN_TAGS[g.name]?.origin)).name;
    }, cityId);
    await selectPrefect(page, cityId, genName);
    await confirmPrefect(page);
    const result = await page.evaluate(() => {
      const fac = G.factions[G.playerFac];
      return { power: fac.ethos.power,
        delta: fac._ethosLog.findLast(entry => entry.source === '任命寒门/宗亲太守')?.delta };
    });
    results.push({ scenario, genName, ...result });
  }
  console.log('58', results);
  for (const { power, delta } of results) assert.deepEqual({ power, delta }, { power: 100, delta: 1 });
}

async function dutyChangeLimit(page) {
  await start214ShuViaClicks(page);
  await page.evaluate(() => {
    G.cities.chengdu.prefect = G.cities.hanzhong.prefect = null;
    G.factions.shu.strategist = null;
    delete G.genPost['赵云'];
    G.genLoyalty['赵云'] = 60;
    G.loyaltyAccum['赵云'] = 60.35;
    G.genFactionMod['赵云'] = 0;
  });
  const observe = () => page.evaluate(() => ({
    prefects: [G.cities.chengdu.prefect, G.cities.hanzhong.prefect],
    strategist: G.factions.shu.strategist,
    office: G.genPost['赵云'] ?? null,
    loyalty: G.genLoyalty['赵云'],
    accumulated: G.loyaltyAccum['赵云'],
    factionMod: G.genFactionMod['赵云'],
  }));
  const changePrefect = async (id, name) => {
    await selectPrefect(page, id, name);
    await confirmPrefect(page);
  };
  const revokePrefect = async id => {
    await page.evaluate(id => openPrefectModal(id), id);
    await page.locator('#genericModalBody').getByText('撤销太守任命').click();
  };
  await changePrefect('chengdu', '赵云');
  const first = await observe();
  assert.deepEqual(first, {
    prefects: ['赵云', null], strategist: null, office: null,
    loyalty: 68, accumulated: 68.35, factionMod: 2,
  });

  await revokePrefect('chengdu');
  const afterRevoke = await observe();
  console.log('34 当旬任后即撤', { first, afterRevoke });
  assert.deepEqual(afterRevoke, first);

  await changePrefect('hanzhong', '赵云');
  await changePrefect('chengdu', '张飞');
  await changeStrategist(page, '赵云');
  await appointPost(page, '主簿', '赵云');
  assert.deepEqual(await observe(), first);

  await page.evaluate(() => {
    closeModal();
    _deserializeG(_serializeG());
  });
  await revokePrefect('chengdu');
  assert.deepEqual(await observe(), first);

  await page.evaluate(() => { G.turn++; });
  await changePrefect('chengdu', '张飞');
  await changePrefect('hanzhong', '赵云');
  const afterNextTurn = await observe();
  console.log('34 次旬换任', afterNextTurn);
  assert.deepEqual(afterNextTurn.prefects, ['张飞', null]);
  assert.equal(afterNextTurn.loyalty, 65);
  assert.equal(afterNextTurn.accumulated, 65.35);

  const afterDeath = await page.evaluate(() => {
    const name = '张飞';
    G.factions.shu.strategist = name;
    G.genPost[name] = '前将军';
    killGen(name, null, { trigger: 'natural_age' });
    const hasRole = Object.values(G.cities).some(city => city.prefect === name)
      || G.factions.shu.strategist === name || Boolean(G.genPost[name]);
    return hasRole;
  });
  assert.equal(afterDeath, false);

  await page.evaluate(() => {
    const legacy = JSON.parse(_serializeG());
    delete legacy._dutyChanges;
    _deserializeG(JSON.stringify(legacy));
    closeModal();
  });
  await appointPost(page, '主簿', '赵云');
  await page.evaluate(() => openPostAction('赵云', 'shu'));
  await page.getByRole('button', { name: '罢免', exact: true }).click();
  assert.equal((await observe()).office, '主簿');

  await page.evaluate(() => {
    closeModal();
    G.turn++;
  });
  await changeStrategist(page, '赵云');
  await changeStrategist(page, null);
  assert.equal((await observe()).strategist, '赵云');
}

const checks = {
  34: dutyChangeLimit, 36: schemePreviews, 37: zeroLoyalty, 38: fractionalLoyalty, 39: cappedPrefectPreview,
  45: currentFactionInfluence, 46: recruitAfterDecree, 57: officeRecruitmentPrices, 58: ethosCapLogs,
};

async function main() {
  const ids = process.argv.slice(2);
  for (const id of ids.length ? ids : Object.keys(checks)) {
    assert.ok(Object.hasOwn(checks, id), `未知回归编号 ${id}`);
    const { browser, page, consoleCollector } = await launchGame(`offices_${id}`);
    try {
      await checks[id](page);
      assert.deepEqual(consoleCollector.issues.filter(issue =>
        issue !== '[console.error] Failed to load resource: net::ERR_NAME_NOT_RESOLVED'), []);
    } finally {
      await browser.close();
    }
  }
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
