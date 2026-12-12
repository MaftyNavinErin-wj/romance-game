'use strict';
const assert = require('node:assert/strict');
const {launchGame,start214ShuDirect} = require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r11-ai-diagnostics');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(async()=>{
      function check(ok,label){ if(!ok) throw Error(label); }
      const messages=[], requests=[];
      console.log=console.warn=console.error=(...args)=>messages.push(args.join(' '));
      let answer, status=200;
      window.fetch=async (url,opts)=>{
        requests.push({url,headers:opts.headers,body:JSON.parse(opts.body)});
        if(answer instanceof Error) throw answer;
        return {ok:status===200,status,text:async()=>answer};
      };
      const expect=async (part)=>{
        messages.length=0;
        await pingClaudeAPI();
        check(messages.some(m=>m.includes(part)),part+' '+messages.join('/'));
      };
      const cfg=_claudeAI;
      Object.assign(cfg,{endpoint:'',apiKey:''});
      await expect('未设置 API Key');
      cfg.apiKey='fixture';
      await expect('未设置 API 地址');
      check(!requests.length,'incomplete configuration sent');
      cfg.endpoint='https://fixture.invalid';
      for (const [code,msg] of [[401,'Key无效'],[403,'权限不足'],[404,'地址错误'],[429,'限流'],[500,'错误 500']]){
        status=code; answer='unavailable'; await expect(msg);
      }
      status=200;
      answer='bad'; await expect('非JSON');
      for(const reason of ['Failed to fetch','NetworkError','offline']){
        answer=new Error(reason); await expect(reason==='offline'?reason:'可能原因');
      }
      for(const format of ['openai','anthropic']){
        cfg.apiFormat=format;
        const open=format==='openai';
        answer=JSON.stringify(open?{choices:[{message:{content:'OK'}}]}:{content:[{text:'O'},{},{text:'K'}],usage:{input_tokens:1}});
        await expect('回复: "OK"');
        const r=requests.at(-1);
        check(r.url===cfg.endpoint && r.body.max_tokens===20 && r.body.model===cfg.model,'model');
        check(open?r.headers.Authorization==='Bearer fixture':r.headers['x-api-key']==='fixture','auth');
        check(messages.some(m=>m.includes('满足2城门槛')&&m.includes(getFactionDef('wei').name)),'AI count');
        answer='{}'; await expect('回复: "(空)"');
      }
      for(const fid of getScenarioFactions()) if(fid!==G.playerFac) G.factions[fid]._eliminated=true;
      await expect('不会被调用');
      return {offline:requests.length};
    });
    console.log(data);
    assert.ok(data);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
