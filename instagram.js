// This function is injected on demand into our dedicated instagram.com tab.
// It reads or clicks only the visible web UI. No private API endpoints, no cookies.
// Keep helpers inside the function: executeScript serializes the function body.
export async function instagramPage(command, args = {}) {
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  const norm = s => String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
  const valid = s => /^[a-z0-9._]{1,30}$/.test(s);
  const reserved = new Set(['accounts','explore','reels','reel','p','stories','direct','about','legal','developer','challenge','web','api','tv','emails','privacy','terms','notifications','following','followers','search']);
  const visible = e => !!e && e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden' && getComputedStyle(e).display!=='none';
  const all = (root, selector) => [...root.querySelectorAll(selector)].filter(visible);
  const text = e => norm(e.innerText||e.textContent||e.getAttribute('aria-label'));
  const path = () => location.pathname.toLowerCase().replace(/\/$/,'');
  const getName = href => {
    try {
      const u = new URL(href,location.origin), p=u.pathname.split('/').filter(Boolean);
      const n=p[0]?.toLowerCase();
      return u.origin===location.origin && p.length===1 && valid(n) && !reserved.has(n) ? n : null;
    } catch {return null;}
  };
  const buttons = root => all(root,'button,[role="button"]');
  const exact = (root,label) => buttons(root).filter(e=>text(e)===label || norm(e.getAttribute('aria-label'))===label);
  const dialog = () => all(document,'[role="dialog"]').at(-1);
  const assertPage = () => {
    if(location.hostname!=='www.instagram.com') throw Error('Instagram tab navigated away.');
    if(location.pathname.startsWith('/accounts/login') || all(document,'input[name="password"]').length) throw Error('Log in to Instagram in Chrome, then try again.');
    if(/^\/(challenge|checkpoint|accounts\/suspended)/.test(location.pathname)) throw Error('Instagram requires account verification. Stop and complete it on Instagram.');
    const warnings=all(document,'[role="alert"],[role="dialog"]').map(text).join(' ');
    if(/try again later|we restrict certain activity|please wait a few minutes|action blocked|something went wrong|couldn.t refresh/.test(warnings)) throw Error('Instagram restricted or interrupted the operation. No incomplete results were saved.');
  };
  async function wait(get, timeout=16000) {
    const end=Date.now()+timeout;
    while(Date.now()<end) {
      assertPage();
      const result=get();
      if(result) return result;
      await sleep(350);
    }
    throw Error('Instagram did not display the expected controls. Make sure your language is English and your account is logged in.');
  }
  function header() {return all(document,'main header, header, main').find(e=>isOwner(e) && all(e,'a').some(a=>a.pathname?.includes('/followers'))) || all(document,'main header, header, main').find(isOwner);}
  function isOwner(h) {return !!h && (exact(h,'edit profile').length>0 || all(h,'a').some(a=>a.pathname?.startsWith('/accounts/edit')) || all(h,'a').some(a=>text(a)==='edit profile'));}
  async function ownHeader(owner) {
    return wait(()=>{
      if(path()!=='/'+owner) return false;
      const h=header();
      if(!h) return false;
      if(!isOwner(h)) return false;
      return h;
    });
  }
  function linkFor(h,owner,kind) {return all(h,'a').find(a=>a.pathname?.replace(/\/$/,'').toLowerCase()==='/'+owner+'/'+kind);}
  function count(link) {
    const candidates=[...link.querySelectorAll('[title]')].map(e=>e.title).concat(link.title||'',link.getAttribute('aria-label')||'',link.innerText||'');
    for (const raw of candidates) {
      const t=String(raw).trim().replace(/\s*(followers|following)\s*$/i,'').trim();
      if(/^\d+$/.test(t)||/^\d{1,3}(,\d{3})+$/.test(t)) return Number(t.replace(/,/g,''));
    }
    return null;
  }
  function rows(d) {
    const result = new Map();
    for(const a of all(d,'a[href]')) {
      const name=getName(a.getAttribute('href'));
      if(!name || norm(a.innerText)!==name) continue;
      let parent=a, avatar='';
      for(let i=0;i<6 && parent && parent!==d;i++,parent=parent.parentElement) {
        const img=all(parent,'img').find(e=>e.currentSrc||e.src);
        if(img) {avatar=img.currentSrc||img.src;break;}
      }
      result.set(name,{username:name,avatar});
    }
    return result;
  }
  const scrollBox = d => [d,...all(d,'div,ul,section')].filter(e=>e.clientHeight>0 && e.scrollHeight>e.clientHeight+5 && /auto|scroll/.test(getComputedStyle(e).overflowY)).sort((a,b)=>b.clientHeight-a.clientHeight)[0];
  async function openList(owner,kind) {
    const h=await ownHeader(owner);
    const link=await wait(()=>linkFor(h,owner,kind));
    const total=count(link);
    link.click();
    const d=await wait(()=>dialog());
    return {d,total};
  }
  try {
    assertPage();
    const owner=norm(args.owner);
    if(!valid(owner)||reserved.has(owner)) throw Error('Invalid Instagram account.');
    if(command==='scan') {
      const kind=args.kind;
      if(!['followers','following'].includes(kind)) throw Error('Invalid relationship list.');
      const {d,total:visibleTotal}=await openList(owner,kind);
      const total=visibleTotal ?? args.expected;
      if(!Number.isSafeInteger(total)||total<0) throw Error('Instagram shows a rounded count. Enter the exact '+kind+' count from Instagram, or use its JSON export.');
      if(visibleTotal!==null && args.expected!=null && visibleTotal!==args.expected) throw Error('The '+kind+' count changed. Clear the manual count and try again.');
      const found=new Map();
      const end=Date.now()+240000;
      let stagnant=0,last=0;
      while(Date.now()<end) {
        assertPage();
        if(!d.isConnected || dialog()!==d) throw Error('The relationship list was closed. Scan cancelled.');
        for(const [name,row] of rows(d)) {
          if(name!==owner) found.set(name,row);
        }
        if(found.size>total) throw Error('The list exceeded the profile count. No snapshot saved.');
        if(found.size===total) {
          // A full list must agree with the displayed count and remain stable.
          await sleep(750);
          for(const [name,row] of rows(d)) if(name!==owner) found.set(name,row);
          if(found.size!==total) throw Error('The list changed while scanning. Retry.');
          if(total===0 && rows(d).size) throw Error('Unexpected entries were found in the empty list.');
          return {ok:true,items:[...found.values()],total};
        }
        if(last===found.size) stagnant++; else {stagnant=0;last=found.size;}
        if(stagnant>=12) throw Error('Instagram loaded only '+found.size+' of '+total+' '+kind+'. No partial scan was saved. Try again or use JSON export.');
        const scroller=scrollBox(d);
        if(scroller) scroller.scrollTop+=Math.max(200,Math.floor(scroller.clientHeight*.8));
        await sleep(850);
      }
      throw Error('Scan timed out before all '+total+' accounts loaded.');
    }
    if(command==='unfollow') {
      const target=norm(args.target);
      if(!valid(target)||target===owner||reserved.has(target)) throw Error('Invalid unfollow target.');
      const {d}=await openList(owner,'following');
      let search=all(d,'input').find(e=>e.type==='search'||/search/i.test(e.placeholder||e.getAttribute('aria-label')||''));
      if(search) {
        const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
        setter.call(search,target); search.dispatchEvent(new Event('input',{bubbles:true})); search.dispatchEvent(new Event('change',{bubbles:true}));
      }
      const findRow=()=>{
        for(const a of all(d,'a[href]')) {
          if(getName(a.getAttribute('href'))!==target||norm(a.innerText)!==target) continue;
          for(let el=a.parentElement;el&&el!==d;el=el.parentElement) {
            const names=new Set(all(el,'a[href]').map(x=>getName(x.getAttribute('href'))).filter(Boolean));
            if(names.size>1) break;
            const controls=exact(el,'following');
            if(controls.length===1&&names.has(target)) return {row:el,control:controls[0]};
          }
        }
        return null;
      };
      let found;
      const until=Date.now()+30000;
      while(Date.now()<until) {
        assertPage();
        if(!d.isConnected || dialog()!==d) throw Error('The following list was closed.');
        found=findRow();
        if(found) break;
        const scroller=scrollBox(d);
        if(!search&&scroller) scroller.scrollTop+=Math.max(220,scroller.clientHeight*.8);
        await sleep(700);
      }
      if(!found) throw Error('Could not locate the exact @'+target+' Following button. No unfollow performed.');
      // Only ever click an unambiguous Following button in the target's exact row.
      found.control.click();
      const settle=Date.now()+12000;
      let clickedConfirmation=false;
      while(Date.now()<settle) {
        assertPage();
        const active=dialog();
        if(active && active!==d && !clickedConfirmation) {
          const confirm=exact(active,'unfollow');
          const full=text(active);
          // A new unfollow dialog must explicitly identify the target. Otherwise leave
          // it for manual review rather than clicking a potentially ambiguous action.
          const mentions=full.split(/[^a-z0-9._]+/).includes(target);
          if(confirm.length===1 && mentions) {confirm[0].click();clickedConfirmation=true;}
          else if(confirm.length) return {ok:false,manual:true,message:'Instagram is asking for confirmation. Review it in the opened tab; then refresh your scan.'};
        }
        if(found.row.isConnected && (exact(found.row,'follow').length===1 || exact(found.row,'follow back').length===1)) return {ok:true};
        await sleep(450);
      }
      return {ok:false,manual:true,message:'Instagram did not expose a verified Follow button after the request. Check the open tab, then rescan. No local unfollow was recorded.'};
    }
    throw Error('Unknown command.');
  } catch(error) {return {ok:false,message:error.message};}
}
