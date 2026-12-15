'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r71-shore-diplomacy', async page => {
  const result = await page.evaluate(async () => {
    const { tile, at, army, stage, roll } = battleFixture;
    const is = (p, terrain) => !HEX_CITY[hkey(...at(p))] && getTerrainAt(...at(p)) === terrain;
    let land, water;
    const origin = tile('plain', p => {
      const ns = hexNeighbors(...at(p));
      land = ns.find(q => is(q,'plain') && (water = ns.find(r => is(r,'water') && hexDist(...at(q),...at(r)) === 1)));
      return !!land;
    });
    _playNavalBattleAnim = _playBattleCollisionAnim = async () => {};
    showNextBattleReport = () => {};
    const pair = (a,b,status,suzerain) => {
      G.diplo[a+'-'+b] = {status,rel:40,suzerain};
      G.diplo[b+'-'+a] = {status,rel:40,suzerain};
    };
    const read = k => G.diplo[k] ? [G.diplo[k].status, G.diplo[k].rel] : null;
    const rows = [];
    for (const fast of [false,true]) for (const wet of [false,true]) {
      for (const defense of [true,false]) for (const missing of [false,true]) {
        // Wu is overlord of one party, never a member of either stack.
        const a = defense ? 'wei' : 'wu', b = defense ? 'wu' : 'shu';
        pair('wei','shu','enemy');
        pair(defense ? 'shu' : 'wei', 'wu', 'vassal', 'wu');
        pair(a,b,'neutral');
        if (missing) delete G.diplo[b+'-'+a];
        const line = [];
        for (let n=0;n<2;n++) {
          const attack = army('wei','张辽',9200,{pos:origin});
          const target = army('shu','赵云',5800,{pos:wet ? water : land});
          const support = army('shu','魏延',3200,{pos:wet ? land : water});
          stage(attack,...(n ? [target,support] : [support,target]));
          _aiBattleProcessedThisTurn.clear();
          roll(.99);
          _fastForward = fast;
          if (!aiInitiateBattle(attack,target)) throw Error('missing coastal engagement');
          if (fast) _showNextBattleConfirm();
          else await confirmBattle(true);
          const r = _battleReports[0];
          line.push([_battleReports.length,r?.type,!!r?.isNaval,r?.defTroops,read(a+'-'+b),read(b+'-'+a)]);
        }
        rows.push({wet,fast,defense,missing,line});
      }
    }
    _fastForward = false;
    // A declaration without a recently broken alliance does not preload faction modifiers.
    delete G.genFactionMod;
    applyWarDeclarationEffects('wei','shu',null);
    const created = Object.keys(G.genFactionMod);
    // A cached supply map can outlive the last friendly city. No foreign grain may be drawn.
    const u = army('wei','曹仁',3100,{pos:{col:CITY_MAP.xuchang.q,row:CITY_MAP.xuchang.r}});
    stage(u);
    _supplyCache = {};
    const first = isUnitSupplied(u);
    for(const c of Object.values(G.cities)) if(c.fac === 'wei') c.fac = 'shu';
    const foreign = G.cities.xuchang.storage;
    const stale = isUnitSupplied(u);
    const alloc = getUnitFoodAllocation(u);
    processUnitFood();
    return {rows, created, supply:[first,stale,alloc.city,alloc.amount,alloc.supplied,u._noSupplyTurns,
      G.cities.xuchang.storage === foreign]};
  });
  assert.equal(result.rows.length,16);
  for(const {wet,fast,defense,missing,line} of result.rows) {
    const expected = ['enemy',25];
    for(const row of line) assert.deepEqual(row,[1,'battle',wet,9000,expected,missing ? null : expected],
      JSON.stringify({wet,fast,defense,missing,line}));
  }
  assert.ok(result.created.length > 0);
  assert.deepEqual(result.supply,[true,true,null,0,false,1,true]);
});
module.exports = { run };
if(require.main===module) run().catch(e=>{console.error(e);process.exitCode=1;});
