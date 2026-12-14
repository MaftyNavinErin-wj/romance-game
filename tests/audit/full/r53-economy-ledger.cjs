'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, near, fail } = require('../economy-case.cjs');

function click(document, selector) {
  const element = document.querySelector(selector);
  assert.ok(element, 'Missing player control: ' + selector);
  element.click();
  return element;
}

function breakdown(document, type, cityId) {
  click(document, '#rightContent [onclick="showBreakdown(event,\'' + type + '\',\'' + cityId + '\')"]');
  const panel = document.querySelector('#bdTip');
  assert.notEqual(panel.style.display, 'none');
  return Object.fromEntries([...panel.querySelectorAll('.bd-row')]
    .filter(line => line.children.length === 2)
    .map(line => [...line.children].map(cell => cell.textContent.trim())));
}

function value(text, label) {
  const digits = text?.match(/[+-]?\d[\d,]*/);
  assert.ok(digits, 'Missing numeric line: ' + label);
  return Number(digits[0].replaceAll(',', ''));
}

async function main() {
  await runEconomyCase(async (w, g) => {
    const document = w.document;
    const cases = ['xiangyang', 'chengdu'].map(cityId => {
      if (g.selCity) click(document, '#rightContent [onclick*="G.selCity=null"]');
      click(document, '#rightContent [onclick="selCity(\'' + cityId + '\')"]');
      const card = [...document.querySelectorAll('#rightContent .ri')].find(el =>
        el.getAttribute('onclick')?.includes("'food'")).querySelector('.ri-v');
      const production = breakdown(document, 'food', cityId);
      const storage = breakdown(document, 'storage', cityId);
      const city = g.cities[cityId];
      const forecast = w.getCityFoodSettlement(city);
      assert.equal(value(card.textContent,'food card'), forecast.production, city.id+' food card');
      return { city, production, storage, forecast, before: city.storage,
        expectedNet: Math.floor(w.getCityFoodNet(city)), actual: null };
    });

    const processCityFood = w.processCityFood;
    w.processCityFood = city => {
      const before = city.storage;
      const deficit = processCityFood(city);
      const tracked = cases.find(item => item.city === city);
      if (tracked) tracked.actual = { before, after: city.storage };
      return deficit;
    };
    const turn = g.turn;
    const nextTurn = w.nextTurn;
    let pendingTurn;
    w.nextTurn = () => {
      pendingTurn = nextTurn();
      return pendingTurn;
    };
    click(document, '#btnTurn');
    assert.ok(pendingTurn);
    await pendingTurn;
    assert.equal(g.turn, turn + 1);

    for (const { city, production, storage, forecast, before, expectedNet, actual } of cases) {
      assert.ok(actual, city.id + ' participated in city food settlement');
      assert.equal(actual.before, before);
      near(actual.after, forecast.storage, city.id + ' city-stage grain');
      const actualDelta = actual.after - actual.before;
      assert.equal(value(storage['净变化/旬'], '净变化/旬'), expectedNet);
      assert.equal(value(production['本旬产粮'], '本旬产粮'), forecast.production);
      console.log(JSON.stringify({
        city: city.id,
        production: storage['产粮'],
        productionBreakdown: production['本旬产粮'],
        productionMinusConsumption: storage['净变化/旬'],
        projectedStockChange: storage['预计存粮变化'],
        stockBefore: actual.before,
        stockAfterCitySettlement: actual.after,
        actualStockChange: Number(actualDelta.toFixed(6)),
        stockAtTurnEnd: city.storage,
      }));
      assert.equal(value(storage['产粮'], '产粮'), forecast.production, city.id + ' storage production');
      assert.equal(value(storage['预计存粮变化'], '预计存粮变化'), Math.round(actualDelta), city.id);
      const spoilage = Object.entries(storage).find(([key])=>key.startsWith('腐损'))[1];
      assert.equal(value(spoilage.split('≈')[1], '腐损'), Math.round(forecast.spoilage));
    }

    assert.ok(cases[0].expectedNet > 0 && cases[0].forecast.storage < cases[0].before,
      'Xiangyang draws down stock even with production above consumption');
    assert.ok(cases[1].expectedNet > 0 && cases[1].forecast.storage > cases[1].before,
      'Chengdu stock still grows after spoilage');
  });
}

if (require.main === module) main().catch(fail);
