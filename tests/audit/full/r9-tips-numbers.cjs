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
    const unitSnapshot = id => page.evaluate(id => ({
      unit: JSON.stringify(G.units.find(u => u.id === id)),
      treasury: G.factions.shu.res.gold,
    }), id);
    for (const fixture of [
      { name: '正常', gold: 10000, expected: [40, 0] },
      { name: '缺金', gold: 1, expected: [20, 0] },
      { name: '欠饷', gold: 10000, debt: 0.51, expected: [0, 0] },
      { name: '集结', gold: 10000, muster: true, expected: [0, 0] },
      { name: '共享金库', gold: 3, secondMissing: 40, expected: [40, 20] },
      { name: '失去特色兵种绑定城', gold: 10000, elite: true },
    ]) {
      await page.evaluate(({ id, gold, debt, muster, secondMissing, elite }) => {
        const unit = G.units.find(u => u.id === id);
        G.cities.chengdu.storage = 1000000;
        G.factions.shu.res.gold = gold;
        G.factions.shu._salaryDebt = debt ?? 0;
        for (const other of G.units.filter(u => u !== unit && u.fac === 'shu')) {
          for (const squad of other.squads) {
            squad._musterTarget = 0;
            squad.maxTroops = squad.troops;
          }
        }
        const first = unit.squads[0];
        const second = unit.squads[1] || { ...first, genName: '陈到' };
        unit.squads = [first, second];
        Object.assign(first, {
          type: elite ? 'hubao' : 'inf', troops: 1000, maxTroops: elite ? 2000 : 1040,
          _musterTarget: muster ? 1040 : 0, _mustered: 1000,
        });
        Object.assign(second, {
          type: 'inf', troops: 1000, maxTroops: 1000 + (secondMissing ?? 0), _musterTarget: 0,
        });
        renderAll();
      }, { id: unit.id, ...fixture });
      const before = await unitSnapshot(unit.id);
      const button = byHandler("showUnitBreakdown(event,'reinforce','" + unit.id + "')");
      const cardSummary = number(await button.locator('b').innerText());
      await button.click();
      const forecast = (await tip.locator('.bd-row').filter({ hasText: /本旬补员/ })
        .locator('.bd-val').allTextContents()).map(number);
      assert.deepEqual(await unitSnapshot(unit.id), before, fixture.name + ' preview mutated game state');
      const actual = await page.evaluate(id => {
        const squads = G.units.find(u => u.id === id).squads;
        const before = squads.map(squad => squad.troops);
        const gold = G.factions.shu.res.gold;
        processReinforcement();
        return { gains: squads.map((squad, i) => squad.troops - before[i]), spent: gold - G.factions.shu.res.gold };
      }, unit.id);
      assert.deepEqual(forecast, actual.gains, fixture.name);
      assert.equal(cardSummary, actual.gains.reduce((sum, troops) => sum + troops, 0));
      assert.ok(Math.abs(actual.spent - cardSummary * 0.05) < 1e-8);
      if (fixture.expected) assert.deepEqual(actual.gains, fixture.expected, fixture.name);
      if (fixture.elite) {
        assert.equal(await page.evaluate(() => G.cities.chenliu.fac), 'wei');
        const rear = number(await value('后方补员'));
        assert.deepEqual(actual.gains, [rear, 0]);
      }
      results.push({ name: fixture.name, forecast, actual: actual.gains });
      await page.mouse.click(8, 8);
    }
    console.log('Reinforcement forecast versus settlement:', results);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
