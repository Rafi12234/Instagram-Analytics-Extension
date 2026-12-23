import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {STORAGE_KEY,emptyState,commitCollectedScan,categories} from '../core.js';

class Node {
  constructor(tag='div'){this.tag=tag;this.children=[];this.handlers={};this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.dataset={};this.className='';this.classList={toggle(){},contains:name=>this.className.split(' ').includes(name)};}
  addEventListener(name,cb){this.handlers[name]=cb;}
  setAttribute(){}
  removeAttribute(){}
  replaceChildren(...nodes){this.children=nodes;}
  append(...nodes){this.children.push(...nodes);}
}
let serial=0;
async function withBulk({names=['alpha','beta','gamma'],responses={},cancelAt=null,confirmAnswer=true,partial=false,search=''},fn){
  const html=await readFile(new URL('../dashboard.html',import.meta.url),'utf8');
  const els=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Node()]));
  const doc={getElementById:id=>els.get(id)||null,querySelectorAll:()=>[],createElement:tag=>new Node(tag)};
  const initial=commitCollectedScan(emptyState(),{owner:'myaccount',at:'2026-12-20T12:00:00Z',followers:['mutual'],following:['mutual',...names],expected:{followers:partial?5:1,following:names.length+1}});
  const data={[STORAGE_KEY]:initial}, attempts=[], saves=[], prompts=[], navigated=[];
  const chrome={runtime:{id:'test',onMessage:{addListener(){}}},storage:{local:{
    get:async()=>structuredClone(data),set:async values=>{Object.assign(data,structuredClone(values));saves.push(structuredClone(data[STORAGE_KEY]));}
  },onChanged:{addListener(){}}},permissions:{request:async()=>true},tabs:{
    create:async args=>{navigated.push(args.url);return {id:1};},get:async()=>({status:'complete',url:'https://www.instagram.com/myaccount/'}),update:async(id,args)=>{if(args.url)navigated.push(args.url);},remove:async()=>{}
  },scripting:{executeScript:async({args})=>{
    const [command,options]=args;
    if(command==='verifyOwner')return [{result:{ok:true}}];
    assert.equal(command,'unfollowProfile');assert.equal(options.bulk,true);
    attempts.push(options.target);
    if(options.target===cancelAt)els.get('stopBulk').handlers.click();
    return [{result:responses[options.target]||{ok:true}}];
  }}};
  const old={document:globalThis.document,chrome:globalThis.chrome,confirm:globalThis.confirm,setTimeout:globalThis.setTimeout};
  Object.assign(globalThis,{document:doc,chrome,confirm:message=>{prompts.push(message);return confirmAnswer;},setTimeout:(callback,ms)=>old.setTimeout(callback,0)});
  try{
    await import('../dashboard.js?bulk='+serial++);
    await new Promise(resolve=>setImmediate(resolve));
    els.get('search').value=search;
    els.get('search').handlers.input();
    await fn({els,data,attempts,saves,prompts,navigated});
  }finally{Object.assign(globalThis,old);}
}

test('one bulk button operates on all pages regardless of search; records confirmed changes only',async()=>{
  const names=Array.from({length:53},(_,i)=>'person_'+String(i).padStart(2,'0'));
  await withBulk({names,search:'person_00',partial:true,responses:{person_01:{ok:false,skip:true,message:'Follows you'},person_02:{ok:true,alreadyAbsent:true}}},async({els,data,attempts,saves,prompts})=>{
    assert.equal(els.get('unfollowAll').textContent,'Unfollow all (53)');
    assert.equal(els.get('list').children.length,1);
    assert.equal(els.get('list').children[0].children.some(n=>n.tag==='button'),false);
    await els.get('unfollowAll').handlers.click();
    assert.deepEqual(attempts,names);
    assert.match(prompts[0],/incomplete/);
    assert.match(prompts[0],/every page/);
    assert.equal(saves.length,52);
    assert.equal(data[STORAGE_KEY].actions.length,51);
    assert.deepEqual(categories(data[STORAGE_KEY]).nonFollowers.map(x=>x.username),['person_01']);
    assert.equal(els.get('bulk-number').textContent,'53 / 53');
    assert.match(els.get('bulk-summary').textContent,/51 unfollowed · 1 already not following · 1 skipped · 0 remaining/);
    assert.match(els.get('bulk-skipped-names').textContent,/person_01/);
  });
});
test('first unverified or restricted action stops queue, leaving other accounts untouched',async()=>{
  await withBulk({responses:{beta:{ok:false,message:'Instagram restricted the operation'}}},async({els,data,attempts})=>{
    await els.get('unfollowAll').handlers.click();
    assert.deepEqual(attempts,['alpha','beta']);
    assert.deepEqual(data[STORAGE_KEY].actions.map(x=>x.username),['alpha']);
    assert.deepEqual(categories(data[STORAGE_KEY]).nonFollowers.map(x=>x.username),['beta','gamma']);
    assert.match(els.get('statusText').textContent,/restricted/);
    assert.match(els.get('bulk-summary').textContent,/2 remaining/);
  });
});
test('stop during an in-flight action keeps the completed result and starts no next action',async()=>{
  await withBulk({cancelAt:'alpha'},async({els,data,attempts})=>{
    await els.get('unfollowAll').handlers.click();
    assert.deepEqual(attempts,['alpha']);
    assert.deepEqual(data[STORAGE_KEY].actions.map(x=>x.username),['alpha']);
    assert.match(els.get('statusText').textContent,/Stopped at your request/);
    assert.equal(els.get('unfollowAll').disabled,false);
  });
});
test('declining bulk confirmation changes no Instagram relationship',async()=>{
  await withBulk({confirmAnswer:false},async({els,data,attempts,navigated})=>{
    await els.get('unfollowAll').handlers.click();
    assert.deepEqual(attempts,[]);assert.deepEqual(navigated,[]);assert.equal(data[STORAGE_KEY].actions.length,0);
  });
});
