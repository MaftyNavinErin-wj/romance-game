'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r57-turn-contract', async page => {
  const data = await page.evaluate(async () => {
    const { army, stage, roll, at } = battleFixture;
    const city = G.cities.shangyong;
    const { q: col, r: row } = CITY_MAP[city.id];
    const land = p => !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) &&
      getHexMoveCost(...at(p),'heavy') < 999;
    const front = hexNeighbors(col,row).find(land);
    const guard = army('wei','张辽',5000,{ pos:{col,row}, status:'garrison' });
    const lead = army('shu','赵云',6000,{ pos:front });
    city.fac = 'wei';
    city.garrison = 1000;
    stage(guard,lead);
    roll(0.99);
    const start = G.turn;
    const held = [];
    const hold = async name => {
      const before = [G.turn, G.factions.wei.res.gold, guard._apRemaining, getUnitTroops(guard)];
      await nextTurn();
      const after = [G.turn, G.factions.wei.res.gold, guard._apRemaining, getUnitTroops(guard)];
      if (JSON.stringify(before) !== JSON.stringify(after)) throw Error(name + ' incorrectly advanced');
      held.push(name);
    };
    _marchAnimating = true;
    await hold('animating');
    _marchAnimating = false;
    G._eventQueue = [_makeRiotNotice('wei', city)];
    await hold('queued event');
    if (G._pendingEvent?.def.id !== '_c4_riot') throw Error('notice lost');
    await hold('open event');
    _clearPendingEvent();
    _activePeaceOffer = { fid:'shu' };
    await hold('peace');
    _activePeaceOffer = null;

    // A genuine queued city contact. The lead leaves while another decision is pending.
    _fastForward = true;
    if (!aiInitiateBattle(lead)) throw Error('missing contact');
    _fastForward = false;
    await hold('queued battle');
    [lead.hq,lead.hr] = [CITY_MAP.chengdu.q,CITY_MAP.chengdu.r];
    _showNextBattleConfirm();
    const expired = () => !_pendingBattleConfirms.length && !_currentBattleConfirm && !_battleReports.length;
    if (!expired()) throw Error('departed leader still besieged city');

    G._pendingSiegeAftermath = [city.id];
    await hold('aftermath');
    const pacify = document.querySelector('button[onclick*="_onSiegeAftermath"][onclick*="pacify"]');
    if (!pacify) throw Error('missing disposition');
    pacify.click();
    if (G._pendingSiegeAftermath !== null) throw Error('choice not consumed');

    city.fac = 'shu';
    Object.assign(guard, { hq:front.col, hr:front.row, status:'siege', siegeTarget:city.id });
    queueSiegeArrival(guard.id,city.id);
    await hold('arrival');
    const modal = document.getElementById('siegeArrivalModal');
    if (!modal) throw Error('missing arrival choice');
    await _siegeArrivalChoice('siege',modal);
    if (_pendingSiegeArrival) throw Error('arrival replayed');

    // The selected field target leaves, but an original supporter still touches the attacker.
    const enemy = army('shu','魏延',3000,{ pos:{col,row} });
    const other = army('shu','马超',2000,{ pos:hexNeighbors(...at(front)).find(land) });
    guard.status = 'halt';
    delete guard.siegeTarget;
    stage(guard,enemy,other);
    _checkInstantBattleTrigger(guard,enemy.id);
    if (!_pendingBattleConfirms[0]?.enemySide.includes(other)) throw Error('missing second contact');
    enemy.hq = CITY_MAP.chengdu.q;
    enemy.hr = CITY_MAP.chengdu.r;
    _showNextBattleConfirm();
    if (!expired()) throw Error('target silently replaced');

    // After release, timed effects expire exactly on their own deadlines.
    runAI = async () => {};
    rollEventsV2 = () => {};
    const home = CITY_MAP.xuchang;
    Object.assign(guard,{ hq:home.q,hr:home.r,status:'garrison',
      _scoutBonus:{expiresAt:start+2}, _starvWatch:{targetId:enemy.id,expireTurn:start+3} });
    stage(guard);
    G._factionLoyaltyDecay = { hawk_wei:{ perTurn:-0.3, remaining:2 } };
    G.factions.wei.strategist = '荀彧';
    const rows = [];
    for (let n=1;n<=2;n++) {
      await nextTurn();
      rows.push([G.turn-start,G._factionLoyaltyDecay.hawk_wei?.remaining ?? 0,
        !!guard._scoutBonus,!!guard._starvWatch,G.units.includes(guard),expired()]);
    }
    return {held,rows};
  });
  assert.deepEqual(data.held,['animating','queued event','open event','peace','queued battle','aftermath','arrival']);
  assert.deepEqual(data.rows,[[1,1,true,false,true,true],[2,0,false,false,true,true]]);
});
module.exports = { run };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
