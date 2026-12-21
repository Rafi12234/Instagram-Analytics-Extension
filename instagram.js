// This function is injected on demand into our dedicated instagram.com tab.
// It reads or clicks only the visible web UI. No private API endpoints, no cookies.
// Keep helpers inside the function: executeScript serializes the function body.
export async function instagramPage(command, args = {}) {
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  const norm = s => String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
  const valid = s => /^[a-z0-9._]{1,30}$/.test(s);
  const reserved = new Set(['accounts','explore','reels','reel','p','stories','direct','about','legal','developer','challenge','web','api','tv','emails','privacy','terms','notifications','following','followers','search']);
  const visible = e => {
    if(!e) return false;
    const style=getComputedStyle(e);
    if(style.visibility==='hidden'||style.display==='none') return false;
    return e.getClientRects().length>0 || (style.display==='contents' && [...e.children].some(child=>child.getClientRects().length>0));
  };
  const all = (root, selector) => [...root.querySelectorAll(selector)].filter(visible);
  const text = e => norm(e.innerText||e.textContent||e.getAttribute('aria-label'));
  const labels=e=>[text(e),norm(e.getAttribute('aria-label')),norm(e.getAttribute('title'))].filter(Boolean);
  const route=e=>{
    try {const target=new URL(e.getAttribute('href'),location.origin);return target.origin===location.origin?target.pathname.toLowerCase().replace(/\/$/,''):'';}catch{return '';}
  };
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
  const dialogs=()=>all(document,'[role="dialog"],dialog[open],[aria-modal="true"]');
  const dialog=()=>dialogs().at(-1);
  const assertPage = () => {
    if(location.hostname!=='www.instagram.com') throw Error('Instagram tab navigated away.');
    if(location.pathname.startsWith('/accounts/login') || all(document,'input[name="password"]').length) throw Error('Log in to Instagram in Chrome, then try again.');
    if(/^\/(challenge|checkpoint|accounts\/suspended)/.test(location.pathname)) throw Error('Instagram requires account verification. Stop and complete it on Instagram.');
    const warnings=all(document,'[role="alert"],[role="dialog"]').map(text).join(' ');
    if(/try again later|we restrict certain activity|please wait a few minutes|action blocked|something went wrong|couldn.t refresh/.test(warnings)) throw Error('Instagram restricted or interrupted the operation. No incomplete results were saved.');
  };
  async function wait(get, timeout=30000, message='Instagram did not display the expected control.') {
    const end=Date.now()+timeout;
    while(Date.now()<end) {
      assertPage();
      const result=get();
      if(result) return result;
      await sleep(350);
    }
    throw Error(message);
  }
  // Instagram serves different profile layouts: edit controls can be links,
  // buttons, roleless divs or text spans, and main/header may be absent.
  const profileRoots=()=>[...all(document,'main,[role="main"],header,section'),document];
  const interactive='a[href],button,[role="button"],[role="link"],[tabindex="0"]';
  const textNodes='a,button,[role="button"],[role="link"],span,div';
  function ownerProof(root,owner) {
    if(path()!=='/'+owner) return false;
    const edit=all(root,interactive).some(e=>route(e).startsWith('/accounts/edit') || labels(e).includes('edit profile'));
    if(edit) return true;
    // Don't demand a semantic button: some layouts render plain text inside
    // an interactive container. Only accept an exact Edit profile label.
    return all(root,'span,div').some(e=>labels(e).includes('edit profile') &&
      ![...e.children].some(child=>labels(child).includes('edit profile')));
  }
  function ownerMenu(owner) {
    // Secondary proof: Instagram's own navigation Profile link points to the
    // exact requested account, rather than an unrelated viewed profile.
    return all(document,'a[href]').some(a=>route(a)==='/'+owner && (
      labels(a).includes('profile') || labels(a).includes('your profile') ||
      !!a.querySelector('svg[aria-label="Profile"],img[alt*="profile picture" i]') &&
      !!a.closest('nav,[role="navigation"],aside')
    ));
  }
  function profileContext(owner) {
    if(path()!=='/'+owner) return null;
    for(const root of profileRoots()) if(ownerProof(root,owner)) return root;
    if(ownerMenu(owner)) return all(document,'main,[role="main"]').at(0)||document;
    return null;
  }
  async function ownHeader(owner) {
    return wait(()=>profileContext(owner),30000, path()!=='/'+owner?
      'Profile URL does not match the entered username. Check the Instagram tab and copy your exact username.':
      'Could not verify this is your own profile: Edit profile or your Profile navigation link was not found. The Instagram tab is left open for inspection.');
  }
  function countValue(raw,kind) {
    const value=norm(raw).replace(/\u00a0/g,' ');
    const label=kind==='followers'?'followers?':'following';
    const clean=value.replace(new RegExp('^'+label+'\\s*:?\\s*|\\s*'+label+'$','gi'),'').trim();
    if(/^\d+$/.test(clean)||/^\d{1,3}([, ]\d{3})+$/.test(clean)) {
      const n=Number(clean.replace(/[, ]/g,''));
      return Number.isSafeInteger(n)?n:null;
    }
    return null;
  }
  function count(control,kind) {
    const candidates=[...control.querySelectorAll('[title],[aria-label]')].flatMap(labels).concat(labels(control));
    for(const raw of candidates) {const n=countValue(raw,kind);if(n!==null)return n;}
    return null;
  }
  function listLabel(e,kind) {
    const pattern=kind==='followers'?/^(?:[\d,.\s]+[km]?\s+)?followers?$|^followers?\s*:?\s*[\d,.\s]+[km]?$/i:
      /^(?:[\d,.\s]+[km]?\s+)?following$|^following\s*:?\s*[\d,.\s]+[km]?$/i;
    return labels(e).some(label=>pattern.test(label));
  }
  function linkFor(root,owner,kind) {
    // Prefer the explicit Instagram list route, then exact count labels on
    // button-like elements, then a plain label inside a nearby count control.
    const expectedPath='/'+owner+'/'+kind;
    const scopes=root===document?[document]:[root,document];
    for(const scope of scopes){
      const link=all(scope,'a[href]').find(a=>route(a)===expectedPath);
      if(link)return link;
    }
    for(const scope of scopes){
      const controls=all(scope,interactive).filter(e=>listLabel(e,kind)&&!dialogs().some(d=>d.contains(e)));
      if(controls.length){
        const withCount=controls.find(e=>count(e,kind)!==null&&labels(e).some(l=>/\d/.test(l)));
        if(withCount)return withCount;
        // Rounded counts are still identifiable from their visible text.
        const numbered=controls.find(e=>labels(e).some(l=>/\d/.test(l)));
        if(numbered)return numbered;
      }
    }
    for(const scope of scopes){
      const candidates=all(scope,textNodes).filter(e=>listLabel(e,kind)&&labels(e).some(l=>/\d/.test(l))&&!dialogs().some(d=>d.contains(e)));
      // Smallest visible element bearing the numeric list label, excluding
      // large containers that wrap unrelated controls.
      const leaf=candidates.find(e=>!candidates.some(child=>child!==e&&e.contains(child)));
      if(leaf){
        const clickable=leaf.closest(interactive);
        if(clickable&&listLabel(clickable,kind))return clickable;
        return leaf;
      }
      const plain=all(scope,'span,div').find(e=>labels(e).includes(kind)&& ![...e.children].some(c=>labels(c).includes(kind)));
      if(plain){
        for(let node=plain.parentElement,i=0;node&&node!==document.body&&i<4;node=node.parentElement,i++){
          if(listLabel(node,kind)&&labels(node).some(l=>/\d/.test(l)))return node;
        }
      }
    }
    return null;
  }
  function listSurface(owner,kind,before) {
    const correctPath=path()==='/'+owner+'/'+kind;
    const fresh=dialogs().filter(d=>!before.has(d));
    const titled=fresh.find(d=>all(d,'h1,h2,h3,[role="heading"],[aria-label]').some(e=>labels(e).includes(kind)));
    if(titled)return titled;
    // Some Instagram modals omit headings/ARIA. Require the expected route
    // or a visible exact kind label in a freshly opened dialog.
    const matching=fresh.find(d=>correctPath||all(d,'span,div').some(e=>labels(e).includes(kind)&&!e.closest('button,[role="button"],a[href]')&&!all(e,'a[href],button,[role="button"]').length)||labels(d).includes(kind));
    if(matching)return matching;
    if(correctPath){
      return all(document,'main,[role="main"]').find(e=>all(e,'h1,h2,h3,[role="heading"]').some(h=>labels(h).includes(kind))&&all(e,'a[href]').some(a=>getName(a.getAttribute('href'))))||null;
    }
    return null;
  }
  function notice(kind){
    const box=document.createElement('div');
    box.textContent='Followback: click '+kind.charAt(0).toUpperCase()+kind.slice(1)+' on your profile to continue the scan.';
    Object.assign(box.style,{position:'fixed',inset:'10px 12px auto auto',zIndex:'2147483647',background:'#6554c0',color:'#fff',font:'600 14px system-ui',borderRadius:'10px',padding:'12px 16px',maxWidth:'370px',boxShadow:'0 4px 16px #0003',pointerEvents:'none'});
    box.setAttribute('role','status');document.body.append(box);return box;
  }
  function usernameLabel(a,name) {
    const clean=s=>norm(s).replace(/^@/,'');
    return labels(a).some(l=>clean(l)===name) ||
      String(a.innerText||'').split(/\n/).some(l=>clean(l)===name) ||
      all(a,'span,div').some(e=>labels(e).some(l=>clean(l)===name));
  }
  function rows(d) {
    const result = new Map();
    for(const a of all(d,'a[href]')) {
      const name=getName(a.getAttribute('href'));
      if(!name || !usernameLabel(a,name)) continue;
      let parent=a, avatar='';
      for(let i=0;i<6 && parent && parent!==d;i++,parent=parent.parentElement) {
        const img=all(parent,'img').find(e=>e.currentSrc||e.src);
        if(img) {avatar=img.currentSrc||img.src;break;}
      }
      result.set(name,{username:name,avatar});
    }
    return result;
  }
  const scrollBox=d=>{
    const scrollables=[d,...all(d,'div,ul,section,[role="list"]')].filter(e=>e.clientHeight>0&&e.scrollHeight>e.clientHeight+5&&/auto|scroll|hidden/.test(getComputedStyle(e).overflowY));
    return scrollables.sort((a,b)=>rows(b).size-rows(a).size||a.clientHeight-b.clientHeight)[0]||
      (all(document,'main,[role="main"]').includes(d)?document.scrollingElement:null);
  };
  async function openList(owner,kind,allowManual=true) {
    const root=await ownHeader(owner);
    if(dialogs().length)throw Error('An Instagram popup is already open. Dismiss it, then scan again.');
    // The profile may render count links outside the same section as Edit profile.
    const before=new Set(dialogs());
    let link=null, total=null, d=null;
    try {link=await wait(()=>linkFor(root,owner,kind),6000,'Could not find '+kind+' count control.');} catch(error) {
      assertPage();
      if(!allowManual)throw error;
    }
    if(link){
      total=count(link,kind);
      const oldPath=path();
      link.click();
      // A fresh popup should be available, but some layouts use a full page.
      try {d=await wait(()=>listSurface(owner,kind,before),7000,'The '+kind+' list did not open.');}
      catch(error){assertPage();if(!allowManual)throw error;}
      if(d)return {d,total};
      if(path()!==oldPath&&path()!=='/'+owner+'/'+kind)throw Error('Unexpected navigation while opening '+kind+'.');
    }
    if(!allowManual)throw Error('Could not open the '+kind+' list.');
    // Give the user a guided fallback rather than failing immediately for
    // roleless controls. No automated second click or repeated navigation.
    const tip=notice(kind);
    try{
      d=await wait(()=>{if(!['/'+owner,'/'+owner+'/'+kind].includes(path()))throw Error('The Instagram tab navigated away from your profile.');return listSurface(owner,kind,before);},45000,'Please open the '+kind+' list manually on the Instagram profile. The tab is left open so you can inspect the layout.');
      return {d,total};
    } finally{tip.remove();}
  }
  function isListOpen(d,owner,kind){
    return d.isConnected&&(dialogs().includes(d)||path()==='/'+owner+'/'+kind);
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
      if(!Number.isSafeInteger(total)||total<0) throw Error('The exact '+kind+' count could not be read. Open the dashboard exact-count options, enter the verified current number and scan again, or use the JSON export.');
      if(visibleTotal!==null && args.expected!=null && visibleTotal!==args.expected) throw Error('The '+kind+' count changed. Clear the manual count and try again.');
      const found=new Map();
      const end=Date.now()+240000;
      let stagnant=0,last=0;
      while(Date.now()<end) {
        assertPage();
        if(!isListOpen(d,owner,kind)) throw Error('The relationship list was closed or navigated away. Scan cancelled.');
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
      const {d}=await openList(owner,'following',false);
      let search=all(d,'input').find(e=>e.type==='search'||/search/i.test(e.placeholder||e.getAttribute('aria-label')||''));
      if(search) {
        const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
        setter.call(search,target); search.dispatchEvent(new Event('input',{bubbles:true})); search.dispatchEvent(new Event('change',{bubbles:true}));
      }
      const findRow=()=>{
        for(const a of all(d,'a[href]')) {
          if(getName(a.getAttribute('href'))!==target||!usernameLabel(a,target)) continue;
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
        if(!isListOpen(d,owner,'following')) throw Error('The following list was closed.');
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
