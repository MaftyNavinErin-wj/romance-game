'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r146-compat',async page=>{
  await page.evaluate(async()=>{
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const raw=JSON.parse(_serializeG());
    raw.__meta.facIdentity={wu:{type:'warlord',stage:'regional',anchorState:null},unknown:{}};
    const template=COUNTY_DATA.xuchang[0],share=template.popShare;
    try{
      template.popShare+=0.1;
      _deserializeG(JSON.stringify(raw));
      check(getFactionIdentity('wu').stage==='regional','legacy identity restored');
      check(Math.abs(G.cities.xuchang.counties.reduce((s,c)=>s+c.popShare,0)-1)<1e-8,'county normalization');
    }finally{template.popShare=share;}
    const fid=G.playerFac;
    const generals=G.generals[fid].filter(g=>g.role!=='ruler');
    const posts=ALL_POSTS.filter(p=>p.tier<=2);
    const proposals=[COURT_PROPOSALS_CIV[0],...COURT_PROPOSALS_MIL.slice(0,2)].map((proposal,i)=>({
      proposal,proposer:generals[i],postDef:posts[i],factionId:getGenFaction(generals[i].name,fid),effectVal:proposal.baseVal
    }));
    _pendingPeaceOffer={from:'shu',to:fid};
    _pendingVassalOffer={vassal:fid,suzerain:'wu',type:'aiForced'};
    window._pendingCourtCouncil=proposals;
    _checkPendingCourtAfterPopup(0);
    await sleep(560);
    check(document.getElementById('genericModal').dataset.peaceOffer==='shu'&&_pendingVassalOffer,'peace before vassal');
    for(const c of Object.values(G.cities))if(c.fac==='wu')c.fac='shu';
    closeModal();
    await sleep(520);
    check(!_pendingVassalOffer&&!_activeVassalOffer&&!isVassal(fid),'skip unqualified offer');
    check(_activeCourtCouncil?.proposals.length===3&&document.getElementById('_courtBtnOk'),'court resumes after invalid offer');
  });
});
module.exports={run};
