'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function startGame(page, faction, scenario) {
  await page.evaluate(({ faction, scenario }) => {
    document.getElementById('titleScreen')?.remove();
    startAs(faction, scenario);
    if (document.getElementById('tutOverlay')) closeTutorial();
  }, { faction, scenario });
}

async function checkWarlordAggregation(page) {
  await startGame(page, 'caocao', '190');
  const result = await page.evaluate(async () => {
    await nextTurn();
    return ['chenliu', 'guandu', 'puyang', 'xuchang'].map(id => {
      const city = G.cities[id];
      return {
        id,
        recorded: city.gentry,
        weighted: _aggregateGentry(city),
        maximum: Math.max(...city.counties.map(county => county.loyalty)),
        level: getGentryLevel(city.gentry).label,
      };
    });
  });
  console.log('#40 190 曹操首旬四城豪族', result);
  const expected = [55.9, 58.9, 56.9, 57.5];
  assert.deepEqual(result.map(city => city.weighted), expected);
  assert.deepEqual(result.map(city => city.recorded), expected);
  assert.ok(result.every(city => city.maximum === 70 && city.level === '中立'));
}

async function checkStageForecast(page) {
  const scenarios = [
    { faction: 'caocao', year: '190', city: 'chenliu', county: '己吾', expected: -0.15 },
    { faction: 'shu', year: '214', city: 'shangyong', county: '房陵', governor: '庞统', expected: 0 },
  ];
  for (const scenario of scenarios) {
    await startGame(page, scenario.faction, scenario.year);
    const result = await page.evaluate(async ({ city, county, governor }) => {
      if (governor) setPrefect(city, governor);
      const countyIndex = G.cities[city].counties.findIndex(c => c.name === county);
      const readLoyalty = () => G.cities[city].counties[countyIndex].loyalty;
      const before = readLoyalty();
      showCountyTip({ stopPropagation() {}, clientX: 100, clientY: 100 }, city, countyIndex);
      const row = [...document.querySelectorAll('#bdTip .bd-row')].find(element => element.textContent.startsWith('净变化/旬'));
      const predicted = Number(row.lastElementChild.textContent);
      await nextTurn();
      return { before, predicted, actual: readLoyalty() };
    }, scenario);
    console.log('#41 属县下一旬预估与实际', scenario, result);
    assert.equal(Math.round((result.actual - result.before) * 100) / 100, scenario.expected);
    assert.equal(result.predicted, scenario.expected);
  }
}

async function checkLocalGovernorEvent(page) {
  for (const [governor, expectedLoss] of [['毛玠', 0], ['钟繇', 0], ['许褚', 5]]) {
    await startGame(page, 'wei', '214');
    const result = await page.evaluate(governor => {
      const city = G.cities.xiaopei;
      setPrefect(city.id, governor);
      for (const other of Object.values(G.cities)) {
        if (other.fac === 'wei' && other !== city) other.gentry = 70;
      }
      const def = EVENT_DEFS.find(event => event.id === 'gentry_offer');
      const random = Math.random;
      Math.random = () => 0;
      let ctx;
      try {
        ctx = def.condition('wei');
      } finally {
        Math.random = random;
      }
      if (!ctx) throw new Error('豪族献策未触发');
      const before = { loyalty: G.genLoyalty[governor], gold: G.factions.wei.res.gold };
      G._pendingEvent = { def, ctx: { ...ctx, fid: 'wei' }, fid: 'wei' };
      resolveEventChoice(0);
      return {
        id: ctx.city.id,
        candidates: ctx.localGentryGens.map(g => g.name),
        before,
        after: { loyalty: G.genLoyalty[governor], gold: G.factions.wei.res.gold },
      };
    }, governor);
    console.log('#42 214 魏小沛豪族献策', governor, result);
    assert.equal(result.id, 'xiaopei');
    assert.ok(!result.candidates.includes(governor), '现任太守不在换任名单');
    assert.equal(result.before.loyalty - result.after.loyalty, expectedLoss);
    assert.equal(result.after.gold - result.before.gold, 500);
  }
}

async function checkGovernorBirthplace(page, scenario) {
  await startGame(page, scenario.faction, '214');
  const result = await page.evaluate(async ({ city, county, governor, post }) => {
    const countyIndex = G.cities[city].counties.findIndex(c => c.name === county);
    if (post) {
      const startingLoyalty = G.cities[city].counties[countyIndex].loyalty;
      assertAppointment(appointGenPost(governor, post, G.playerFac), post);
      window.__visualSetFF(true);
      try {
        await nextTurn();
      } finally {
        window.__visualSetFF(false);
      }
      // 兼任已跨旬完成，测量仍从原始属县忠诚开始。
      G.cities[city].counties[countyIndex].loyalty = startingLoyalty;
      G.cities[city].gentry = _aggregateGentry(G.cities[city]);
    }
    assertAppointment(setPrefect(city, governor), governor);
    function assertAppointment(ok, title) {
      if (!ok) throw new Error(`任命未成功 ${title}`);
    }
    const before = G.cities[city].counties[countyIndex].loyalty;
    showCountyTip({ stopPropagation() {}, clientX: 100, clientY: 100 }, city, countyIndex);
    const tip = document.getElementById('bdTip');
    const governorLines = [...tip.querySelectorAll('.bd-row')]
      .map(row => row.textContent).filter(text => text.includes(governor));
    const birthplace = getGenBirthplace(governor);
    const home = [getGenHomeCity(governor), getGenHomeCounty(governor)];
    await nextTurn();
    return { birthplace, home, governorLines, before, post: G.genPost[governor],
      after: G.cities[city].counties[countyIndex].loyalty };
  }, scenario);
  console.log('#' + scenario.issue + ' 太守籍贯与属县结算', scenario.governor, result);
  assert.deepEqual(result.home, scenario.home);
  if (scenario.post) assert.equal(result.post, scenario.post);
  assert.equal(Math.round(result.after * 100) / 100, scenario.loyalty);
  assert.equal(result.governorLines.some(line => line.includes('本县')), Boolean(scenario.home[1]));
}

async function checkGovernorLabels(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await startGame(page, 'wu', '214');
  await page.evaluate(() => openPrefectModal('suzhou'));
  const modal = page.locator('#genericModalBody');
  const luotong = modal.locator('[onclick*="骆统"]');
  const luxun = modal.locator('[onclick*="陆逊"]');
  const candidate = { luotong: await luotong.innerText(), luxun: await luxun.innerText() };
  await luotong.click();
  const preview = await modal.innerText();
  await modal.getByRole('button', { name: '确认', exact: true }).click();
  const governor = await page.evaluate(() => G.cities.suzhou.prefect);
  console.log('#9 214 东吴吴郡候选、确认及任命', { candidate, preview, governor });
  assert.match(candidate.luotong, /同士族圈/);
  assert.doesNotMatch(candidate.luotong, /本郡籍贯/);
  assert.match(candidate.luxun, /同士族圈/);
  assert.match(candidate.luxun, /本郡籍贯/);
  assert.match(preview, /同一士族圈/);
  assert.match(preview, /籍贯不在本郡属县/);
  assert.equal(governor, '骆统');
}

async function checkGentryOfferSave(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await startGame(page, 'wei', '214');
  await page.evaluate(() => nextTurn());
  assert.deepEqual(await page.evaluate(() => [G._pendingEvent?.def.id, G._pendingEvent?.ctx.city.id]),
    ['gentry_offer', 'xiaopei']);

  const readSupport = () => page.evaluate(() => {
    const city = G.cities.xiaopei;
    return {
      turn: G.turn,
      support: city.gentry,
      weighted: _aggregateGentry(city),
      counties: city.counties.map(county => Math.round(county.loyalty * 1000) / 1000),
      gold: G.factions.wei.res.gold,
    };
  });
  const before = await readSupport();
  const offer = page.locator('#eventModalBody [onclick="resolveEventChoice(0)"]');
  const advertised = await offer.innerText();
  await offer.click();
  await page.locator('#eventModalBody').getByText('③ 不搞', { exact: true }).click();
  const accepted = await readSupport();

  const saved = await page.evaluate(() => saveToSlot(1));
  const loaded = await page.evaluate(() => loadFromSlot(1));
  const restored = await readSupport();
  await page.evaluate(() => nextTurn());
  const advanced = await readSupport();

  console.log('#17 214 魏受领小沛资助、存读与下一旬', { before, accepted, restored, advanced });
  assert.equal(saved, true);
  assert.equal(loaded, true);
  assert.match(advertised, /豪族\+8/);
  assert.equal(before.support, 73.9);
  assert.equal(accepted.support, 81.9);
  assert.equal(accepted.gold - before.gold, 500);
  assert.deepEqual(restored, accepted);
  assert.deepEqual(accepted.counties, [98.575, 79.45, 58.55]);
  assert.equal(accepted.support, accepted.weighted);
  assert.equal(advanced.turn, 3);
  assert.equal(advanced.support, 82.8);
  assert.equal(advanced.support, advanced.weighted);
}

async function checkGentryOfferCap(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await startGame(page, 'wei', '214');
  await page.evaluate(async () => {
    await nextTurn();
    const event = G._pendingEvent;
    if (event?.def.id !== 'gentry_offer' || event.ctx.city.id !== 'xiaopei') throw new Error('缺少小沛豪族献策');
    const city = event.ctx.city;
    [98, 72, 50].forEach((loyalty, index) => { city.counties[index].loyalty = loyalty; });
    city.gentry = _aggregateGentry(city);
    _showEventToPlayer(event);
  });
  const offer = page.locator('#eventModalBody [onclick="resolveEventChoice(0)"]');
  const advertised = await offer.innerText();
  await offer.click();
  const result = await page.evaluate(() => ({
    support: G.cities.xiaopei.gentry,
    counties: G.cities.xiaopei.counties.map(county => county.loyalty),
  }));

  console.log('#17 小沛沛县封顶后按实际加权值显示', { advertised, result });
  assert.match(advertised, /豪族\+5\.6/);
  assert.deepEqual(result, { support: 82.5, counties: [100, 80, 58] });
}

async function main() {
  const { browser, page } = await launchGame('county_regression');
  try {
    await checkWarlordAggregation(page);
    await checkStageForecast(page);
    await checkLocalGovernorEvent(page);
    await checkGovernorBirthplace(page, {
      issue: 43, faction: 'wei', city: 'anding', county: '高平', governor: '刘琮', home: [null, null], loyalty: 30,
    });
    await checkGovernorBirthplace(page, {
      issue: 44, faction: 'shu', city: 'xiangyang', county: '中庐', governor: '廖化', post: '主簿',
      home: ['xiangyang', '中庐'], loyalty: 30.75,
    });
    await checkGovernorLabels(page);
    await checkGentryOfferSave(page);
    await checkGentryOfferCap(page);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
