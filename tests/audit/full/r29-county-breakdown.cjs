'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r29-county-breakdown');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(()=>{
      const main=G.cities.chengdu;
      const template=COUNTY_DATA.chengdu;
      main.counties=[];
      for(const c of template)c.popShare*=2;
      try {processGentry();}finally{for(const c of template)c.popShare/=2;}
      const sum=main.counties.reduce((s,c)=>s+c.popShare,0);
      const candidate=Object.values(G.cities).flatMap(c=>(G.generals[c.fac]||[]).map(g=>[c,g.name]))
        .find(([c,n])=>getGenLocalBonus(n,c.fac)?.tier && getGenHomeCity(n)===c.id && isGenHomeInFac(n,c.fac));
      if(!candidate)throw Error('no office holder in home county');
      const [city,name]=candidate;
      G.playerFac=city.fac;
      const i=city.counties.findIndex(c=>c.name===getGenHomeCounty(name));
      const county=city.counties[Math.max(0,i)];
      county.loyalty=50;
      showCountyTip(new MouseEvent('mousemove',{clientX:480,clientY:380}),city.id,Math.max(0,i));
      const tip=document.getElementById('bdTip');
      const forecast=Number([...tip.querySelectorAll('.bd-total')].at(-1).textContent);
      const included=tip.textContent.includes(name+'·T');
      processGentry();
      return [sum,name,included,forecast,county.loyalty-50];
    });
    console.log(data);
    assert.ok(Math.abs(data[0]-1)<1e-8);
    assert.equal(data[2],true);
    assert.ok(Math.abs(data[3]-data[4])<0.0051);
    console.log('PASS r29-county-breakdown');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
