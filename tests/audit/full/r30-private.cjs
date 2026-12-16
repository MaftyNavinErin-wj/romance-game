'use strict';
// White-box only. Stop in the original closures, with real arguments, and
// invoke dormant locals in that frame. No game source substitution or exports.
const assert = require('node:assert/strict');
const {launchGame,start214ShuDirect} = require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r30-private');
  try {
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await start214ShuDirect(page);
    const cdp=await page.context().newCDPSession(page);
    const scripts=new Map(), probes=new Map(), seen=[];
    cdp.on('Debugger.scriptParsed',s=>scripts.set(s.url.split('/').pop().split('?')[0],s.scriptId));
    await cdp.send('Debugger.enable');
    async function install(file,outer,marker,expression){
      const scriptId=scripts.get(file);
      assert.ok(scriptId,file);
      const {scriptSource:src}=await cdp.send('Debugger.getScriptSource',{scriptId});
      const start=src.indexOf('function '+outer+'(');
      const pos=src.indexOf(marker,start);
      assert.ok(start>=0 && pos>start,outer+' '+marker);
      const lineNumber=src.slice(0,pos).split('\n').length-1;
      const {breakpointId}=await cdp.send('Debugger.setBreakpoint',{location:{scriptId,lineNumber,columnNumber:0}});
      probes.set(breakpointId,{outer,expression});
    }
    cdp.on('Debugger.paused',async({callFrames,hitBreakpoints})=>{
      try {
        const frame=callFrames[0], probe=probes.get(hitBreakpoints[0]);
        assert.equal(frame.functionName,probe.outer);
        const result=await cdp.send('Debugger.evaluateOnCallFrame',{
          callFrameId:frame.callFrameId,expression:probe.expression,returnByValue:true
        });
        if(result.exceptionDetails)throw new Error(result.result.description);
        assert.equal(result.result.value,true,probe.outer);
        seen.push(probe.outer);
      } catch(e){errors.push(String(e));} finally {await cdp.send('Debugger.resume');}
    });
    await install('military.js','resolveBattle','const atkTroops = attackers.reduce',
      'calcCP([],defenders)===0 && calcCP(attackers,defenders)>0 && calcCP(attackers,defenders)===calcUnitATK(attackers[0],defenders,ter)+calcUnitATK(attackers[1],defenders,ter)');
    await install('battle_modals.js','_showCampBattleConfirm',"document.getElementById('bcLocation')",
      'facName("shu")===getFactionDef("shu").name && facName("__missing__")==="__missing__"');
    await install('battle_anim.js','_playBattleCollisionAnim','const makePhantom =',
      'facCol("shu")===getFactionDef("shu").color && facCol("__missing__")==="#888" && !!unitsLayer && _registerUnitAnim(attackers[0],atkAnchor,mx,my,200,"linear")===undefined && _animatedUnitEls.length===0');
    const check=await page.evaluate(async()=>{
      const a=G.units.filter(u=>u.fac==='shu').slice(0,2), d=G.units.filter(u=>u.fac==='wei').slice(0,1);
      if(a.length!==2||!d.length) throw new Error('214 roster changed');
      const report=resolveBattle(structuredClone(a),structuredClone(d),'plain');
      await _playBattleCollisionAnim(a,d,{...report,type:'battle'});
      _currentBattleConfirm={playerSide:a,enemySide:d,attackers:a,defenders:d,isPlayerAttacker:true};
      _showCampBattleConfirm(a,d,'白盒');
      return [document.getElementById('bcLocation').textContent,_battleAnimating,document.querySelectorAll('.battle-anim-layer').length];
    });
    await cdp.detach();
    assert.deepEqual(errors,[]);
    assert.deepEqual(seen,['resolveBattle','_playBattleCollisionAnim','_showCampBattleConfirm']);
    assert.deepEqual(check,['【白盒】营寨战',false,0]);
    console.log('PASS r30-private (debugger only)',seen);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
