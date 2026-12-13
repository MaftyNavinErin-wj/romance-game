'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-ethos-thresholds');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(()=>{
      const values=[-100,-70,-69,-40,-39,-15,-14,0,14,15,39,40,69,70,100];
      return ETHOS_DIMS.map(dim=>values.map(v=>_ethosTierLabel(v,dim)));
    });
    const names=[
      '汉贼不两立 矢志兴汉 心系汉室 天命有归 代汉自立 改朝换代',
      '君弱臣强 与士共治 兼听则明 乾纲独断 大权在握 唯我独尊',
      '圣主明君 仁德布四方 爱民如子 严刑峻法 苛政猛于虎 残暴不仁',
      '刀枪入库 偃武修文 以德服人 厉兵秣马 穷兵黩武 嗜杀成性',
      '闭关锁国 韬光养晦 固守疆土 开疆拓土 鲸吞蚕食 席卷天下'
    ];
    assert.deepEqual(data,names.map(row=>{
      const [a,b,c,d,e,f]=row.split(' ');
      return [a,a,b,b,c,c,'不偏不倚','不偏不倚','不偏不倚',d,d,e,e,f,f];
    }));
    console.log('PASS r28-ethos-thresholds');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
