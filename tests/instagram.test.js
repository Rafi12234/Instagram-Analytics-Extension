import test from 'node:test';
import assert from 'node:assert/strict';
import {instagramPage} from '../instagram.js';

// Lightweight DOM fixture for the scanner's selectors. This does not emulate
// Instagram's network, login, React runtime, or an actual browser layout.
class Element {
  constructor(tag,attrs={},value=''){this.tag=tag;this.attrs={...attrs};this.valueText=value;this.children=[];this.parentElement=null;this.style={};this.clientHeight=100;this.scrollHeight=100;this.isConnected=true;}
  get textContent(){return [this.valueText,...this.children.map(e=>e.textContent)].filter(Boolean).join(' ');}
  set textContent(value){this.valueText=String(value);this.children=[];}
  get innerText(){return this.textContent;}
  get title(){return this.getAttribute('title')||'';}
  getAttribute(key){return this.attrs[key]??null;}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this.attrs[k];}
  addEventListener(event,handler){if(event==='click')this.onClick=handler;}
  append(...els){for(const el of els){el.parentElement=this;el.isConnected=true;this.children.push(el);}}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(e=>e!==this);this.isConnected=false;}
  getClientRects(){return this.isConnected?[{}]:[];}
  contains(other){return other===this||this.children.some(e=>e.contains(other));}
  matches(selector){return selector.split(',').some(part=>{
    const match=part.trim().match(/^([a-z0-9-]+)?(?:\[([^\]=* ]+)(?:(\*?=)"([^"]*)"(?: i)?)?\])?$/i);
    if(!match)return false;
    const [,tag,attr,op,val]=match;
    if(tag&&tag!==this.tag)return false;
    if(!attr)return true;
    const a=this.getAttribute(attr);
    if(a===null)return false;
    return !op||(op==='*='?a.toLowerCase().includes(val.toLowerCase()):a===val);
  });}
  querySelectorAll(selector){return this.children.flatMap(c=>[...(c.matches(selector)?[c]:[]),...c.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){for(let e=this;e;e=e.parentElement)if(e.matches(selector))return e;return null;}
  click(){this.onClick?.();}
}
const el=(tag,attrs,text,...children)=>{let e=new Element(tag,attrs,text);e.append(...children);return e;};
function fixture({modern=false,own=true,count=2,kind='followers',delayed=false,displayNames=false,virtualCount=0,reportedCount=null,reverseRecovery=false,staticMismatch=false,blueRow=false,extraSuggestion=false,activeUsername=null,blueFrom=null,targetProfile=false,targetAction='Following',followsYou=false,linkless=false}={}){
  const body=el('body'),doc=el('document',{},'',body);
  doc.body=body;doc.createElement=tag=>el(tag);doc.scrollingElement=body;
  const profile=el(modern?'article':'main'),controls=el(modern?'section':'header');
  body.append(profile);profile.append(controls);
  if(activeUsername)body.append(el('nav',{},'',el('a',{href:'/'+activeUsername+'/'},'Profile')));
  if(targetProfile){
    const action=el('button',{},targetAction);
    controls.append(el('h2',{},'bob'),action);
    if(followsYou)controls.append(el('span',{},'Follows you'));
    action.onClick=()=>{
      const confirmation=el('section',{role:'dialog'},'Unfollow @bob?',el('button',{},'Unfollow'));
      body.append(confirmation);
      confirmation.querySelector('button').onClick=()=>{action.textContent='Follow';confirmation.remove();};
    };
    return doc;
  }
  if(own)controls.append(modern?el('div',{},'',el('span',{},'Edit profile')):el('a',{href:'/accounts/edit/'},'Edit profile'));
  const handles=['alice','bob'];
  if(extraSuggestion)handles.push('suggested_account');
  if(virtualCount)count=virtualCount;
  if(reverseRecovery||staticMismatch)count=3;
  if(reportedCount!==null)count=reportedCount;
  const link=modern?el('div',{role:'button'},'',el('span',{},String(count)),el('span',{},kind)):el('a',{href:'/myaccount/'+kind+'/'},'',el('span',{title:String(count)},String(count)),el('span',{},kind));
  controls.append(link);
  link.onClick=()=>{
    const dialog=el('section',{role:'dialog'},'',el('h2',{},kind));
    if(virtualCount){
      dialog.clientHeight=100;dialog.scrollHeight=virtualCount*20;dialog.overflow='auto';
      let position=0;
      const render=()=>{
        const start=Math.floor(position/20);
        dialog.children=dialog.children.slice(0,1);
        for(let i=start;i<Math.min(virtualCount,start+5);i++){
          const n='acct_'+String(i).padStart(4,'0');
          dialog.append(el('div',{},'',el('a',{href:'/'+n+'/'},n),el('button',{},blueFrom!==null&&i>=blueFrom?'Follow':'Following')));
        }
      };
      Object.defineProperty(dialog,'scrollTop',{get:()=>position,set:value=>{position=value;render();}});
      render();body.append(dialog);return;
    }
    if(reverseRecovery||staticMismatch){
      dialog.clientHeight=100;dialog.scrollHeight=400;dialog.overflow='auto';
      let position=0,added=false;
      Object.defineProperty(dialog,'scrollTop',{get:()=>position,set:value=>{
        if(reverseRecovery&&value<position&&!added){added=true;dialog.append(el('div',{},'',el('a',{href:'/carl/'},'carl'),el('button',{},'Following')));}
        position=value;
      }});
    }
    for(const name of handles){
      const row=el('div',{},'',...(linkless&&name==='bob'?[el('img',{alt:name+"'s profile picture"}),el('span',{},name)]:[el('a',{href:(displayNames?'https://instagram.com/_u/':'/')+name+'/'},'',el('span',{},displayNames?'Different display name':name))]),el('button',{},(blueRow&&name==='bob'||name==='suggested_account')?'Follow':'Following'));
      if(delayed&&name==='bob'){dialog.setAttribute('aria-busy','true');doc.addDelayedRow=()=>{if(!dialog.contains(row)){dialog.append(row);dialog.removeAttribute('aria-busy');}};}else if(name==='suggested_account')dialog.append(el('section',{},'',el('h3',{},'Suggested for you'),row));else dialog.append(row);
      row.querySelector('button').onClick=()=>{
        const confirm=el('div',{role:'dialog'},'Unfollow @'+name+'?',el('button',{},'Unfollow'));
        body.append(confirm);
        confirm.querySelector('button').onClick=()=>{row.querySelector('button').valueText='Follow';confirm.remove();};
      };
    }
    body.append(dialog);
  };
  return doc;
}
async function withDom(options,fn){
  const old={document:globalThis.document,location:globalThis.location,getComputedStyle:globalThis.getComputedStyle,setTimeout:globalThis.setTimeout,chrome:globalThis.chrome,now:Date.now};
  let clock=0;
  globalThis.document=fixture(options);
  globalThis.location=new URL('https://www.instagram.com/'+(options.targetProfile?'bob':'myaccount')+'/');
  globalThis.getComputedStyle=e=>({display:'block',visibility:'visible',overflowY:e.overflow||'visible'});
  globalThis.document.progressMessages=[];
  globalThis.chrome={runtime:{sendMessage:message=>{document.progressMessages.push(message);return Promise.resolve();}}};
  globalThis.setTimeout=(callback,ms)=>{clock+=ms;if(options.delayed&&clock>=300000)document.addDelayedRow?.();if(options.diagnosticAfter&&clock>=options.diagnosticAfter)document.querySelectorAll('button').find(b=>b.textContent==='Save diagnostic'&&!b.disabled)?.click();if(options.cancelAfter&&clock>=options.cancelAfter)document.querySelectorAll('button').find(b=>b.textContent==='Cancel scan')?.click();if(options.restrictAfter&&clock>=options.restrictAfter&&!document.restricted){document.restricted=true;document.body.append(el('div',{role:'alert'},'Try again later'));}callback();return 0;};
  Date.now=()=>clock;
  try{return await fn();}
  finally{Object.assign(globalThis,{document:old.document,location:old.location,getComputedStyle:old.getComputedStyle,setTimeout:old.setTimeout,chrome:old.chrome});Date.now=old.now;}
}
test('scanner handles old link-based Instagram profile controls',()=>withDom({},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'followers'});
  assert.equal(result.ok,true,result.message);assert.deepEqual(result.items.map(x=>x.username),['alice','bob']);
}));
test('scanner accepts a modern layout with no main/header or Edit profile link',()=>withDom({modern:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'followers'});
  assert.equal(result.ok,true,result.message);assert.equal(result.total,2);
}));
test('scanner differentiates an own-profile verification failure',()=>withDom({modern:true,own:false},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'followers'});
  assert.equal(result.ok,false);assert.match(result.message,/own profile/);
}));
test('manual counts cannot override a different exact displayed count',()=>withDom({modern:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'followers',expected:3});
  assert.equal(result.ok,false);assert.match(result.message,/count changed/);
}));
test('individual unfollow still selects only an exact verified row on the modern layout',()=>withDom({modern:true,kind:'following'},async()=>{
  const result=await instagramPage('unfollow',{owner:'myaccount',target:'bob'});
  assert.equal(result.ok,true,result.message);
  assert.equal(document.querySelectorAll('button').find(b=>b.parentElement.textContent.includes('alice')).textContent,'Following');
}));

test('a scan can wait longer than five minutes without saving incomplete data or timing out',()=>withDom({modern:true,delayed:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'followers',scanId:'test-long'});
  assert.equal(result.ok,true,result.message);
  assert.equal(result.total,2);
  assert.ok(Date.now()>=300000);
  const messages=document.progressMessages;
  assert.ok(messages.some(m=>m.phase==='waiting'&&m.loaded===1&&m.total===2));
  assert.ok(messages.some(m=>m.phase==='complete'&&m.loaded===2&&m.total===2&&m.scanId==='test-long'));
  assert.equal(document.querySelectorAll('[role="region"]').length,0);
}));
test('in-page cancel ends the scan and returns no partial account list',()=>withDom({modern:true,delayed:true,cancelAfter:2500},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'followers'});
  assert.equal(result.ok,false);assert.equal(result.cancelled,true);assert.equal(result.items,undefined);
  assert.equal(document.querySelectorAll('[role="region"]').length,0);
}));
test('Instagram restriction still stops scanning instead of bypassing the warning',()=>withDom({modern:true,delayed:true,restrictAfter:2500},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'followers'});
  assert.equal(result.ok,false);assert.match(result.message,/restricted/);assert.equal(result.items,undefined);
}));

test('exact profile href plus relationship row captures different display names',()=>withDom({modern:true,kind:'following',displayNames:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,true,result.message);assert.deepEqual(result.items.map(x=>x.username),['alice','bob']);
}));
test('overlapping scroll steps capture all 2,305 virtualized accounts without skipping rows',()=>withDom({modern:true,kind:'following',virtualCount:2305},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,true,result.message);assert.equal(result.items.length,2305);
  assert.equal(new Set(result.items.map(x=>x.username)).size,2305);
  assert.equal(result.items.at(-1).username,'acct_2304');
}));
test('bottom verification pass recovers accounts missed on the first forward pass',()=>withDom({modern:true,kind:'following',reverseRecovery:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,true,result.message);assert.deepEqual(result.items.map(x=>x.username),['alice','bob','carl']);
  assert.ok(document.progressMessages.some(m=>m.phase==='verifying'||m.phase==='complete'));
}));
test('a short visible list finishes automatically after verification and returns collected accounts',()=>withDom({modern:true,kind:'following',staticMismatch:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,true,result.message);assert.equal(result.complete,false);
  assert.equal(result.expected,3);assert.equal(result.total,2);
  assert.deepEqual(result.items.map(r=>r.username),['alice','bob']);
  assert.equal(result.diagnostic.endVerified,true);
  assert.ok(document.progressMessages.some(m=>m.phase==='complete'&&m.loaded===2&&m.total===3));
}));

test('a blue Follow label inside the true Following list is retained as a member',()=>withDom({modern:true,kind:'following',blueRow:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,true,result.message);
  assert.deepEqual(result.items.map(x=>x.username),['alice','bob']);
  assert.ok(document.progressMessages.some(m=>m.status.includes('inconsistent button labels')));
}));
test('suggested Follow account does not contaminate a complete Following snapshot',()=>withDom({modern:true,kind:'following',extraSuggestion:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,true,result.message);
  assert.deepEqual(result.items.map(x=>x.username),['alice','bob']);
}));
test('blue Follow is valid on the Followers list (relationship is incoming)',()=>withDom({modern:true,kind:'followers',blueRow:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'followers'});
  assert.equal(result.ok,true,result.message);
  assert.deepEqual(result.items.map(x=>x.username),['alice','bob']);
}));
test('an explicitly different logged-in profile stops the scan',()=>withDom({modern:true,activeUsername:'otheraccount'},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,false);assert.match(result.message,/signed into @otheraccount/);
}));

test('2,353 following list members are captured even when the last 453 show stale blue buttons',()=>withDom({modern:true,kind:'following',virtualCount:2353,blueFrom:1900},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,true,result.message);assert.equal(result.items.length,2353);
  assert.ok(document.progressMessages.some(m=>m.status.includes('453 inconsistent button labels')));
}));
test('unfollow acts on the actual verified target profile rather than the stale popup controls',()=>withDom({targetProfile:true,activeUsername:'myaccount'},async()=>{
  const result=await instagramPage('unfollowProfile',{owner:'myaccount',target:'bob'});
  assert.equal(result.ok,true,result.message);
}));

test('linkless relationship rows are captured when avatar alt and visible username agree',()=>withDom({modern:true,kind:'following',linkless:true,blueRow:true},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,true,result.message);
  assert.deepEqual(result.items.map(x=>x.username),['alice','bob']);
}));

test('incomplete scan can save a local diagnostic without returning snapshot items',()=>withDom({modern:true,kind:'following',staticMismatch:true,diagnosticAfter:8000,cancelAfter:60000},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,false);assert.equal(result.items,undefined);
  assert.equal(result.diagnostic.expected,3);
  assert.deepEqual(result.diagnostic.collected,['alice','bob']);
  assert.equal(result.diagnostic.owner,'myaccount');assert.equal(result.diagnostic.kind,'following');
  assert.equal(result.diagnostic.endVerified,false);
}));

test('scanner traverses entire list even if header count is crossed early',()=>withDom({modern:true,kind:'following',virtualCount:25,reportedCount:3},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'following'});
  assert.equal(result.ok,true,result.message);assert.equal(result.total,25);assert.equal(result.expected,3);assert.equal(result.complete,false);
  assert.equal(result.items.at(-1).username,'acct_0024');
}));
test('four missing accounts do not prevent an otherwise finished 2,349-account scan',()=>withDom({modern:true,kind:'followers',virtualCount:2349,reportedCount:2353},async()=>{
  const result=await instagramPage('scan',{owner:'myaccount',kind:'followers'});
  assert.equal(result.ok,true,result.message);assert.equal(result.total,2349);assert.equal(result.expected,2353);assert.equal(result.complete,false);assert.equal(result.diagnostic.endVerified,true);
}));

test('bulk action protects a profile with visible Follows you evidence',()=>withDom({modern:true,targetProfile:true,followsYou:true},async()=>{
  const result=await instagramPage('unfollowProfile',{owner:'myaccount',target:'bob',bulk:true});
  assert.equal(result.ok,false);assert.equal(result.skip,true);
  assert.equal(document.querySelector('button').textContent,'Following');
}));
test('bulk action reconciles an already-unfollowed account without clicking Follow',()=>withDom({modern:true,targetProfile:true,targetAction:'Follow'},async()=>{
  const result=await instagramPage('unfollowProfile',{owner:'myaccount',target:'bob',bulk:true});
  assert.equal(result.ok,true);assert.equal(result.alreadyAbsent,true);
  assert.equal(document.querySelector('button').textContent,'Follow');
}));
test('bulk action leaves pending follow requests untouched',()=>withDom({modern:true,targetProfile:true,targetAction:'Requested'},async()=>{
  const result=await instagramPage('unfollowProfile',{owner:'myaccount',target:'bob',bulk:true});
  assert.equal(result.ok,false);assert.equal(result.skip,true);
  assert.equal(document.querySelector('button').textContent,'Requested');
}));
