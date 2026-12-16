'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

async function run(launch) {
  for (const mode of ['instant', 'queued', 'neutral', 'city', 'confirm', 'abort', 'fast']) {
    await battleCase('r128-ambush-' + mode, async page => {
      const setup = await page.evaluate(mode => {
        const { army, at, field, stage, roll } = battleFixture;
        const key = p => hkey(...at(p));
        const distance = (a, b) => hexDist(...at(a), ...at(b));
        const fieldNeighbors = p => hexNeighbors(...at(p)).filter(q => HEX_TERRAIN[key(q)] && !HEX_CITY[key(q)]);
        const journey = [mode === 'city' ? hparse(hkey(CITY_MAP.xuchang.q, CITY_MAP.xuchang.r)) : field];
        const anchor = journey[0];
        while (journey.length < 4) {
          const next = fieldNeighbors(journey.at(-1)).find(p => distance(anchor, p) === journey.length);
          if (!next) throw Error('Need a four-hex corridor');
          journey.push(next);
        }
        if (mode === 'city') journey.reverse();
        const [origin, first, second, destination] = journey;
        const contact = mode === 'city' ? destination : first;
        const flank = fieldNeighbors(contact).find(p => !journey.some(q => key(p) === key(q)) &&
          distance(p, origin) > 1 && distance(p, mode === 'city' ? second : destination) > 1);
        if (!flank) throw Error('Need a flank that the marcher enters after leaving its origin');
        for (const p of journey) {
          for (const q of fieldNeighbors(p)) HEX_TERRAIN[key(q)] = 'impassable';
          HEX_TERRAIN[key(p)] = 'plain';
          HEX_ROAD[key(p)] = true;
        }
        for (const p of journey) HEX_TERRAIN[key(p)] = 'plain';
        HEX_TERRAIN[key(flank)] = 'forest';

        const playerAmbush = ['confirm', 'abort', 'fast'].includes(mode);
        const marchFaction = playerAmbush ? 'shu' : 'wei';
        const ambushFaction = playerAmbush ? 'wei' : 'shu';
        const mover = army(marchFaction, playerAmbush ? '魏延' : '张辽', 6000,
          { pos: origin, type: 'cavalry', _aiRole: 'defend' });
        const decoy = mode === 'city' ? null : army(marchFaction, playerAmbush ? '马谡' : '曹仁', 2000,
          { pos: first, _aiRole: 'defend' });
        const ambusher = army(ambushFaction, playerAmbush ? '夏侯惇' : '法正', 3500,
          { pos: flank, status: 'ambush', _aiRole: 'defend' });
        // Put the stationary army first so a scan cannot accidentally select the marcher by list order.
        stage(...[decoy, ambusher, mover].filter(Boolean));
        const relation = mode === 'neutral' ? 'neutral' : 'enemy';
        G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = relation;
        const fullAP = calcUnitAP(mover);
        const queued = playerAmbush || mode === 'queued';
        mover._apRemaining = mode === 'queued' ? .25 : fullAP;
        const cost = p => getHexMoveCost(...at(p), 'cavalry', false);
        const apAtContact = fullAP - (mode === 'city' ? journey.slice(1) : [first]).reduce((sum, p) => sum + cost(p), 0);
        roll(mode === 'instant' ? .01 : .99);

        runAI = async () => {};
        rollEventsV2 = () => {};
        processReinforcement = () => {};
        _playAmbushBattleAnim = async() => {};
        const battles = [];
        const resolve = resolveAmbush;
        resolveAmbush = (attackers, defenders, ...args) => {
          const [victim] = defenders;
          const position = [victim.hq, victim.hr];
          const ap = victim._apRemaining;
          const report = resolve(attackers, defenders, ...args);
          battles.push({ ambusher: attackers[0].id, victim: victim.id, position, ap, hit: report.ambushHit });
          return report;
        };
        window.ambushState = () => ({
          turn: G.turn,
          position: [mover.hq, mover.hr], ap: mover._apRemaining, status: mover.status, path: mover.hexPath,
          occupants: G.units.filter(u => u.hq === mover.hq && u.hr === mover.hr).map(u => u.id),
          decoy: decoy ? [decoy.hq, decoy.hr, getUnitTroops(decoy)] : null,
          ambusherStatus: ambusher.status,
          confirmedVictim: _currentBattleConfirm?.enemySide[0]?.id ?? null,
          pending: _pendingBattleConfirms.length,
          animations: _pendingBattleAnimations.length,
          battles,
        });
        if (!issueUnitMove(mover, ...at(destination), mode === 'city' ? 'xuchang' : null, false)) {
          throw Error('March order rejected');
        }
        return {
          queued, mover: mover.id, ambusher: ambusher.id, origin: at(origin), contact: at(contact),
          destination: at(destination), decoy: decoy ? [...at(first), getUnitTroops(decoy)] : null,
          path: [first, second, destination], apAtContact,
          apAtDestination: fullAP - journey.slice(1).reduce((sum, p) => sum + cost(p), 0),
        };
      }, mode);
      const state = () => page.evaluate(() => ambushState());
      if (mode === 'fast') {
        await page.evaluate(() => fastForwardTurns(1));
      } else if (setup.queued) {
        const ordered = await state();
        assert.deepEqual([ordered.position, ordered.path, ordered.battles], [setup.origin, setup.path, []]);
        await page.evaluate(() => nextTurn());
      } else {
        await page.waitForFunction(() => !_marchAnimating);
      }

      if (mode === 'confirm' || mode === 'abort') {
        await page.waitForFunction(() => !!_currentBattleConfirm?.ambushBattle);
        const before = await state();
        assert.deepEqual([before.confirmedVictim, before.pending, before.battles], [setup.mover, 0, []]);
        assert.deepEqual([before.position, before.occupants, before.status], [setup.origin, [setup.mover], 'halt']);
        await page.locator(mode === 'confirm' ? '#bcBtnFight' : '#bcBtnRetreat').click();
        await page.waitForFunction(() => !_currentBattleConfirm && !_pendingBattleConfirms.length);
      }

      const after = await state();
      assert.deepEqual([after.turn, after.pending, after.confirmedVictim, after.decoy, after.occupants],
        [setup.queued ? 2 : 1, 0, null, setup.decoy, [setup.mover]]);
      if (mode === 'neutral') {
        assert.deepEqual([after.position, after.ap, after.path, after.battles, after.ambusherStatus],
          [setup.destination, setup.apAtDestination, [], [], 'ambush']);
      } else {
        assert.deepEqual([after.position, after.ap, after.path, after.status, after.ambusherStatus],
          mode === 'city'
            ? [setup.destination, setup.apAtContact, [], 'garrison', 'halt']
            : [setup.origin, setup.apAtContact, setup.path, 'halt', 'halt']);
        assert.deepEqual(after.battles, mode === 'abort' ? [] : [{
          ambusher: setup.ambusher, victim: setup.mover, position: setup.contact,
          ap: setup.apAtContact, hit: mode === 'instant',
        }]);
        if (mode === 'fast') assert.equal(after.animations, 0);
      }
    })(launch);
  }
}

module.exports = { run };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
