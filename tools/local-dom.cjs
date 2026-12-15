'use strict';
// Run the event audit callbacks against in-memory DOMs. No browser, external resources or child processes.
// The real Chrome path remains the default when invoking each test directly.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM,ResourceLoader,VirtualConsole} = require('jsdom');
const root = path.resolve(__dirname,'..');
class FilesOnly extends ResourceLoader {
  fetch(url){
    const u = new URL(url);
    if(u.origin!=='https://romance.invalid' || !/^\/src\/[\w/.-]+\.js$/.test(u.pathname)) return null;
    return Promise.resolve(fs.readFileSync(path.join(root,u.pathname)));
  }
}
const templateEvents=process.argv.includes('--template-events');
async function isolated(){
  const errors=[];
  const console = new VirtualConsole();
  console.on('jsdomError',e=>errors.push(e.detail?.stack||e.stack));
  console.on('error',(...args)=>errors.push(args.join(' ')));
  const dom = new JSDOM(fs.readFileSync(path.join(root,'project_romance_v181.html'),'utf8'),{
    url:'https://romance.invalid/',resources:new FilesOnly(),virtualConsole:console,
    pretendToBeVisual:true,runScripts:'dangerously',
    beforeParse(w){
      w.__SMOKE_TEST__=true;
      w.structuredClone=structuredClone;
      // jsdom leaves onclick null when adopting a node from an inert template document.
      // Optional compatibility check only. Re-apply the identical attribute after adoption.
      if(templateEvents){
        const replace=w.Element.prototype.replaceWith;
        w.Element.prototype.replaceWith=function(...nodes){
          const adopted=nodes.filter(n=>n?.nodeType===1 && n.ownerDocument!==this.ownerDocument);
          const result=replace.apply(this,nodes);
          for(const node of adopted){
            for(const el of [node,...node.querySelectorAll('[onclick]')]){
              if(el.hasAttribute('onclick') && el.onclick===null)
                el.setAttribute('onclick',el.getAttribute('onclick'));
            }
          }
          return result;
        };
      }
      // Same deterministic sequence as tests/visual_common.js.
      let seed=0x5eed1234;
      w.Math.random=()=>{
        seed=(seed+0x6D2B79F5)|0;
        let t=Math.imul(seed^(seed>>>15),1|seed);
        t^=t+Math.imul(t^(t>>>7),61|t);
        return ((t^(t>>>14))>>>0)/4294967296;
      };
      w.XMLHttpRequest=w.WebSocket=w.fetch=undefined;
    }
  });
  const w=dom.window;
  try{
    await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
    // DOM actions only. This does not check layout, hit testing or real animation.
    const locate=(query,index=0)=>{
      const element=()=>query()[index];
      const get=()=>{ const el=element(); assert.ok(el,'missing DOM control'); return el; };
      const shown=()=>{
        let el=element();
        if(!el) return false;
        for(;el;el=el.parentElement){
          const style=w.getComputedStyle(el);
          if(style.display==='none'||style.visibility==='hidden') return false;
        }
        return true;
      };
      return {
        nth:i=>locate(query,i),
        getByText:(text,{exact}={})=>locate(()=>[...get().querySelectorAll('*')].filter(el=>
          exact ? el.textContent.trim()===text : el.textContent.includes(text))),
        async click(){const el=get();assert.ok(!el.disabled);el.click();},
        async check(){const el=get();if(!el.checked)el.click();assert.ok(el.checked);},
        async isEnabled(){return !get().disabled;}, async isDisabled(){return !!get().disabled;},
        async isVisible(){return shown();},async innerText(){return get().textContent;},
        async waitFor({state='visible',timeout=5000}={}){
          const until=Date.now()+timeout;
          while(!(state==='detached'?!element():state==='hidden'?!shown():shown())){
            if(Date.now()>until) throw Error('Timed out waiting for '+state);
            await new Promise(r=>setTimeout(r,30));
          }
        }
      };
    };
    const page={
      locator:selector=>locate(()=>w.document.querySelectorAll(selector)),
      async evaluate(fn,arg){
        const value=await w.eval('('+fn.toString()+')('+(JSON.stringify(arg)??'')+')');
        return value===undefined?value:structuredClone(value);
      },
      async waitForFunction(fn,arg,options){
        const until=Date.now()+(options?.timeout||4000);
        while(!await this.evaluate(fn,arg)){
          if(Date.now()>until) throw Error('Timed out: '+fn+' '+errors.slice(0,2));
          await new Promise(r=>setTimeout(r,30));
        }
      }
    };
    return {page,browser:{close:()=>{w.close();assert.deepEqual(errors,[]);}},consoleCollector:{issues:errors,assertClean:()=>assert.deepEqual(errors,[])}};
  } catch(e){w.close();throw e;}
}
async function main(){
  assert.ok(process.permission && !process.permission.has('child') && !process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('no network')};
  const files=process.argv.slice(2).filter(x=>x!=='--template-events');
  if(process.argv.includes('--template-events')) console.log('jsdom template event compatibility enabled');
  assert.ok(files.length);
  for(const f of files){
    assert.match(f,/^tests\/(audit\/full|artifacts\/accept73)\/[\w-]+\.cjs$/);
    const argv=process.argv;
    process.argv=[process.execPath,path.join(root,f)];
    try{await require(path.join(root,f)).run(isolated);}finally{process.argv=argv;}
    console.log('PASS DOM',f);
  }
}
if(require.main===module) main().catch(e=>{console.error(e);process.exitCode=1;});
