import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {STORAGE_KEY,DIAGNOSTIC_KEY} from '../core.js';

// Minimal dashboard integration fixture: simulate Chrome APIs and the two
// injected scan results, without a live Instagram session.
class Node {
  constructor(){this.children=[];this.handlers={};this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.dataset={};this.className='';this.classList={toggle(){},contains:name=>this.className.split(' ').includes(name)};}
  addEventListener(name,cb){this.handlers[name]=cb;}
  setAttribute(){}
  removeAttribute(){}
  replaceChildren(...nodes){this.children=nodes;}
  append(...nodes){this.children.push(...nodes);}
}
test('dashboard automatically finishes both lists and saves/displays partial results',async()=>{
  const html=await readFile(new URL('../dashboard.html',import.meta.url),'utf8');
  const els=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Node()]));
  const doc={getElementById:id=>els.get(id)||null,querySelectorAll:()=>[],createElement:()=>new Node()};
  const data={}, stages=[], old={document:globalThis.document,chrome:globalThis.chrome};
  const followRows=['alice','bob','carl','dina','eve'].map(username=>({username}));
  const diagnostic={owner:'myaccount',kind:'followers',at:'2026-12-20T12:00:00Z',expected:6,collected:['alice','carl'],unverified:[],buttonConflicts:0,endVerified:true};
  const chrome={runtime:{id:'test',onMessage:{addListener(){}}},storage:{local:{
    get:async()=>structuredClone(data),set:async values=>Object.assign(data,structuredClone(values))
  },onChanged:{addListener(){}}},permissions:{request:async()=>true},tabs:{
    create:async()=>({id:1}),get:async()=>({status:'complete',url:'https://www.instagram.com/myaccount/'}),update:async()=>{},remove:async()=>{}
  },scripting:{executeScript:async({args})=>{
    const kind=args[1].kind;stages.push(kind);
    return [{result:kind==='followers'?{ok:true,items:[{username:'alice'},{username:'carl'}],total:2,expected:6,complete:false,diagnostic}:{ok:true,items:followRows,total:5,expected:5,complete:true}}];
  }}};
  Object.assign(globalThis,{document:doc,chrome});
  try{
    await import('../dashboard.js');
    // Allow the initial asynchronous storage read to complete.
    await new Promise(resolve=>setImmediate(resolve));
    els.get('owner').value='myaccount';
    await els.get('scan').handlers.click();
    assert.deepEqual(stages,['followers','following']);
    assert.equal(data[STORAGE_KEY].snapshot,null);
    assert.equal(data[STORAGE_KEY].partialSnapshot.followers.length,2);
    assert.equal(data[STORAGE_KEY].partialSnapshot.following.length,5);
    assert.equal(data[STORAGE_KEY].history.length,0);
    assert.equal(data[DIAGNOSTIC_KEY].expected,6);
    assert.equal(els.get('metric-nonFollowers').textContent,'3');
    assert.equal(els.get('coverage').hidden,false);
    assert.equal(els.get('view-title').textContent,'Possible non-followbacks');
    assert.match(els.get('statusText').textContent,/Scan finished. Using 2 collected followers and 5 collected following/);
    assert.equal(els.get('scan').disabled,false);
  }finally{Object.assign(globalThis,old);}
});
