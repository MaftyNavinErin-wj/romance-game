'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

async function run(launch) {
  for (const [kind, enemyChallenged] of [
    ['camp', true], ['siege', true], ['siege', false], ['field', false], ['ai-field', false],
  ]) {
    const label = `${kind}-${enemyChallenged ? 'defender' : 'attacker'}`;
    await battleCase(`r130-duels-${label}`, async page => {
      const before = await page.evaluate(({ kind, enemyChallenged }) => {
        const { army, stage, roll, field, at } = battleFixture;
        const city = G.cities.shangyong;
        const gate = cityToGrid(city.id);
        const ownNames = ['曹仁', '张辽'];
        const enemyNames = ['张苞', '赵云'];
        const squads = (names, challenging) => names.map((genName, index) => ({
          genName, troops: 2200, maxTroops: 2200, type: 'heavy',
          morale: (challenging ? [90, 98] : [80, 12])[index],
        }));
        const siege = kind === 'siege';
        const camp = kind === 'camp';
        const ownPos = siege ? hexNeighbors(gate.hq, gate.hr).find(({ col, row }) =>
          !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy') < 99) : field;
        const own = army('wei', ownNames[0], 4400, {
          pos: ownPos, squads: squads(ownNames, !enemyChallenged),
          status: siege ? 'siege' : 'halt', siegeTarget: siege ? city.id : null,
        });
        const enemy = army('shu', enemyNames[0], 4400, {
          pos: siege ? { col: gate.hq, row: gate.hr } : hexNeighbors(...at(field))[0],
          status: siege ? 'garrison' : camp ? 'camp' : 'halt', squads: squads(enemyNames, enemyChallenged),
        });
        G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
        if (siege) city.garrison = 50;
        if (kind === 'ai-field') G.playerFac = 'wu';
        stage(own, enemy);

        // Read morale at the actual combat entry, before combat changes it again.
        const morale = () => [own, enemy].map(unit => unit.squads.map(squad => squad.morale));
        const entries = [];
        const observe = resolve => (...args) => {
          entries.push(morale());
          return resolve(...args);
        };
        resolveCampBattle = observe(resolveCampBattle);
        resolveSiegeBattle = observe(resolveSiegeBattle);
        _resolveBattleEngagement = observe(_resolveBattleEngagement);
        _playCampBattleAnim = _playSiegeBattleAnim = _playBattleCollisionAnim = async () => {};
        window.r130DuelEntries = entries;

        const candidates = [own, enemy].map(unit => getDuelCandidates([unit]).map(({ name, war }) => ({ name, war })));
        const initialMorale = morale();
        if (kind === 'ai-field') {
          roll(.001, .99);
          if (!aiInitiateBattle(own, enemy)) throw Error('AI battle contact failed');
        } else {
          roll(enemyChallenged ? .001 : .99);
          if (siege) launchSiegeAttack(own.id);
          else if (!aiInitiateBattle(own, enemy)) throw Error('Battle contact failed');
          roll(.99);
        }
        return { candidates, initialMorale, aiChallenger: _currentBattleConfirm?._aiPreDuel?.challengerName ?? null };
      }, { kind, enemyChallenged });

      for (const side of before.candidates) {
        assert.equal(side.length, 2);
        assert.ok(side[0].war < side[1].war, JSON.stringify(side));
      }
      const [own, enemy] = before.candidates;
      const challenger = enemyChallenged ? enemy[1] : own[1];
      const refuser = enemyChallenged ? own[1] : enemy[1];
      assert.equal(before.aiChallenger, enemyChallenged ? challenger.name : null);
      if (kind !== 'ai-field') {
        await page.locator('#battleConfirmModal').waitFor();
        if (!enemyChallenged) await page.locator(`[id="duelBtn_${challenger.name}"]`).click();
        await page.locator('#bcBtnFight').click();
        await page.locator('#battleConfirmModal').waitFor({ state: 'hidden' });
      }

      const result = await page.evaluate(() => {
        const report = _currentBattleReport ?? _battleReports[0];
        return {
          entries: window.r130DuelEntries, duel: report?.activeDuel, type: report?.type,
          pending: !!_currentBattleConfirm, selection: _duelChallenger,
        };
      });
      assert.equal(result.type, kind.endsWith('field') ? 'battle' : kind);
      assert.equal(result.pending, false);
      assert.equal(result.selection, null);
      assert.deepEqual(result.duel, {
        accepted: false, challengerName: challenger.name, refuserName: refuser.name, refuserWar: refuser.war,
        ...(enemyChallenged ? { aiWasChallenger: true } : {}),
      });
      assert.deepEqual(before.initialMorale, enemyChallenged ? [[80, 12], [90, 98]] : [[90, 98], [80, 12]]);
      assert.deepEqual(result.entries, [enemyChallenged ? [[75, 10], [95, 100]] : [[95, 100], [75, 10]]]);
    })(launch);
  }
}

module.exports = { run };
