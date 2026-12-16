'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r29-animation-cleanup');
  try {
    await start214ShuDirect(page);
    const state=await page.evaluate(async()=>{
      const root=document.getElementById('mapRoot'),units=document.getElementById('unitsLayer');
      function layer(name,parent=root){
        const g=document.createElementNS('http://www.w3.org/2000/svg','g');
        g.setAttribute('class',name);parent.appendChild(g);return g;
      }
      // A cancelled sequence can leave a hidden flag and detached battle effects.
      const hidden=layer('test-flag',units),camp=layer('camp-anim-layer'),keep=layer('test-other');
      hidden.style.visibility='hidden';
      _baCore.cleanupAnimLayers(['camp-anim-layer']);
      const clean=[hidden.style.visibility,camp.isConnected,keep.isConnected];
      const duel=layer('duel-prelude-layer'),field=layer('battle-anim-layer');
      const original=window.requestAnimationFrame;
      const errors=[],log=console.error;
      console.error=(...args)=>errors.push(args.join(' '));
      const user=G.units.find(u=>u.fac==='shu'),enemy=G.units.find(u=>u.fac==='wei');
      G.fog.shu[hkey(user.hq,user.hr)]=FOG_VISIBLE;
      // Fail at the renderer boundary after appending a layer. Both finally handlers must unlock.
      const append=root.appendChild;
      const added=[];
      root.appendChild=function(node){
        const result=append.call(this,node);
        if(node.matches('.duel-prelude-layer,.battle-anim-layer')){
          added.push(node.getAttribute('class'));
          throw Error('interrupted rendering');
        }
        return result;
      };
      try{
        await _playDuelPreludeAnim({atkName:'马超',defName:'曹仁',outcome:'draw'},{x:80,y:70},{x:130,y:90});
        await _playBattleCollisionAnim([user],[enemy],{type:'battle',atkWins:true});
      }finally{root.appendChild=append;console.error=log;}
      return [clean,added,errors.filter(e=>e.includes('interrupted rendering')).length,
        duel.isConnected,field.isConnected,root.querySelectorAll('.duel-prelude-layer,.battle-anim-layer').length,
        _battleAnimating,original===window.requestAnimationFrame];
    });
    console.log(state);
    assert.deepEqual(state,[['',false,true],['duel-prelude-layer','battle-anim-layer'],2,false,false,0,false,true]);
    console.log('PASS r29-animation-cleanup');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
