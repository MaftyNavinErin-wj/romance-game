'use strict';

// node tools/food-watch.cjs 214 tests/artifacts/replay-214.json
// Audit a smoke run without changing any saved snapshots or any game random draws.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { ResourceLoader } = require('jsdom');
const { bootGame, captureState } = require('../tests/smoke');
const { inspect, checkSave } = require('../tests/stress');

class LocalOnly extends ResourceLoader {
  fetch(url, options) {
    return url.startsWith('file:') ? super.fetch(url,options) : null;
  }
}

async function run(scenario, baseline) {
  const reference = JSON.parse(fs.readFileSync(baseline,'utf8'));
  assert.equal(reference.meta.scenario, scenario);
  const counters = { cities:0, frozen:0, short:0, surplusButDeclining:0, units:0, unmet:0, shared:0 };
  let failure;
  const { window:w, G } = await bootGame(scenario, reference.meta.seed, {
    resources: new LocalOnly(), onError: error => { failure ??= error; },
  });
  try {
    const rates = w.eval('SPOIL_RATES');
    const settle = w.processCityFood;
    const allocate = w.getUnitFoodAllocation;
    const feed = w.processUnitFood;
    const equal = (a,b,label) => assert.ok(Math.abs(a-b)<1e-7, [scenario,G.turn,label,a,b].join(' '));
    let seen, accounts, feedCalls;
    w.processCityFood = function(city) {
      assert.ok(!seen.has(city.id), 'Duplicate city settlement: '+city.id);
      seen.add(city.id);
      const opening = city.storage;
      if(city.fac==='rebel'){
        counters.frozen++;
        const result = settle(city);
        equal(result,0,city.id);
        equal(city.storage,opening,city.id);
        return result;
      }
      counters.cities++;
      let food = w.getCityProd(city).food;
      const bonus = G.factions[city.fac]?._postBuffs?.foodProd;
      if(bonus) food = Math.floor(food * (1+bonus));
      if(w.hasFacGen(city.fac,'蒋琬') && w.genHasOffice('蒋琬',city.fac)) food = Math.floor(food*1.05);
      const cost = city.pop*0.0004 + city.garrison*0.004;
      const balance = opening + food - cost;
      const closing = Math.max(0,balance) * (1-rates[city.buildings.granary || 0]);
      const deficit = Math.min(1,Math.max(0,-balance)/(cost || 1));
      const actual = settle(city);
      equal(city.storage,closing,city.id+' stock');
      equal(actual,deficit,city.id+' shortage');
      if(deficit>0)counters.short++;
      if(food>cost && closing<opening)counters.surplusButDeclining++;
      return actual;
    };
    w.getUnitFoodAllocation = function(unit,...args){
      const entry = allocate(unit,...args);
      if(!accounts)return entry;
      assert.ok(!accounts.units.has(unit.id),'Duplicate ration: '+unit.id);
      accounts.units.add(unit.id);
      counters.units++;
      if(!entry.supplied)counters.unmet++;
      if(!entry.city){
        equal(entry.amount,0,unit.id);
        return entry;
      }
      const city = entry.city;
      assert.equal(city.fac,unit.fac);
      equal(city.storage,accounts.stock.get(city.id),unit.id+' opening');
      const rate = w.getUnitFoodRate(unit);
      const multiplier = 1 + (G.factions[unit.fac]?._postBuffs?.foodCost || 0);
      const demand = Math.floor(w.getUnitTroops(unit)*rate*multiplier);
      equal(entry.amount,Math.min(city.storage,demand),unit.id+' ration');
      if(accounts.drawn.has(city.id))counters.shared++;
      accounts.drawn.add(city.id);
      accounts.stock.set(city.id,city.storage-entry.amount);
      return entry;
    };
    w.processUnitFood = function(){
      assert.equal(++feedCalls,1,'Duplicate army settlement');
      const ids = G.units.filter(u=>u.fac!=='rebel').map(u=>u.id);
      const stock = new Map(Object.values(G.cities).map(c=>[c.id,c.storage]));
      accounts = {stock,units:new Set(),drawn:new Set()};
      const result = feed();
      assert.deepEqual([...accounts.units],Array.from(ids));
      for(const c of Object.values(G.cities))equal(c.storage,stock.get(c.id),c.id+' post-rations');
      accounts = null;
      return result;
    };
    for (const [i,snap] of reference.snapshots.entries()) {
      if(i){
        seen = new Set();
        feedCalls = 0;
        const turn = G.turn;
        await w.nextTurn();
        assert.equal(G.turn,turn+1);
        assert.equal(feedCalls,1,'Missing army settlement');
        assert.equal(seen.size,Object.keys(G.cities).length);
      }
      if(failure)throw failure;
      inspect(w,G);
      assert.deepEqual(JSON.parse(JSON.stringify(captureState(G))),snap.state);
    }
    checkSave(w,G);
    if(failure)throw failure;
    console.log(JSON.stringify({scenario,snapshots:reference.snapshots.length,...counters}));
  } finally { w.close(); }
}

run(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
