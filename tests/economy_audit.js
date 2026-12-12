'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function checkMigration(page) {
  const outcomes = await page.evaluate(() => {
    return [
      ['shu', '214', 'yizhou_n', 'hanzhong', null, 80],
      ['caocao', '190', 'guandu', 'xuchang', 30000, 50],
      ['shu', '214', 'yizhou_n', 'hanzhong', null, 50],
    ].map(([fid, scenario, from, to, pop, ratio]) => {
      startAs(fid, scenario);
      if (document.getElementById('tutOverlay')) closeTutorial();
      const source = G.cities[from], target = G.cities[to];
      if (pop !== null) source.pop = pop;
      const initialTotal = source.pop + target.pop;
      showMigrateDialog(from);
      const select = document.getElementById('_migDst');
      select.value = to;
      select.dispatchEvent(new Event('change'));
      const slider = document.getElementById('_migSlider');
      slider.value = ratio;
      slider.dispatchEvent(new Event('input'));
      const button = document.getElementById('_migOk');
      const preview = button.parentElement.parentElement.textContent.replace(/\s+/g, ' ');
      button.click();
      return [source.pop, target.pop, initialTotal - source.pop - target.pop, preview];
    });
  });
  console.log('#24', outcomes);
  const expected = [
    [25000, 214000, 26000, '迁出 6.5万人', '到达 3.9万人'],
    [25000, 428000, 2000, '迁出 5,000人', '到达 3,000人'],
    [45000, 202000, 18000, '迁出 4.5万人', '到达 2.7万人'],
  ];
  outcomes.forEach(([source, target, lost, preview], index) => {
    const [expSource, expTarget, expLost, sentText, arrivedText] = expected[index];
    assert.deepEqual([source, target, lost], [expSource, expTarget, expLost]);
    assert.ok(preview.includes(sentText), preview);
    assert.ok(preview.includes(arrivedText), preview);
  });
}

async function checkFamineTooltip(page) {
  const outcomes = await page.evaluate(() => {
    startAs('caocao', '190');
    if (document.getElementById('tutOverlay')) closeTutorial();
    const city = G.cities.guandu;
    const initial = { ...city };
    const gap = -getCityFoodNet(city);
    return [1, gap, gap + 0.001, 0].map(storage => {
      Object.assign(city, initial, { storage });
      showPopBreakdown(new MouseEvent('click'), city.id);
      const tip = document.getElementById('bdTip');
      const net = tip.querySelector('.bd-total + .bd-total').textContent;
      const famine = Array.from(tip.querySelectorAll('.bd-row'))
        .find(row => row.querySelector('.bd-label')?.textContent === '饥荒损耗')
        ?.querySelector('.bd-val').textContent || null;
      processPop(city, processCityFood(city));
      return { net, famine, populationChange: city.pop - initial.pop };
    });
  });
  console.log('#60', outcomes);
  assert.deepEqual(outcomes.map(outcome => outcome.populationChange), [-2388, 39, 39, -2491]);
  assert.deepEqual(outcomes.map(outcome => outcome.net), ['-2,388', '+39', '+39', '-2,491']);
  assert.match(outcomes[0].famine, /^-2,427\/旬/);
  assert.equal(outcomes[1].famine, null);
  assert.equal(outcomes[2].famine, null);
  assert.match(outcomes[3].famine, /^-2,530\/旬/);
}

async function checkCityProduction(page) {
  const outcomes = await page.evaluate(() => {
    function preview(city) {
      showBreakdown(new MouseEvent('click'), 'food', city.id);
      const tip = document.getElementById('bdTip');
      const coefficient = [...tip.querySelectorAll('.bd-row')]
        .find(row => row.querySelector('.bd-label')?.textContent === '人口系数')
        .querySelector('.bd-val').textContent;
      const production = tip.querySelector('.bd-total + .bd-total').textContent;
      const initial = city.storage;
      const cost = getCityFoodCost(city).total;
      const rate = SPOIL_RATES[city.buildings.granary || 0];
      processCityFood(city);
      const actual = Math.round(city.storage / (1 - rate) - initial + cost);
      city.storage = initial;
      return { coefficient, production, actual };
    }
    startAs('shu', '214');
    G.factions.shu._postBuffs = calcPostBuffs('shu');
    const chengdu = preview(G.cities.chengdu);
    startAs('caocao', '190');
    const chenliu = G.cities.chenliu;
    chenliu.popQuality = 81;
    chenliu.pop = getCityCap(chenliu);
    const atCap = preview(chenliu);
    chenliu.pop += 100000;
    return [chengdu, atCap, preview(chenliu)];
  });
  console.log('#33', outcomes);
  assert.deepEqual(outcomes.map(outcome => outcome.actual), [525, 489, 489]);
  assert.deepEqual(outcomes.map(outcome => outcome.production), ['= 525 石', '= 489 石', '= 489 石']);
  assert.equal(outcomes[1].coefficient, '×1.264（÷25万基准）');
  assert.equal(outcomes[2].coefficient, outcomes[1].coefficient);
}

async function checkFieldSalary(page) {
  const outcome = await page.evaluate(() => {
    startAs('shu', '214');
    const fac = G.factions.shu;
    fac._postBuffs = calcPostBuffs('shu');
    showFacBreakdown(new MouseEvent('click'), 'gold', 'shu');
    const row = [...document.querySelectorAll('#bdTip .bd-row')]
      .find(row => row.querySelector('.bd-label')?.textContent === '野战军饷');
    const salaryText = row.querySelector('.bd-val').textContent;
    const billetText = [...document.querySelectorAll('#bdTip .bd-row')]
      .find(row => row.querySelector('.bd-label')?.textContent === '屯田军饷')
      .querySelector('.bd-val').textContent;
    const before = fac.res.gold;
    processUnitSalary();
    return { salaryText, billetText, actual: before - fac.res.gold };
  });
  console.log('#30', outcome);
  assert.equal(outcome.actual, 79);
  assert.match(outcome.salaryText, /^-75\/旬/);
  assert.match(outcome.billetText, /^-4\/旬/);
}

async function checkGoldTaxes(page) {
  const outcomes = await page.evaluate(() => {
    startAs('shu', '214');
    const fac = G.factions.shu;
    fac._postBuffs = calcPostBuffs('shu');
    const breakdown = fid => {
      showFacBreakdown(new MouseEvent('click'), 'gold', fid);
      const tip = document.getElementById('bdTip');
      const totals = [...tip.querySelectorAll('.bd-total')];
      const net = totals.find(node => node.textContent === '净金产').nextElementSibling.textContent;
      const tribute = [...tip.querySelectorAll('.bd-row')]
        .find(row => /贡金收入|附庸纳贡/.test(row.querySelector('.bd-label')?.textContent || ''))
        ?.querySelector('.bd-val').textContent ?? null;
      return { net, tribute };
    };
    const cardValue = () =>
      document.querySelector('.fc.shu .fc-netitem [onclick*=gold]').textContent;
    const taxes = () => ['low', 'norm', 'heavy'].map(taxId => {
      document.querySelector(`#taxRow [onclick="setTax('${taxId}')"]`).click();
      const card = cardValue();
      const details = breakdown('shu');
      const payer = breakdown('nanman');
      const before = fac.res.gold;
      processFacEconomy();
      const paid = G.factions.nanman._tributePaid;
      processUnitSalary();
      return { taxId, card, details, payer, paid, actual: fac.res.gold - before };
    });
    const attached = taxes();
    playerReleaseVassal('shu', 'nanman');
    const releasedCard = cardValue();
    return { attached, neutral: taxes(), releasedCard };
  });
  console.log('#29', outcomes);
  const cases = [
    [outcomes.attached, 1, [-4, 119, 290], ['-4/旬', '+119/旬', '+290/旬']],
    [outcomes.neutral, 0, [-5, 118, 289], ['-5/旬', '+118/旬', '+289/旬']],
  ];
  for (const [outcome, tribute, actual, totals] of cases) {
    assert.deepEqual(outcome.map(row => row.actual), actual);
    assert.deepEqual(outcome.map(row => row.card), totals);
    assert.deepEqual(outcome.map(row => row.details.net), totals);
    assert.ok(outcome.every(row => row.paid === tribute &&
      row.details.tribute === (tribute ? '+1/旬' : null) &&
      row.payer.tribute === (tribute ? '-1/旬' : null)));
  }
  assert.equal(outcomes.releasedCard, '+289/旬');
}

async function checkUnitSupply(page) {
  const outcome = await page.evaluate(() => {
    startAs('caocao', '190');
    const city = G.cities.chenliu;
    const unit = G.units.find(unit => unit.fac === 'caocao');
    const initial = structuredClone(unit);
    const alternate = G.cities.guandu;
    const alternateStock = alternate.storage;
    function reset(stock, status, position = {}) {
      Object.assign(unit, structuredClone(initial), { status }, position);
      G.units = [unit];
      city.storage = stock;
    }
    function settle(stock = city.storage) {
      city.storage = stock;
      processSupplyStatus();
      const covered = isUnitSupplied(unit);
      processUnitFood();
      return [stock - city.storage, unit._noSupplyTurns, getUnitTroops(unit), unit.squads[0].morale, covered];
    }
    reset(100, 'garrison');
    const garrison = settle();
    reset(100, 'march');
    const march = settle();
    reset(1, 'march');
    const empty = Array.from({ length: 7 }, () => settle());
    reset(1, 'march');
    const recovery = [settle(), settle(37)];
    reset(100, 'march', { hq: 2, hr: 9 });
    const outside = Array.from({ length: 7 }, () => settle());
    reset(37, 'march');
    const other = structuredClone(unit);
    G.units.push(other);
    const sharedStock = [settle(), other._noSupplyTurns];
    return { garrison, march, empty, recovery, outside, sharedStock, untouched: alternate.storage === alternateStock };
  });
  console.log('#26', outcome);
  assert.deepEqual(outcome.garrison, [18, 0, 2700, 85, true]);
  assert.deepEqual(outcome.march, [37, 0, 2700, 85, true]);
  assert.deepEqual(outcome.empty.map(row => row.slice(0, 3)), [
    [1, 1, 2700], [0, 2, 2700], [0, 3, 2700], [0, 4, 2430], [0, 5, 2160], [0, 6, 1890], [0, 7, 0],
  ]);
  assert.deepEqual(outcome.recovery, [[1, 1, 2700, 85, true], [37, 0, 2700, 85, true]]);
  assert.deepEqual(outcome.outside.map(row => row.slice(1, 3)), outcome.empty.map(row => row.slice(1, 3)));
  assert.ok(outcome.outside.every(row => row[0] === 0 && row[4] === false));
  assert.deepEqual(outcome.sharedStock, [[37, 0, 2700, 85, true], 1]);
  assert.equal(outcome.untouched, true);
}

async function checkFactionGrain(page) {
  const outcome = await page.evaluate(async () => {
    startAs('caocao', '190');
    if (document.getElementById('tutOverlay')) closeTutorial();
    const cities = Object.values(G.cities).filter(city => city.fac === 'caocao');
    const stock = () => cities.reduce((total, city) => total + city.storage, 0);
    const card = document.querySelector(".fc.caocao [onclick*=\"'food','caocao'\"]").textContent;
    showFacBreakdown(new MouseEvent('click'), 'food', 'caocao');
    const tip = document.getElementById('bdTip');
    const total = [...tip.querySelectorAll('.bd-total')]
      .find(node => node.textContent === '净变化').nextElementSibling.textContent;
    const initial = stock();
    await nextTurn();
    return { card, total, actual: stock() - initial };
  });
  console.log('#27', outcome);
  assert.ok(Math.abs(outcome.actual - 392.6208) < 1e-9, outcome.actual);
  assert.equal(outcome.card, '+392/旬');
  assert.equal(outcome.total, outcome.card);
}

const cases = {
  24: checkMigration, 26: checkUnitSupply, 27: checkFactionGrain, 29: checkGoldTaxes, 30: checkFieldSalary,
  33: checkCityProduction, 60: checkFamineTooltip,
};

async function main() {
  const run = cases[process.argv[2]];
  assert.ok(run, 'Usage: node tests/economy_audit.js <issue>');
  const { browser, page } = await launchGame('economy_audit');
  try {
    await run(page);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
