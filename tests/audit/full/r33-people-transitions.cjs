'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r33-people-transitions', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const succession = await page.evaluate(() => {
      const successor = G.generals.shu.find(g => g.name === '赵云');
      const officer = G.generals.shu.find(g => g.name === '诸葛亮');
      const city = Object.values(G.cities).find(c => c.owner === 'shu' || c.fac === 'shu');
      G.generals.shu = [successor, officer];
      successor.cha = 100;
      officer.cha = 1;
      G.factions.shu.strategist = successor.name;
      city.prefect = successor.name;
      G.genLoyalty[officer.name] = G.loyaltyAccum[officer.name] = 7;

      succeedRuler('shu', '刘备');
      return {
        ruler: G.factionRulers.shu,
        role: successor.role,
        loyalty: G.genLoyalty[successor.name],
        accumulated: G.loyaltyAccum[successor.name],
        strategist: G.factions.shu.strategist,
        prefect: city.prefect,
        officerLoyalty: G.genLoyalty[officer.name],
        officerAccumulated: G.loyaltyAccum[officer.name],
      };
    });
    assert.deepEqual(succession, {
      ruler: '赵云', role: 'ruler', loyalty: 100, accumulated: 100,
      strategist: null, prefect: null, officerLoyalty: 0, officerAccumulated: 0,
    });

    await page.reload();
    await start214ShuDirect(page);
    const surrender = await page.evaluate(() => {
      const name = '赵云';
      const officer = G.generals.shu.find(g => g.name === name);
      G.generals.shu = G.generals.shu.filter(g => g.name !== name);
      G.generals.wei.push(officer);
      G.factions.wei.strategist = name;
      G.genOrigFac[name] = 'shu';
      G.genLoyalty[name] = 80;
      G.genMerit[name] = 19;
      G.genFactionMod[name] = -16;
      G.genFactionModLog ??= {};
      G.genFactionModLog[name] = [{ turn: G.turn, delta: -16 }];

      surrenderGen(name, 'shu');
      return {
        source: G.genJoinSource[name],
        rosterCount: G.generals.shu.filter(g => g.name === name).length,
        oldRoster: G.generals.wei.some(g => g.name === name),
        oldStrategist: G.factions.wei.strategist,
        joinedThisTurn: G.genJoinTurn[name] === G.turn,
        modCleared: !Object.hasOwn(G.genFactionMod, name),
        logCleared: !Object.hasOwn(G.genFactionModLog, name),
        merit: G.genMerit[name],
        loyaltyMatchesAccumulator: G.genLoyalty[name] === G.loyaltyAccum[name],
      };
    });
    assert.deepEqual(surrender, {
      source: 'founding',
      rosterCount: 1, oldRoster: false, oldStrategist: null, joinedThisTurn: true,
      modCleared: true, logCleared: true, merit: 9, loyaltyMatchesAccumulator: true,
    });
    consoleCollector.assertClean();
    console.log(JSON.stringify({ succession, surrender }));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
