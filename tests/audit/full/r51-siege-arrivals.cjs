'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');
const { saveSlot, reopenSlot } = require('../../visual_common');

const run = battleCase('r51-siege-arrivals', async page => {
  const pending = () => page.evaluate(() => _pendingSiegeArrival?.cityId ?? null);
  const choice = '#siegeArrivalModal button';
  const select = async attack => page.locator(choice).nth(attack ? 0 : 1).click({ timeout: 4000 });
  for (const mode of ['both','reverse','same','first-invalid','second-invalid','fight','reload']) {
    const first = mode === 'reverse' ? 'chengdu' : 'shangyong';
    const second = mode === 'reverse' ? 'shangyong' : 'chengdu';
    const setup = await page.evaluate(({mode,first,second}) => {
      const {army,stage,roll,at} = battleFixture;
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      const march = (id,n) => {
        const c = CITY_MAP[id];
        Object.assign(G.cities[id], {fac:'shu',garrison:25000,siegeDecay:0});
        const ring = hexNeighbors(c.q,c.r).filter(p => !isWaterHex(...at(p)) && !HEX_CITY[hkey(...at(p))] &&
          getHexMoveCost(...at(p),'heavy') < 999);
        return army('wei',n?'曹仁':'张辽',3200,{pos:ring[n],status:'march',
          hexPath:[{col:c.q,row:c.r}],movePath:[id],_apSpentThisTurn:false});
      };
      const a = march(first,0), b = march(mode==='same'?first:second,1);
      stage(a,b);
      _fastForward = false;
      roll(0.99);
      _playSiegeBattleAnim = async()=>{};
      showNextBattleReport = ()=>{};
      processUnitMovement();
      processSiegeDecay();
      const states = G.units.map(u=>[u.status,u.siegeTarget,u._siegeTurnCount]);
      if(mode==='first-invalid')cancelSiege(a.id);
      if(mode==='second-invalid')cancelSiege(b.id);
      _checkSiegeArrival();
      return {states,first:_pendingSiegeArrival?.cityId,attacker:a.id};
    },{mode,first,second});
    console.log(mode, JSON.stringify(setup));
    assert.deepEqual(setup.states,[['siege',first,1],['siege',mode==='same'?first:second,1]]);
    assert.equal(setup.first,mode==='first-invalid'?second:first,mode);
    if (mode==='reload') {
      await saveSlot(page,1);
      page = await reopenSlot(page,1);
      await page.locator(choice).first().waitFor();
      assert.equal(await pending(), first);
    }
    const stale = await page.locator(choice).first().elementHandle();
    await select(mode==='fight');
    if (['both','reverse','fight','reload'].includes(mode)) {
      assert.equal(await pending(),second,mode);
      assert.equal(await page.locator(choice).count(),2);
      await stale.evaluate(el=>el.click());
      assert.equal(await pending(),second);
      await select(false);
    }
    assert.equal(await pending(),null);
    assert.equal(await page.locator(choice).count(),0);
    const reports = await page.evaluate(()=>_battleReports.map(r=>[r.type,r._atkUnitIds]));
    assert.deepEqual(reports,mode==='fight'?[['siege',[setup.attacker]]]:[],mode);
  }
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
