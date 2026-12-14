'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r31-growth');
  try{
    await start214ShuDirect(page);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const rows=await page.evaluate(async()=>{
      const base=_serializeG();
      const saved={sleep,runAI,rollEventsV2};
      const rows=[];
      try{
        sleep=async()=>{};runAI=async()=>{};rollEventsV2=()=>{};
        // Hold the role and the XP source constant. Vary only ownership of
        // the two techs. No ruler participates and a controlled prisoner queue supplies the transfer.
        for(const home of ['shu','wei']){
          for(const tech of ['none','shu','wei','both','dong']){
            _deserializeG(base);
            const name=home==='wei'?'满宠':'廖化';
            if(tech!=='dong')clearAllPostsByGen('董允');
            if(genHasOffice('董允','shu')!==(tech==='dong'))throw Error('office setup changed');
            if(home==='wei'){
              G.genLoyalty[name]=G.loyaltyAccum[name]=30;
              resolvePrisoners([name],'shu',true);
              showNextPrisonerModal();
              const rand=Math.random;
              try{
                Math.random=()=>0;
                document.querySelector('#prisonerModal button[onclick*="surrender"]').click();
              }finally{Math.random=rand;}
              if(!G.generals.shu.some(g=>g.name===name))throw Error('transfer failed');
            }
            if(!setStrategist('shu',name))throw Error('cannot appoint '+name);
            for(const f of ['shu','wei']){
              const research=G.factions[f]._tech.researched;
              for(const id of ['train1','train4','train6']){
                if(tech==='both'||tech===f)research.add(id);else research.delete(id);
              }
            }
            if(!await saveToSlot(2)||!await loadFromSlot(2))throw Error('slot roundtrip');
            const gen=G.generals.shu.find(g=>g.name===name);
            const key=Object.keys(gen.apt).find(k=>gen.apt[k]!=='S' && TROOP_TYPES[k] && !TROOP_TYPES[k].baseType);
            if(!key)throw Error('no eligible grade '+JSON.stringify(gen.apt));
            const before=G.genMerit[name],pol=G.genStatExp[name]?.pol||0;
            const apt=()=>G.genAptExp[name]?.[key]||0;
            const initial=apt();
            addAptExp(name,key,1);
            const gain=apt()-initial;
            await nextTurn();
            const round=x=>Number(x.toFixed(5));
            rows.push({home,tech,key,role:G.factions.shu.strategist===name,unique:Object.values(G.generals).flat().filter(g=>g.name===name).length,
              merit:round(G.genMerit[name]-before),pol:round(G.genStatExp[name].pol-pol),apt:round(gain)});
          }
        }
        return rows;
      }finally{sleep=saved.sleep;runAI=saved.runAI;rollEventsV2=saved.rollEventsV2;}
    });
    console.log('Growth after slot reload',JSON.stringify(rows));
    for(const r of rows){
      assert.ok(r.role && r.unique===1);
      assert.ok(Math.abs(r.merit-0.3)<0.0001);
      assert.ok(r.pol>0 && r.apt>0);
      // The two factions have identical tech in these controls.
      if(r.tech==='dong'){
        if(r.home==='shu')assert.deepEqual([r.pol,r.apt],[0.36,1]);
      }else if(r.tech==='none'||r.tech==='both'||r.home==='shu'){
        const boosted=r.tech==='shu'||r.tech==='both';
        assert.deepEqual([r.pol,r.apt],boosted?[0.345,1.2]:[0.3,1]);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS r31-growth: role and ownership controls; asymmetric transfer values diagnostic');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
