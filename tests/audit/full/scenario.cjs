'use strict';

const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

const CASES = {
  190: { fid: 'dongzhuo', city: 'luoyang', cityName: '洛阳', holderName: '董', reputation: 10,
    researched: ['mil1'], goldEffect: 0, surrenderBonus: 0 },
  214: { fid: 'wei', city: 'ye', cityName: '邺城', holderName: '魏', reputation: 45,
    researched: ['econ4', 'mil1', 'pol1'], goldEffect: 0.06, surrenderBonus: 5 },
};
const tab = (page, name) => page.locator(`.tab[onclick="switchTab('${name}')"]`);

async function start(page, year) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${year}')"]`).click();
  await page.locator(`[onclick="startAs('${CASES[year].fid}','${year}')"]`).click();
  const skip = page.locator('#tutOverlay .tut-skip');
  if (await skip.isVisible()) await skip.click();
}

async function readOpening(page, year) {
  const expected = CASES[year];
  await tab(page, 'dip').click();
  const emperorText = await page.locator('#rightContent').getByText(/^天子在/).innerText();
  assert.equal(emperorText, `天子在${expected.cityName}（${expected.holderName}控制）`);
  await tab(page, 'tech').click();

  const cards = {};
  for (const [key, name] of Object.entries({
    mil1: '锐兵', mil2: '精锐之师', econ4: '通商惠工', econ5: '互市兴利', pol1: '怀柔远人', pol2: '推心置腹',
  })) {
    const label = page.locator('#rightContent span').filter({ hasText: new RegExp(`${name}$`) })
      .filter({ hasNotText: /[✗✓]/ });
    cards[key] = (await label.first().locator('..').innerText()).split('\n').at(-1);
  }

  const values = await page.evaluate(() => {
    const fid = G.playerFac;
    return {
      year: G.startYear,
      turn: G.turn,
      emperor: G.emperor,
      reputation: G.reputation[fid],
      researched: [...G.factions[fid]._tech.researched].sort(),
      goldEffect: getTechEffect(fid, 'goldProdMult'),
      surrenderBonus: getTechEffect(fid, 'surrenderLoyaltyBonus'),
      attackEffect: getTechEffect(fid, 'atkMult'),
      activeResearch: G.factions[fid]._tech.current,
    };
  });
  assert.deepEqual(values, {
    year, turn: 1, emperor: { cityId: expected.city, holder: expected.fid },
    reputation: expected.reputation, researched: expected.researched, goldEffect: expected.goldEffect,
    surrenderBonus: expected.surrenderBonus, attackEffect: 0.03, activeResearch: null,
  });
  assert.match(cards.mil1, /已研发/);
  assert.match(cards.mil2, /可研究/);
  for (const key of ['econ4', 'pol1']) assert.match(cards[key], year === 214 ? /已研发/ : /可研究/);
  for (const key of ['econ5', 'pol2']) assert.match(cards[key], year === 214 ? /可研究/ : /未解锁/);
  return { emperorText, cards, ...values };
}

async function readUnrest(page, year, support) {
  const cityId = CASES[year].city;
  await page.evaluate(id => {
    const city = G.cities[id];
    city.gentry = 1;
    const def = EVENT_DEFS.find(candidate => candidate.id === 'gentry_unrest');
    _showEventToPlayer({ def, ctx: { city, fid: G.playerFac, localGentryGens: [] } });
  }, cityId);
  await page.getByText(/③ 不管/).click();

  const result = await page.evaluate(({ id, support }) => {
    const city = G.cities[id];
    const promise = G._eventPromises[0];
    const summarize = () => ({
      turn: G.turn, pending: G._eventPromises.length,
      garrison: city.garrison, morale: city.morale, pop: city.pop, gentry: city.gentry,
    });
    city.gentry = support;
    G.turn = promise.deadline;
    const before = summarize();
    checkEventPromises();
    const atDeadline = summarize();
    G.turn++;
    checkEventPromises();
    return {
      promisedAt: promise.promisedAt, deadline: promise.deadline,
      before, atDeadline, after: summarize(),
      outcome: G.logs.filter(entry => /豪族已安抚|豪族暴动/.test(entry.msg)).map(entry => entry.msg),
    };
  }, { id: cityId, support });

  assert.equal(result.promisedAt, 1);
  assert.equal(result.deadline, 7);
  if (support < 30) {
    assert.deepEqual(result.atDeadline, result.before);
    assert.deepEqual(result.after, {
      turn: 8, pending: 0, garrison: 0, morale: Math.max(0, result.before.morale - 25),
      pop: Math.floor(result.before.pop * 0.95), gentry: 0,
    });
    assert.match(result.outcome.join(), /豪族暴动/);
  } else {
    assert.deepEqual(result.atDeadline, { ...result.before, pending: 0 });
    assert.deepEqual(result.after, { ...result.before, turn: 8, pending: 0 });
    assert.match(result.outcome.join(), /豪族已安抚/);
  }
  return result;
}
async function readMigrationUnrest(page) {
  const prepared = await page.evaluate(() => {
    const fid = G.playerFac;
    const city = Object.values(G.cities)
      .find(candidate => candidate.fac === fid && candidate.counties?.length && canMigrate(candidate.id).ok);
    if (!city) throw new Error('No legal migration source in the opening');
    city.counties.forEach(county => { county.loyalty = 1; });
    city.gentry = _aggregateGentry(city);
    const destination = getMigrateTargets(city.id)[0];
    const def = EVENT_DEFS.find(candidate => candidate.id === 'gentry_unrest');
    const naturalRandom = Math.random;
    const liveInfluence = calcFactionInfluence;
    const prefect = city.prefect;
    let trigger;
    try {
      Math.random = () => 0;
      calcFactionInfluence = () => ({ factions: {}, total: 0 });
      city.prefect = null;
      trigger = [undefined, 30, 1, 0].map(support => {
        city.gentry = support;
        return def.condition(fid)?.city?.id === city.id;
      });
    } finally {
      Math.random = naturalRandom;
      calcFactionInfluence = liveInfluence;
      city.prefect = prefect;
      city.gentry = _aggregateGentry(city);
    }
    _showEventToPlayer({ def, ctx: { city, fid, localGentryGens: [] } });
    return { cityId: city.id, destination, stage: getStage(fid), support: city.gentry, trigger };
  });
  await page.getByText(/③ 不管/).click();
  await page.evaluate(id => {
    G.turn = G._eventPromises[0].deadline;
    showMigrateDialog(id);
  }, prepared.cityId);
  await page.locator('#_migOk').click();
  const migrated = await page.evaluate(id => {
    const city = G.cities[id];
    return { support: city.gentry, counties: city.counties.map(county => county.loyalty) };
  }, prepared.cityId);

  await page.evaluate(id => {
    const original = checkEventPromises;
    checkEventPromises = function () {
      const city = G.cities[id];
      const support = city.gentry;
      const promisesBefore = G._eventPromises.length;
      original();
      window.__scenarioMigrationResult = {
        turn: G.turn, support, promisesBefore, remaining: G._eventPromises.length,
        outcome: G.logs.find(entry => /豪族已安抚|豪族暴动/.test(entry.msg))?.msg || null,
      };
      checkEventPromises = original;
    };
  }, prepared.cityId);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => !!window.__scenarioMigrationResult);
  const checked = await page.evaluate(() => window.__scenarioMigrationResult);
  assert.deepEqual(prepared.trigger, [false, false, true, true]);
  assert.equal(prepared.support, 1);
  assert.equal(migrated.support, 0);
  assert(migrated.counties.every(value => value === 0));
  assert.deepEqual(
    [checked.turn, checked.support, checked.promisesBefore, checked.remaining], [8, 0, 1, 0],
  );
  console.log(JSON.stringify({ prepared, migrated, checked }));
  assert.match(checked.outcome, /豪族暴动/);
}
async function main() {
  const executablePath = [
    process.env.PR_CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].find(filename => filename && existsSync(filename));
  assert(executablePath, 'Set PR_CHROME_PATH to a Chrome executable');
  const browser = await chromium.launch({ executablePath });
  try {
    for (const [first, second] of [[190, 214], [214, 190]]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('dialog', dialog => dialog.accept());
      await page.goto(pathToFileURL(resolve(__dirname, '../../../project_romance_v181.html')).href);
      await start(page, first);
      const opening = await readOpening(page, first);
      await page.locator('button[title="返回主菜单"]').click();
      await start(page, second);
      const switched = await readOpening(page, second);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ direction: [first, second], opening, switched }));
      await page.context().close();
    }
    for (const year of [190, 214]) {
      for (const support of [1, 0, 30, undefined]) {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await page.goto(pathToFileURL(resolve(__dirname, '../../../project_romance_v181.html')).href);
        await start(page, year);
        const unrest = await readUnrest(page, year, support);
        console.log(JSON.stringify({ year, support, unrest }));
        await page.context().close();
      }
    }
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(pathToFileURL(resolve(__dirname, '../../../project_romance_v181.html')).href);
    await start(page, 214);
    await readMigrationUnrest(page);
    await page.context().close();
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
