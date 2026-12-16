'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const animation = battleCase('r139-playback-boundaries', async page => {
  const result = await page.evaluate(async () => {
    const { army, field, at, stage, roll } = battleFixture;
    const el = id => document.getElementById(id);
    const player = army('wei', '\u5f20\u8fbd', 9000);
    const enemy = army('shu', '\u9b4f\u5ef6', 4500, { pos: hexNeighbors(...at(field))[0] });
    stage(player, enemy);
    enemy._retreatedThisTurn = true;
    const atk = [player], def = [enemy];
    renderAll();
    const snap = Object.fromEntries([player, enemy].map(u =>
      [u.id, { hq: u.hq, hr: u.hr, troops: getUnitTroops(u) }]));
    G.fog[G.playerFac] = { [hkey(player.hq, player.hr)]: FOG_VISIBLE };

    // Run actual animation callbacks against a virtual clock. jsdom does not
    // validate SVG geometry, paint, CSS transitions or Web Animations.
    const original = [window.setTimeout, window.clearTimeout, window.requestAnimationFrame];
    let now = 0, ticket = 0;
    const tasks = new Map();
    const schedule = (fn, delay = 0, ...args) => {
      tasks.set(++ticket, { fn, at: now + Number(delay), args });
      return ticket;
    };
    window.setTimeout = schedule;
    window.clearTimeout = id => tasks.delete(id);
    window.requestAnimationFrame = fn => schedule(() => fn(now), 32);
    Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
    const layers = new Set(), messages = new Set();
    const collect = () => document.querySelectorAll('g[class$="-anim-layer"], .duel-prelude-layer')
      .forEach(node => layers.add(node.getAttribute('class')));
    const tick = async () => {
      for (let micro = 0; micro < 12; micro++) await Promise.resolve();
      collect();
      document.querySelectorAll('.duel-prelude-layer text').forEach(n=>messages.add(n.textContent));
      const next = [...tasks].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) return;
      const [id, task] = next;
      tasks.delete(id);
      now = task.at;
      task.fn(...task.args);
    };
    const until = async (ready, label) => {
      for (let n = 0; n < 2500 && !ready(); n++) await tick();
      if (!ready()) throw Error('Virtual clock stalled: ' + label);
    };
    const settle = async (promise, label) => {
      let done = false;
      promise.then(() => { done = true; }, error => { done = error; });
      await until(() => done, label);
      if (done !== true) throw done;
    };
    const clean = () => !_battleAnimating &&
      !document.querySelector('g[class$="-anim-layer"], .duel-prelude-layer, #unitsLayer g[style*="visibility: hidden"]');
    const report = { atkWins: true, atkLost: 0, defLost: 180, defFac: 'shu' };
    const city = G.cities.shangyong;
    const positions=[player,enemy].map(u=>hexToPixel(u.hq,u.hr));
    const duel={atkName:'张辽',defName:'魏延',outcome:'atkWin'};
    const clash={...report,type:'battle'};
    const avoid=async promise=>{
      await settle(promise,'skip');
      if(!clean()||layers.size)throw Error('unexpected layer');
    };
    const totals=()=>JSON.stringify([G.units,G.factions.wei.res,_battleReports]);
    const before=totals();
    try{
      const root=el('mapRoot'),units=el('unitsLayer');
      const skip=(a,d)=>_baCore.shouldSkip(a,d,clash,snap);
      if(!skip([],def)||!skip(def,def)||skip(atk,def))throw Error('participant gate');
      _fastForward=true;
      await avoid(_playDuelPreludeAnim(duel,...positions));
      _fastForward=false;
      await avoid(_playDuelPreludeAnim(null,...positions));
      await avoid(_playBattleCollisionAnim([],def,clash));
      await avoid(_playBattleCollisionAnim(atk,def,null));
      await avoid(_playBattleCollisionAnim(atk,def,{...clash,isNaval:true}));
      await avoid(_playBattleCollisionAnim(def,def,clash));
      await avoid(_playCampBattleAnim(clash,atk,def));
      await avoid(_playAmbushBattleAnim(clash,atk,def));
      await avoid(_playSiegeBattleAnim(null,atk,def,snap,city));
      await avoid(_playSiegeBattleAnim(clash,atk,def,snap,null));
      await avoid(_playNavalBattleAnim(clash,atk,def));
      G.fog.wei={};
      if(!skip(atk,def))throw Error('hidden');
      delete G.fog.wei;
      const parent=root.parentNode,next=root.nextSibling;
      root.remove();
      if(!skip(atk,def)||_baCore.ensureAnimLayer('audit'))throw Error('missing map');
      _baCore.cleanupAnimLayers(['audit']);
      await avoid(_playDuelPreludeAnim(duel,...positions));
      await avoid(_playBattleCollisionAnim(atk,def,clash,snap));
      parent.insertBefore(root,next);
      const holder=units.parentNode,sibling=units.nextSibling;
      units.remove();
      await settle(_playBattleCollisionAnim(atk,def,clash,snap),'field without unit layer');
      if(!clean()||!layers.has('battle-anim-layer'))throw Error('field fallback');
      layers.clear();
      // Reconstruct an old report without map coordinates or a field garrison.
      for(const defLost of [0,800]){
        await settle(_playSiegeBattleAnim({...report,type:'siege',defLost},atk,[],snap,
          {id:city.id,name:city.name,fac:'shu',garrison:0}),'old siege');
        if(!clean()||!layers.has('siege-anim-layer'))throw Error('missing siege fallback');
        layers.clear();
      }
      holder.insertBefore(units,sibling);
      for(const [outcome,status,verb] of [['atkWin','dead','张辽 斩敌'],['defWin','dead','魏延 斩敌'],['defWin','wounded','魏延 挫敌']]){
        messages.clear();
        await settle(_playDuelPreludeAnim({...duel,outcome,duelKillResult:{result:status}},...positions),'duel');
        if(!clean()||!messages.has(verb))throw Error('duel '+[...messages].join('|'));
      }
      return before===totals();
    }finally{
      _fastForward=false;
      [window.setTimeout,window.clearTimeout,window.requestAnimationFrame]=original;
      delete performance.now;
    }
  });
  assert(result,'playback changed units, resources or report queue');
});
module.exports={run:animation};
