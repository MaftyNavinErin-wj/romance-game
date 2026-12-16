'use strict';
// R18 needs descendant filters, text matches, a sibling axis and blur, absent from local-dom.
// Adapt only these selectors on this isolated page. Tab exercises focus/blur, not keyboard navigation.
const assert=require('node:assert/strict');
const suite=require('../tests/audit/full/r18-formation-and-profile.cjs');
exports.run=launch=>suite.run(async(id,options)=>{
  const env=await launch(id,{...options,templateEvents:true});
  const page=env.page,locate=page.locator.bind(page);
  const doc=await locate('body').evaluate(el=>el.ownerDocument);
  function wrap(base,query){
    const one=()=>{const els=query(doc);assert.equal(els.length,1);return els[0];};
    return {...base,query,
      locator(selector){
        if(selector==='xpath=following-sibling::div[1]')return wrap(null,root=>query(root).flatMap(el=>{
          let sibling=el.nextElementSibling;
          while(sibling&&sibling.tagName!=='DIV')sibling=sibling.nextElementSibling;
          return sibling?[sibling]:[];
        }));
        return wrap(base.locator(selector),root=>query(root).flatMap(el=>[...el.querySelectorAll(selector)]));
      },
      filter({has,hasText}){
        return wrap(null,root=>query(root).filter(el=>has?has.query(el).length:el.textContent.includes(hasText)));
      },
      getByText(text,{exact}={}){
        const matches=el=>text instanceof RegExp?text.test(el.textContent.trim()):
          exact?el.textContent.trim()===text:el.textContent.includes(text);
        return wrap(null,root=>query(root).flatMap(el=>[el,...el.querySelectorAll('*')].filter(e=>
          matches(e)&&![...e.children].some(matches))));
      },
      async getAttribute(name){return one().getAttribute(name);},
      async count(){return query(doc).length;},
      async click(...args){if(base)return base.click(...args);one().click();},
      async allTextContents(){return query(doc).map(el=>el.textContent);},
      async press(key){assert.equal(key,'Tab');const input=one();input.focus();input.blur();}
    };
  }
  page.locator=selector=>selector.endsWith(':visible')?locate(selector):
    wrap(locate(selector),root=>[...root.querySelectorAll(selector)]);
  return env;
});
