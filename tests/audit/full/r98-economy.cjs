'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r98-economy', async page => {
  const result = await page.evaluate(() => {
    const fid = 'wei';
    const fac = G.factions[fid];
    const cities = Object.values(G.cities);
    const mine = cities.filter(city => city.fac === fid);
    ensureCityNeighbors();
    const frontline = city => G._cityNeighbors[city.id].some(id => G.cities[id].fac !== fid);
    const front = mine.find(frontline);
    const interior = mine.filter(city => !frontline(city));
    const [first, second] = interior;
    for (const city of mine) {
      city.buildQueue = Array.from({length:4}, () => ({id:'farm'}));
    }
    for (const city of [front, first, second]) {
      city.buildings = Object.fromEntries(Object.keys(BLDS).map(id => [id, id === 'clinic' ? 1 : 3]));
      city.buildQueue = [];
    }
    const build = (budget, wood) => {
      Object.assign(fac.res, {gold:3000, wood});
      fac._aiBudget = {build:budget};
      aiDoBuild(fid);
      return [front, first, second].map(city => city.buildQueue.map(q => [q.id,q.targetLevel]))
        .concat([[fac.res.gold, fac.res.wood, fac._aiBudget.build]]);
    };
    const noBudget = build(999,1100);
    const noWood = build(1000,549);
    const budgetRecheck = build(1000,1100);
    first.buildQueue = [];
    const stockRecheck = build(2000,550);
    const completed = first.buildQueue.length ? first : second;
    mine.filter(city => city !== completed).forEach(city => {city.buildQueue = [];});
    const beforeClinic = completed.buildings.clinic;
    for (let i = 0; i < 10; i++) processBuildQueues();
    const construction = [beforeClinic,completed.buildings.clinic,completed.buildQueue.length];

    battleFixture.stage();
    const dest = front;
    dest.garrison = 1000000;
    dest.transferCD = 0;
    const shortfall = -getCityFoodNet(dest);
    const donor = mine.find(city => city !== dest && getCityFoodNet(city) >= 0 && getCityFoodCost(city).total > 0);
    for (const city of mine) {
      if (city !== dest) city.transferCD = 6;
    }
    donor.transferCD = 0;
    donor.storage = 1000000;
    G.transfers = [];
    dest.storage = shortfall * 9;
    aiDoTransfer(fid);
    const nineTurns = [getCityFoodTurns(dest), G.transfers.length,donor.storage];
    dest.storage = 0;
    donor.storage = getCityFoodCost(donor).total * 6;
    aiDoTransfer(fid);
    const donorReserve = [G.transfers.length,donor.storage === getCityFoodCost(donor).total * 6];
    donor.storage = 1000000;
    const dist = cityDist(dest.id,donor.id);
    const rate = dist <= 1 ? .05 : dist <= 2 ? .12 : .20;
    const order = Math.floor((dest.pop*.0004 + dest.garrison*.004) * 8);
    const projected = getGrainShipment(donor,order,Math.ceil(dist * 1.5),rate);
    aiDoTransfer(fid);
    const shipment = [1000000-donor.storage,G.transfers[0]?.amount,donor.transferCD,G.transfers.length];
    for (let i=0; i<projected.effectiveTurns; i++) processTransfers();
    const arrival = [dest.storage,G.transfers.length];
    donor.storage = 37;
    const partial = doTransfer(donor.id,dest.id,100,1,.20,true);
    const partialDebit = [partial,donor.storage,G.transfers[0].amount];
    dest.fac = 'shu';
    processTransfers();
    const lost = [dest.storage,G.transfers.length];
    dest.fac = fid;

    const target = getScenarioFactions().find(id => id !== fid && _getTradeOffers(id).length);
    const offer = _getTradeOffers(target)[0];
    const relation = G.diplo[fid+'-'+target];
    Object.assign(relation,{status:'neutral',rel:29,_actedThisTurn:false});
    G._tradeCD = {};
    const tradeKey = fid+'_'+target;
    const tradeCity = _findTradeCity(target,offer.cityTag);
    const resource = fac.res[offer.res] || 0;
    fac.res.gold = offer.cost;
    diploTrade(target,offer.res);
    const lowRelation = [fac.res.gold,fac.res[offer.res] || 0,relation._actedThisTurn];
    relation.rel = 30;
    fac.res.gold--;
    diploTrade(target,offer.res);
    const lowGold = [fac.res.gold,fac.res[offer.res] || 0,relation._actedThisTurn];
    fac.res.gold++;
    diploTrade(target,offer.res);
    const trade = [fac.res.gold,fac.res[offer.res]-resource,relation.rel,relation._actedThisTurn,
      G._tradeCD[tradeKey]-G.turn,G.scoutReveals.some(r=>r.fid===fid && r.cityId===tradeCity.id)];
    relation._actedThisTurn = false;
    fac.res.gold = offer.cost;
    diploTrade(target,offer.res);
    const cooldown = [fac.res.gold,fac.res[offer.res]-resource];

    const ruler = getFactionRuler(fid);
    delete G.genPost[ruler];
    const rulerTier = getGenLocalBonus(ruler,fid).tier;
    const rulerPresent = G.generals[fid].some(gen=>gen.name===ruler);
    const gentry = G.generals[fid].find(gen=>gen.role !== 'ruler' && GEN_TAGS[gen.name]?.origin === 'gentry');
    first.prefect = gentry.name;
    delete G.genPost[gentry.name];
    G.genJoinSource[gentry.name] = 'capture';
    G.genJoinTurn[gentry.name] = G.turn;
    const local = STATE_TO_GENTRY_FAC[GEN_TAGS[gentry.name].state] === STATE_TO_GENTRY_FAC[CITY_TO_STATE[first.id]];
    const buff = getPrefectBuildBuff(first.id,'market');
    const buildBuff = [buff.bonus, buff.label.endsWith('-10%'), buff.label.includes(local?'+20%':'+15%')];
    const expectedBuff = (local ? .20 : .15) - .10;
    const aftermath = Object.fromEntries(Object.entries(SIEGE_AFTERMATH).map(([choice,opt]) => {
      dest.pop = 100000;
      dest.morale = 60;
      G.reputation[fid] = 50;
      Object.assign(fac.ethos,{military:0,civil:0});
      const gold = fac.res.gold;
      const production = getCityProd(dest).gold;
      G._pendingSiegeAftermath = [dest.id];
      _onSiegeAftermath(dest.id,fid,choice);
      return [choice, {
        actual:[fac.res.gold-gold,dest.pop,dest.morale,G.reputation[fid],fac.ethos.military,fac.ethos.civil],
        expected:[Math.floor(production*opt.goldMult*12),Math.floor(100000*opt.popMult),
          60+opt.moraleMod,50+opt.repCost,opt.ethosShocks.military,opt.ethosShocks.civil],
      }];
    }));
    const candidates = G.generals[fid].filter(gen=>gen.role !== 'ruler');
    const [incumbent, candidate] = candidates;
    mine.forEach(city => {city.prefect = ruler;});
    candidates.forEach(gen => {
      delete G.genPost[gen.name];
      G.genMerit[gen.name] = 0;
    });
    G.genPost[incumbent.name] = CIV_POSTS.tier3[0].name;
    G.genMerit[candidate.name] = CIV_POSTS.tier3[1].merit - 1;
    G.genLoyalty[candidate.name] = 60;
    aiDoAppointments(fid);
    const meritShort = [G.genPost[candidate.name] ?? null,G.genLoyalty[candidate.name]];
    G.genMerit[candidate.name]++;
    aiDoAppointments(fid);
    const appointed = [G.genPost[incumbent.name]===CIV_POSTS.tier3[0].name,
      G.genPost[candidate.name]===CIV_POSTS.tier3[1].name,G.genLoyalty[candidate.name]];
    return {noBudget,noWood,budgetRecheck,stockRecheck,construction,nineTurns,donorReserve,shipment,
      expectedShipment:[order,Math.floor(order*(1-rate)),6,1],arrival,lost,partialDebit,lowRelation,lowGold,
      trade,cooldown,offer,resource,rulerTier,rulerPresent,buildBuff,expectedBuff,aftermath,meritShort,appointed};
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.noBudget,[[],[],[],[3000,1100,999]]);
  assert.deepEqual(result.noWood,[[],[],[],[3000,549,1000]]);
  assert.deepEqual(result.budgetRecheck,[[],[['clinic',2]],[],[2000,550,0]]);
  assert.deepEqual(result.stockRecheck,[[],[['clinic',2]],[],[2000,0,1000]]);
  assert.deepEqual(result.construction,[1,2,0]);
  assert.deepEqual(result.nineTurns,[9,0,1000000]);
  assert.deepEqual(result.donorReserve,[0,true]);
  assert.deepEqual(result.shipment,result.expectedShipment);
  assert.deepEqual(result.arrival,[result.shipment[1],0]);
  assert.deepEqual(result.lost,result.arrival);
  assert.deepEqual(result.partialDebit,[37,0,29]);
  assert.deepEqual(result.lowRelation,[result.offer.cost,result.resource,false]);
  assert.deepEqual(result.lowGold,[result.offer.cost-1,result.resource,false]);
  assert.deepEqual(result.trade,[0,result.offer.qty,32,true,9,true]);
  assert.deepEqual(result.cooldown,[result.offer.cost,result.offer.qty]);
  assert.deepEqual([result.rulerTier,result.rulerPresent],[1,true]);
  assert.deepEqual(result.buildBuff,[result.expectedBuff,true,true]);
  assert.deepEqual(result.meritShort,[null,60]);
  assert.deepEqual(result.appointed,[true,true,68]);
  for (const [choice, {actual,expected}] of Object.entries(result.aftermath)) {
    assert.deepEqual(actual,expected,choice);
  }
});

module.exports = { run };
