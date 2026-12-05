'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function checkDuration(page, scenario, faction, cityId, proposalId) {
  const rows = await page.evaluate(async ({ scenario, faction, cityId, proposalId }) => {
    startAs(faction, scenario);
    if (document.getElementById('tutOverlay')) closeTutorial();
    G.turn = 9;

    const resources = [];
    const productionProposal = COURT_PROPOSALS_CIV.find(proposal => proposal.id === proposalId);
    const instantProposal = COURT_PROPOSALS_CIV.find(proposal => proposal.id === 'recruit');
    const proposals = [productionProposal, instantProposal, COURT_PROPOSALS_MIL[0]].map(proposal => ({
      proposal,
      proposer: G.generals[faction][1],
      postDef: { tier: 1 },
      effectVal: proposal.baseVal,
    }));

    const generateCourt = _generateCourtProposals;
    const selectCourt = _aiCourtSelect;
    const settleFood = processCityFood;
    const settleEconomy = processFacEconomy;
    _generateCourtProposals = fid => fid === faction ? proposals : [];
    _aiCourtSelect = () => [0, 1];
    processCityFood = city => {
      if (productionProposal.buffKey !== 'foodProd' || city.id !== cityId) return settleFood(city);
      const base = calcPostBuffs(faction).foodProd;
      const saved = G.factions[faction]._postBuffs.foodProd;
      G.factions[faction]._postBuffs.foodProd = base;
      const comparison = { ...city };
      settleFood(comparison);
      G.factions[faction]._postBuffs.foodProd = saved;
      const result = settleFood(city);
      resources.push({
        turn: G.turn, buff: saved - base,
        withoutDecree: comparison.storage, withDecree: city.storage,
      });
      return result;
    };
    processFacEconomy = () => {
      if (productionProposal.buffKey !== 'goldProd') return settleEconomy();
      const fac = G.factions[faction];
      const cities = Object.values(G.cities).filter(city => city.fac === faction);
      const netGold = cities.reduce((sum, city) => {
        const { gold } = getCityProd(city);
        return sum + gold - Math.floor(gold * calcCityCorruption(city, cities.length));
      }, 0);
      const tax = TAX.find(item => item.id === (fac.taxId || 'norm'));
      const base = calcPostBuffs(faction).goldProd;
      const goldBefore = fac.res.gold;
      const withoutDecree = Math.floor(Math.floor(netGold * tax.goldM) * (1 + base));
      settleEconomy();
      const withDecree = fac.res.gold - goldBefore + fac._garSalary + fac._postSalary - fac._tradeAgrIncome;
      resources.push({ turn: G.turn, buff: fac._postBuffs.goldProd - base, withoutDecree, withDecree });
    };

    try {
      for (let i = 0; i < 5; i++) {
        await fastForwardTurns(1);
        resources.at(-1).instant = getCourtDecreeBuffs(faction).recruitWild;
      }
    } finally {
      _generateCourtProposals = generateCourt;
      _aiCourtSelect = selectCourt;
      processCityFood = settleFood;
      processFacEconomy = settleEconomy;
    }
    return resources;
  }, { scenario, faction, cityId, proposalId });

  console.log(scenario, faction, proposalId, rows);
  return rows;
}

function assertDuration(rows, productionBuff) {
  assert.deepEqual(rows.map(row => row.turn), [10, 11, 12, 13, 14]);
  assert.deepEqual(rows.map(row => Number(row.buff.toFixed(2))),
    [0, ...Array(3).fill(productionBuff), 0]);
  assert.deepEqual(rows.map(row => row.withDecree > row.withoutDecree), [false, true, true, true, false]);
  assert.deepEqual(rows.map(row => row.instant), [0.25, 0.25, 0.25, 0, 0]);
}

async function main() {
  const { browser, page } = await launchGame('court_production_decrees');
  try {
    const food = await checkDuration(page, '190', 'dongzhuo', 'luoyang', 'farm');
    const gold = await checkDuration(page, '214', 'wei', null, 'trade');
    assertDuration(food, 0.12);
    assertDuration(gold, 0.10);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
