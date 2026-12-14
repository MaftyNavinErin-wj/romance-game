'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../visual_common');
const { openScenario, stage, snapshot } = require('./full/r42-siege-coastal.cjs');

async function run() {
  const { browser, page } = await launchGame('r42-siege-ai-water', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await openScenario(page, '214');
    await stage(page, 'ai-water-city');
    await page.evaluate(() => {
      const { attacker, defender, city } = window.coastalAudit;
      Object.assign(attacker, { _aiRole: 'attack', _aiTarget: city.id, hexPath: [] });
      attacker.squads[0].troops = attacker.squads[0].maxTroops = 25000;
      const fog = G.fog[attacker.fac];
      fog[hkey(attacker.hq, attacker.hr)] = fog[hkey(defender.hq, defender.hr)] = FOG_VISIBLE;
    });
    const before = await snapshot(page);
    assert.deepEqual(before.units.map(unit => unit.water), [true, false]);
    await page.evaluate(() => {
      const { attacker } = window.coastalAudit;
      aiExecuteOrders(attacker.fac);
      _showNextBattleConfirm();
    });
    const fight = page.getByRole('button', { name: /坚守城池/ });
    if (await fight.isVisible()) {
      await fight.click();
      await page.locator('#battleModal').waitFor();
    }
    const after = await snapshot(page);
    console.log(JSON.stringify({ before, after }));
    assert.equal(after.calls.some(call => call.name === 'resolveSiegeBattle'
      && call.sides[0].every(unit => unit.water)), false, '纯水上部队未登陆时不得直接攻城');
    assert.equal(after.city.owner, before.city.owner);
    assert.equal(after.city.owner,before.city.owner);
    const landing = await page.evaluate(() => {
      const {attacker:a,city} = window.coastalAudit;
      const direct = aiInitiateBattle(a);
      const status=a.status;
      processUnitMovement();
      const result = {direct,status,water:isUnitOnWater(a),ap:a._apRemaining,owner:city.fac,
        adjacent:hexDist(a.hq,a.hr,CITY_MAP[city.id].q,CITY_MAP[city.id].r)===1};
      G.turn++;
      result.landedAttack = aiInitiateBattle(a);
      return result;
    });
    assert.deepEqual(landing,{direct:false,status:'march',water:false,ap:0,owner:before.city.owner,
      adjacent:true,landedAttack:true});
    await page.reload({waitUntil:'domcontentloaded'});
    await openScenario(page,'214');
    await stage(page,'ai-water-city');
    const blocked = await page.evaluate(() => {
      const {attacker:a,defender:d,city} = window.coastalAudit;
      Object.assign(a,{_aiRole:'attack',_aiTarget:city.id,hexPath:[]});
      a.squads[0].troops=a.squads[0].maxTroops=25000;
      G.fog[a.fac][hkey(d.hq,d.hr)]=FOG_VISIBLE;
      for(const p of hexNeighbors(a.hq,a.hr)){
        const k=hkey(p.col,p.row);
        if(!HEX_CITY[k]) HEX_TERRAIN[k]='impassable';
      }
      const first=G.turn;
      for(let i=0;i<9;i++){ G.turn=first+i; aiExecuteOrders(a.fac); }
      const beforeTimeout=[a.status,a._aiTarget,a._aiHaltTurn===first];
      G.turn++;
      aiExecuteOrders(a.fac);
      return [beforeTimeout,a._aiTarget,!!_currentBattleConfirm,window.coastalAudit.calls.length];
    });
    assert.deepEqual(blocked,[['halt','huiji',true],null,false,0]);
    console.log('PASS r42-siege-ai-water');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
