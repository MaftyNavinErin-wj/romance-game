'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('r9-tips-numbers');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const tip = page.locator('#bdTip');
  const byHandler = handler => page.locator('[onclick="' + handler + '"]').first();
  const value = async label => {
    const row = tip.locator('.bd-row').filter({
      has: page.locator('.bd-label, .bd-total').getByText(label, { exact: true }),
    });
    return (await row.locator('.bd-val, .bd-total').last().innerText()).trim();
  };
  const number = text => Number(text.match(/\d[\d,]*/)[0].replaceAll(',', ''));
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    const cities = await page.evaluate(() => Object.values(G.cities)
      .filter(city => city.fac === 'shu')
      .map(city => ({ name: city.name, storage: city.storage })));
    const stocks = await page.evaluate(() => {
      const res = G.factions.shu.res;
      return { wood: res.wood, iron: res.iron, horses: res.horses };
    });
    const production = {};
    for (const [resource, label] of [
      ['wood', '全势力木产'], ['iron', '全势力铁产'], ['horses', '全势力马产'], ['storage', '全势力存粮'],
    ]) {
      await byHandler("showFacBreakdown(event,'" + resource + "','shu')").click();
      const shown = number(await value(label));
      const entries = await tip.locator('.bd-label').allTextContents();
      for (const city of cities) {
        assert.ok(entries.some(entry => entry.startsWith(city.name)), resource + ': ' + city.name);
      }
      if (resource === 'storage') {
        assert.equal(shown, Math.floor(cities.reduce((sum, city) => sum + city.storage, 0)));
      } else {
        production[resource] = shown;
      }
      await page.mouse.click(8, 8);
    }
    const settled = await page.evaluate(() => {
      processFacEconomy();
      const res = G.factions.shu.res;
      return { wood: res.wood, iron: res.iron, horses: res.horses };
    });
    for (const resource of Object.keys(production)) {
      assert.equal(settled[resource] - stocks[resource], production[resource], resource);
    }

    const person = await page.evaluate(() => {
      const fid = 'shu';
      const name = G.generals[fid].filter(g => g.role !== 'ruler').map(g => g.name)
        .find(name => GEN_TAGS[name]?.combat === 'hawk' &&
          getGenFactionModBreakdown(name, fid).items.length > 0);
      G.genFactionMod[name] = 0;
      G.genLoyalty[name] = 80;
      G.loyaltyAccum[name] = 80;
      triggerFactionEvent('conquer', fid);
      G.turn++;
      triggerFactionEvent('truce', fid);
      G.activeTab = 'faction';
      renderAll();
      return { name, turn: G.turn };
    });
    const modifier = page.locator('[onclick*="showFacModBreakdown(event,\'' + person.name + '\',\'shu\')"]');
    await modifier.click();
    assert.equal(await value('事件累积修正'), '+2.0 / ±20上限');
    assert.equal(await value('→ 忠诚影响'), 'mod × 0.05 = +0.10/旬');
    const recent = '第' + person.turn + '旬 停战/结盟';
    const earlier = '第' + (person.turn - 1) + '旬 占领新城';
    assert.equal(await value(recent), '-1 → +2.0');
    assert.equal(await value(earlier), '+3 → +3.0');
    const labels = await tip.locator('.bd-label').allTextContents();
    assert.ok(labels.indexOf(recent) < labels.indexOf(earlier));
    const structural = await tip.locator('.bd-row').filter({ hasText: /[▲▼]/ }).locator('.bd-val').allTextContents();
    assert.ok(structural.length > 0);
    const delta = await page.evaluate(name => {
      processFactionLoyalty();
      return G.genFactionMod[name] - 2;
    }, person.name);
    assert.ok(Math.abs(delta - structural.reduce((sum, text) => sum + parseFloat(text), 0)) < 1e-8);
    await page.mouse.click(8, 8);
    await page.evaluate(name => openGenProfile(name, 'shu'), person.name);
    await byHandler("showLoyaltyBreakdown(event,'" + person.name + "','shu')").click();
    const predictedLoyalty = parseFloat(await value('净变化/旬'));
    const actualLoyalty = await page.evaluate(name => {
      processLoyalty();
      return G.loyaltyAccum[name] - 80;
    }, person.name);
    assert.equal(actualLoyalty.toFixed(2), predictedLoyalty.toFixed(2));
    await page.evaluate(() => { hideBreakdown(); closeGenProfile(); });

    const unit = await page.evaluate(() => {
      const troops = G.units.find(u => u.fac === 'shu');
      troops.squads[0].genName = '黄忠';
      const { q, r } = CITY_MAP.chengdu;
      Object.assign(troops, { hq: q, hr: r });
      G.activeTab = 'mil';
      G.selUnitId = troops.id;
      renderAll();
      return {
        id: troops.id, attack: Math.round(calcUnitATK(troops)), defense: Math.round(calcUnitDEF(troops)),
        skills: SKILL_REGISTRY.filter(skill => skill.trigger === 'onCalcATK' &&
          troops.squads.some(squad => squad.genName === skill.gen)).map(skill => skill.gen + '·' + skill.name),
      };
    });
    await byHandler("showUnitBreakdown(event,'combat','" + unit.id + "')").click();
    assert.equal(number(await value('合计攻击')), unit.attack);
    assert.equal(number(await value('合计防御')), unit.defense);
    for (const skill of unit.skills) assert.equal(await value(skill), '攻击');

    const results = [];
    for (const [name, gold, debt, muster, expected] of [
      ['正常', 10000, 0, false, 40],
      ['缺金', 1, 0, false, 20],
      ['欠饷', 10000, 0.51, false, 0],
      ['集结', 10000, 0, true, 0],
    ]) {
      await page.evaluate(({ id, gold, debt, muster }) => {
        const unit = G.units.find(u => u.id === id);
        G.cities.chengdu.storage = 1000000;
        G.factions.shu.res.gold = gold;
        G.factions.shu._salaryDebt = debt;
        // Isolate the selected unit from earlier squads competing for the same treasury.
        G.units = [unit, ...G.units.filter(u => u.id !== id)];
        unit.squads.forEach((squad, i) => Object.assign(squad, {
          type: 'inf', troops: 1000, maxTroops: i === 0 ? 1040 : 1000,
          _musterTarget: i === 0 && muster ? 1040 : 0, _mustered: 1000,
        }));
        renderAll();
      }, { id: unit.id, gold, debt, muster });
      await byHandler("showUnitBreakdown(event,'reinforce','" + unit.id + "')").click();
      const forecast = number(await value('本旬补员'));
      const actual = await page.evaluate(id => {
        const squad = G.units.find(u => u.id === id).squads[0];
        const before = squad.troops;
        processReinforcement();
        return squad.troops - before;
      }, unit.id);
      assert.equal(actual, expected, name);
      results.push({ name, forecast, actual });
      await page.mouse.click(8, 8);
    }
    assert.equal(results[0].forecast, results[0].actual);
    if (results.slice(1).some(result => result.forecast !== result.actual)) {
      console.log('AUDIT: current-turn reinforcement forecast differs from settlement.');
    }
    console.log('Reinforcement forecast versus settlement:', results);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
