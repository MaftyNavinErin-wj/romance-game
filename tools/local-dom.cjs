'use strict';
// Run the event audit callbacks against in-memory DOMs. No browser, external resources or child processes.
// The real Chrome path remains the default when invoking each test directly.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM,ResourceLoader,VirtualConsole} = require('jsdom');
const root = path.resolve(__dirname,'..');
class FilesOnly extends ResourceLoader {
  constructor(sources){
    super();
    this.sources=sources;
  }

  fetch(url){
    const u = new URL(url);
    if(u.origin!=='https://romance.invalid' || !/^\/src\/[\w/.-]+\.js$/.test(u.pathname)) return null;
    const key=u.pathname.slice(1);
    return Promise.resolve(this.sources?.get(key) ?? fs.readFileSync(path.join(root,key)));
  }
}
const templateEvents=process.argv.includes('--template-events');
async function isolated(name,hooks={}){
  const errors=[];
  const console = new VirtualConsole();
  console.on('jsdomError',e=>errors.push(e.detail?.stack||e.stack));
  console.on('error',(...args)=>errors.push(args.join(' ')));
  let html=fs.readFileSync(path.join(root,'project_romance_v181.html'),'utf8');
  if(hooks.bootstrap) html=html.replace(/<script\b/i,match=>'<script>'+hooks.bootstrap+'</script>'+match);
  const dom = new JSDOM(html,{
    url:'https://romance.invalid/',resources:new FilesOnly(hooks.sources),virtualConsole:console,
    pretendToBeVisual:true,runScripts:'dangerously',
    beforeParse(w){
      w.__SMOKE_TEST__=true;
      w.structuredClone=structuredClone;
      // jsdom leaves onclick null when adopting a node from an inert template document.
      // Optional compatibility check only. Re-apply the identical attribute after adoption.
      if(hooks.templateEvents ?? templateEvents){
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
    let defaultTimeout=5000;
    const shown=el=>{
      if(!el) return false;
      for(;el;el=el.parentElement){
        const style=w.getComputedStyle(el);
        if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse') return false;
      }
      return true;
    };
    const select=(scope,selector)=>{
      const visible=selector.endsWith(':visible');
      const css=visible?selector.slice(0,-':visible'.length):selector;
      // The selector engine drops attribute-prefix matches ending in a single quote.
      const prefix=css.match(/^\[([\w-]+)\^="([^"\\]*')"\]$/);
      const elements=prefix
        ? [...scope.querySelectorAll('['+prefix[1]+']')].filter(el=>el.getAttribute(prefix[1]).startsWith(prefix[2]))
        : [...scope.querySelectorAll(css)];
      return visible?elements.filter(shown):elements;
    };
    const locate=query=>{
      const element=()=>query()[0];
      const get=()=>{const el=element();assert.ok(el,'missing DOM control');return el;};
      const nth=index=>locate(()=>{
        const el=query().at(index);
        return el?[el]:[];
      });
      return {
        async evaluate(fn,arg){return fn(get(),arg);},
        async fill(value){
          const el=get();
          assert.ok(!el.disabled && !el.readOnly);
          el.value=value;
          el.dispatchEvent(new w.Event('input',{bubbles:true}));
        },
        async elementHandle(){
          const bound=get();
          return {async evaluate(fn,arg){return fn(bound,arg);}};
        },
        first:()=>nth(0),
        last:()=>nth(-1),
        nth,
        locator:selector=>locate(()=>query().flatMap(el=>select(el,selector))),
        getByText:(text,{exact}={})=>locate(()=>[...get().querySelectorAll('*')].filter(el=>
          exact ? el.textContent.trim()===text : el.textContent.includes(text))),
        async click(){
          const el=get();
          assert.ok(!el.disabled);
          if(el instanceof w.SVGElement){
            el.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,view:w}));
          } else el.click();
        },
        async check(){const el=get();if(!el.checked)el.click();assert.ok(el.checked);},
        async count(){return query().length;},
        async allTextContents(){return query().map(el=>el.textContent);},
        async inputValue(){return get().value;},
        async isEnabled(){return !(await this.isDisabled());},
        async isDisabled(){
          // The naval choice is attached by the deferred contact dialog.
          const until=Date.now()+defaultTimeout;
          while(!element() && Date.now()<until) await new Promise(r=>setTimeout(r,30));
          return !!get().disabled;
        },
        async isVisible(){return shown(element());},async innerText(){return get().textContent;},
        async waitFor({state='visible',timeout=defaultTimeout}={}){
          const until=Date.now()+timeout;
          while(!(state==='detached'?!element():state==='hidden'?!shown(element()):shown(element()))){
            if(Date.now()>until) throw Error('Timed out waiting for '+state);
            await new Promise(r=>setTimeout(r,30));
          }
        }
      };
    };
    const page={
      locator:selector=>locate(()=>select(w.document,selector)),
      waitForSelector:(selector,options)=>page.locator(selector).waitFor(options),
      setDefaultTimeout(ms){defaultTimeout=ms;},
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
    const browser={async close(){
      try{await hooks.capture?.(w);}
      finally{w.close();}
      assert.deepEqual(errors,hooks.expectedErrors ?? []);
    }};
    return {page,browser,consoleCollector:{issues:errors,assertClean:()=>assert.deepEqual(errors,[])}};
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
module.exports={isolated};
if(require.main===module) main().catch(e=>{console.error(e);process.exitCode=1;});
