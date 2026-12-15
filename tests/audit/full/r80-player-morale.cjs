'use strict';

const assert = require('node:assert/strict');
const { start214ShuDirect } = require('../../visual_common');

async function run(launch) {
  const { browser, page } = await launch('r80-player-morale', { templateEvents: true });
  const action = (scope, handler) => page.locator(scope + ' [onclick="' + handler + '"]:visible').first();
  try {
    await start214ShuDirect(page);
    const flows = {
      recruit: { modal: '#recruitModal', confirm: 'confirmRecruit()' },
      add: { modal: '#addSquadModal', confirm: 'confirmAddSquad()' },
      expand: { modal: '#expandModal', confirm: 'confirmExpand()' },
    };
    const observed = [];
    const amount = 1000;
    for (const [flow, { modal, confirm }] of Object.entries(flows)) {
      for (const morale of [0, 1]) {
        const fixture = await page.evaluate(({ flow, morale, amount }) => {
          const fid = 'shu', cityId = 'chengdu', type = 'light';
          const city = G.cities[cityId], faction = G.factions[fid];
          const stock = { gold: 20000, iron: 20000, wood: 20000, horses: 20000, food: 40000 };
          Object.assign(city, { pop: 100000, popQuality: 80, morale, recruitedThisTurn: false });
          Object.assign(faction.res, stock);
          G.units = G.units.filter(u => u.fac !== fid);
          const army = flow === 'recruit' ? null : createUnit({ fac: fid, spawnCityId: cityId,
            squads: [{ genName: '赵云', type, troops: 1000, maxTroops: 1000, morale: 80 }] });
          if (army) G.units.push(army);
          const general = _getIdleGens(fid).find(g => g.role !== 'ruler' && !getRetainers(g.name) &&
            !_getBilletRetainerType(g.name))?.name;
          if (!general) throw Error('214 Shu has no unassigned general without retainers');
          if (army) {
            G.activeTab = 'mil';
            G.selUnitId = army.id;
            G.selCity = null;
            updateTabs();
            renderAll();
          } else {
            G.selUnitId = null;
            selCity(cityId);
          }
          window.readRecruitMorale = () => ({
            city: { morale: city.morale, quality: city.popQuality, population: city.pop, cooldown: city.recruitedThisTurn },
            army: G.units.filter(u => u.fac === fid).map(u => ({
              setup: u.mobilizingTurns, ap: u._apRemaining,
              squads: u.squads.map(s => [s.genName, s.type, s.troops, s.maxTroops]),
            })),
            stock: Object.fromEntries(Object.keys(stock).map(key => [key, faction.res[key]])),
          });
          return { general, unitId: army?.id, gold: calcRecruitCost(fid, cityId, amount) };
        }, { flow, morale, amount });

        let handler;
        if (flow === 'recruit') handler = "openRecruitModal('chengdu')";
        if (flow === 'add') handler = "openAddSquadModal('" + fixture.unitId + "')";
        if (flow === 'expand') handler = "openExpandModal('" + fixture.unitId + "',0)";
        await action('#rightContent', handler).click();
        await page.locator(modal).waitFor({ state: 'visible' });
        if (flow === 'recruit') {
          await action(modal, "rmPickGen('main','" + fixture.general + "')").click();
          await action(modal, "rmPickType('main','light')").click();
        }
        if (flow === 'add') {
          await action(modal, "asPickGen('" + fixture.general + "')").click();
          await action(modal, "asPickType('light')").click();
        }
        const value = await page.evaluate(({ modal, amount }) => {
          const input = document.querySelector(modal + ' input.rm-num-input');
          input.value = String(amount);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          return input.value;
        }, { modal, amount });
        assert.equal(value, String(amount));

        const before = await page.evaluate(() => window.readRecruitMorale());
        await action(modal, confirm).click();
        await page.locator(modal).waitFor({ state: 'hidden' });
        const after = await page.evaluate(() => window.readRecruitMorale());

        const expectedSquad = (name, troops) => [name, 'light', troops, troops];
        const squads = {
          recruit: [expectedSquad(fixture.general, 1000)],
          add: [expectedSquad('赵云', 1000), expectedSquad(fixture.general, 1000)],
          expand: [expectedSquad('赵云', 2000)],
        };
        assert.deepEqual(after.army, [{ setup: 1, ap: 0, squads: squads[flow] }]);
        const spent = Object.fromEntries(Object.entries(before.stock)
          .map(([key, value]) => [key, value - after.stock[key]]));
        assert.deepEqual(spent, { gold: fixture.gold, iron: 9, wood: 0, horses: 0, food: 0 });
        assert.deepEqual([before.city.morale, before.city.quality, after.city.quality], [morale, 80, 79]);
        assert.equal(after.city.population, before.city.population);
        assert.equal(after.city.cooldown, flow === 'recruit');
        observed.push({ flow, morale: [before.city.morale, after.city.morale], spent });
      }
    }
    console.log(JSON.stringify(observed));
    {
      assert.deepEqual(observed.map(({ flow, morale }) => [flow, ...morale]), [
        ['recruit', 0, 0], ['recruit', 1, 0],
        ['add', 0, 0], ['add', 1, 0],
        ['expand', 0, 0], ['expand', 1, 0],
      ]);
    }
    return observed;
  } finally {
    await browser.close();
  }
}

module.exports = { run };
