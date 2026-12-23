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
      if(p[0]?.toLowerCase()==='_u')p.shift();
      const n=p[0]?.toLowerCase();
      return u.protocol==='https:' && ['www.instagram.com','instagram.com'].includes(u.hostname) && p.length===1 && valid(n) && !reserved.has(n) ? n : null;
    } catch {return null;}
  };
  const buttons = root => all(root,'button,[role="button"]');
  const exact = (root,label) => buttons(root).filter(e=>text(e)===label || norm(e.getAttribute('aria-label'))===label);
  const dialogs=()=>all(document,'[role="dialog"],dialog[open],[aria-modal="true"]');
  const dialog=()=>dialogs().at(-1);
  let activeScanPanel=null;
  const assertPage = () => {
    if(activeScanPanel?.cancelled)throw Error('Scan cancelled. Previous snapshot preserved.');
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
  function activeProfile() {
    // Only Instagram's navigation Profile link is a reliable account switch
    // signal. Generic profile pictures elsewhere are not owner evidence.
    const names=new Set();
    for(const a of all(document,'a[href]')){
      const name=getName(a.getAttribute('href'));
      if(!name)continue;
      const explicit=labels(a).includes('profile')||labels(a).includes('your profile');
      const nav=a.closest('nav,[role="navigation"],aside');
      const icon=!!a.querySelector('svg[aria-label="Profile"]');
      const avatar=!!a.querySelector('img[alt*="profile picture" i]');
      if(explicit||icon||nav&&avatar)names.add(name);
    }
    return names.size===1?[...names][0]:null;
  }
  function profileContext(owner) {
    if(path()!=='/'+owner) return null;
    const active=activeProfile();
    if(active&&active!==owner)throw Error('Instagram appears to be signed into @'+active+', not @'+owner+'. Switch to your own account before scanning.');
    for(const root of profileRoots()) if(ownerProof(root,owner)) return root;
    if(active===owner) return all(document,'main,[role="main"]').at(0)||document;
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
  // An account's verified membership in the open relationship list matters.
  // A stale action label is diagnostic only; it is not proof of membership.
  function actionState(label,name) {
    const v=norm(label);
    if(['following','unfollow'].includes(v)||v==='following @'+name||v==='unfollow @'+name||v==='unfollow '+name)return 'following';
    if(['follow','follow back','requested'].includes(v)||v==='follow @'+name||v==='follow '+name||v==='follow back @'+name)return 'not-following';
    if(v==='remove')return 'remove';
    return 'unknown';
  }
  function relationshipRow(a,name,d) {
    let fallback=null;
    for(let row=a.parentElement,i=0;row&&row!==d&&i<8;row=row.parentElement,i++){
      const links=[...row.querySelectorAll('a[href]')].map(x=>getName(x.getAttribute('href'))).filter(Boolean);
      const unique=new Set(links);
      if(unique.size>1)break;
      if(!unique.has(name))continue;
      const states=new Set(buttons(row).flatMap(b=>labels(b).map(l=>actionState(l,name))).filter(x=>x!=='unknown'));
      if(states.size){
        // Relationship actions can be stale in this popup. Record the state
        // for diagnostics, not as a veto on actual list members.
        const state=states.has('not-following')?'not-following':states.has('following')?'following':'remove';
        return {row,state};
      }
      if(links.length>=2&&all(row,'img').length)fallback={row,state:'unknown'};
    }
    return fallback;
  }
  const recommendationTitles=new Set(['suggested for you','suggested accounts','suggestions','people you may know','recommended for you','suggested']);
  function recommendationRow(a,d){
    // Only exclude explicit suggested-account sections, not genuine accounts
    // with a stale blue Follow button in the Following popup.
    const headings='h1,h2,h3,h4,[role="heading"]';
    for(let e=a.parentElement,i=0;e&&e!==d&&i<7;e=e.parentElement,i++){
      const title=all(e,headings).find(h=>recommendationTitles.has(text(h)));
      if(title&&!all(e,headings).some(h=>['followers','following'].includes(text(h))))return true;
    }
    // Some layouts append suggestions directly below a labeled heading.
    if(typeof a.compareDocumentPosition==='function'){
      const prior=all(d,headings).filter(h=>(h.compareDocumentPosition(a)&4)!==0).at(-1);
      if(prior&&recommendationTitles.has(text(prior)))return true;
    }
    return false;
  }
  function rows(d,known=null,kind='followers',scope=d,unverified=null,conflicts=null,reviewKnown=false) {
    const result = new Map();
    const anchors=[...scope.querySelectorAll('a[href]')];
    if(scope.matches?.('a[href]'))anchors.unshift(scope);
    for(const a of anchors) {
      const name=getName(a.getAttribute('href'));
      if(!name || known?.has(name)&&!reviewKnown || result.has(name) || !visible(a) || !d.contains(a)) continue;
      if(recommendationRow(a,d))continue;
      const evidence=relationshipRow(a,name,d);
      if(!usernameLabel(a,name)&&!evidence){unverified?.add(name);continue;}
      // The user's screenshots confirm the row's blue Follow state may be
      // wrong even though the actual profile shows Following. Keep the
      // member, and never infer an unfollow from a popup button label.
      if(kind==='following'&&evidence?.state==='not-following')conflicts?.add(name);
      if(evidence?.state==='following')conflicts?.delete(name);
      unverified?.delete(name);
      let parent=evidence?.row||a, avatar='';
      for(let i=0;i<6 && parent && parent!==d;i++,parent=parent.parentElement) {
        const img=all(parent,'img').find(e=>e.currentSrc||e.src);
        if(img) {avatar=img.currentSrc||img.src;break;}
      }
      result.set(name,{username:name,avatar});
    }
    return result;
  }
  // Some Instagram layouts render a clickable username as plain text without
  // a profile anchor. Accept it only when the actual avatar alt identifies
  // the same username and a relationship action corroborates the row.
  function linklessRows(d,known,kind,scope,conflicts){
    const found=new Map();
    for(const control of buttons(scope)){
      const action=labels(control).find(l=>['following','follow','follow back','requested','remove'].includes(l));
      if(!action)continue;
      for(let row=control.parentElement,i=0;row&&row!==d&&i<8;row=row.parentElement,i++){
        if([...row.querySelectorAll('a[href]')].some(a=>getName(a.getAttribute('href'))))break;
        const images=all(row,'img');
        if(images.length>1)break;
        if(images.length!==1)continue;
        const img=images[0],alt=norm(img.getAttribute('alt'));
        const match=alt.match(/^@?([a-z0-9._]{1,30})['’]s profile picture$/i)||alt.match(/^profile picture of @?([a-z0-9._]{1,30})$/i);
        const name=match?.[1]?.toLowerCase();
        if(!name||!valid(name)||reserved.has(name))continue;
        if(known?.has(name)||found.has(name))break;
        const agrees=all(row,'span,div,[role="link"]').some(e=>labels(e).some(l=>l===name||l==='@'+name));
        if(!agrees||recommendationRow(row,d))continue;
        if(kind==='following'&&['follow','follow back','requested'].includes(action))conflicts?.add(name);
        found.set(name,{username:name,avatar:img.currentSrc||img.src||''});
        break;
      }
    }
    return found;
  }
  const scrollBox=d=>{
    const candidates=[d,...all(d,'div,ul,section,[role="list"]')].filter(e=>e.clientHeight>0&&e.scrollHeight>e.clientHeight+5&&/auto|scroll|hidden/.test(getComputedStyle(e).overflowY));
    // Calculate each candidate's score once, not inside the sort comparator.
    const scored=candidates.map(el=>({el,links:[...el.querySelectorAll('a[href]')].filter(a=>getName(a.getAttribute('href'))).length,auto:/auto|scroll/.test(getComputedStyle(el).overflowY)})).filter(x=>x.links>0);
    scored.sort((a,b)=>Number(b.auto)-Number(a.auto)||b.links-a.links||b.el.clientHeight-a.el.clientHeight);
    return scored[0]?.el||(all(document,'main,[role="main"]').includes(d)?document.scrollingElement:null);
  };
  // Local overlay mounted outside Instagram's list. A shadow root prevents
  // the website's styling or DOM selectors from affecting the progress UI.
  function scanPanel(kind,scanId) {
    const host=document.createElement('div');
    Object.assign(host.style,{position:'fixed',right:'20px',bottom:'20px',zIndex:'2147483647',maxWidth:'calc(100vw - 40px)'});
    const root=host.attachShadow?host.attachShadow({mode:'open'}):host;
    const make=(tag,style,value)=>{const e=document.createElement(tag);Object.assign(e.style,style);if(value!==undefined)e.textContent=value;return e;};
    const box=make('div',{width:'320px',maxWidth:'calc(100vw - 40px)',boxSizing:'border-box',background:'#ffffff',color:'#1b2232',border:'1px solid #e0dcec',borderRadius:'16px',padding:'18px',boxShadow:'0 8px 32px #211a4940',font:'14px system-ui, sans-serif'});
    const title=make('strong',{display:'block',fontSize:'15px',color:'#6554c0'},'Followback • Scanning '+kind);
    const number=make('div',{fontSize:'28px',fontWeight:'750',letterSpacing:'-1px',marginTop:'8px',fontVariantNumeric:'tabular-nums'},'0 / —');
    const progress=make('progress',{width:'100%',height:'12px',margin:'10px 0 4px',accentColor:'#6554c0'});
    progress.max=1;
    const message=make('div',{fontSize:'12px',color:'#606979',minHeight:'32px',lineHeight:'1.45'},'Opening Instagram list…');
    const time=make('span',{color:'#747c8c',fontSize:'12px',fontVariantNumeric:'tabular-nums'},'00:00 elapsed');
    const footer=make('div',{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:'12px'});
    const cancel=make('button',{border:'1px solid #ddd8ee',color:'#6554c0',background:'#fff',font:'600 12px system-ui',padding:'7px 12px',borderRadius:'8px',cursor:'pointer'},'Cancel scan');
    cancel.type='button';
    const diagnostic=make('button',{border:'1px solid #ddd8ee',color:'#6554c0',background:'#fff',font:'600 12px system-ui',padding:'7px 12px',borderRadius:'8px',cursor:'pointer',marginTop:'8px'},'Save diagnostic');
    diagnostic.type='button';diagnostic.hidden=true;diagnostic.disabled=true;
    let cancelled=false,diagnosticRequested=false;
    diagnostic.addEventListener('click',()=>{if(!diagnostic.disabled){diagnosticRequested=true;diagnostic.disabled=true;}});
    cancel.addEventListener('click',()=>{cancelled=true;cancel.disabled=true;message.textContent='Cancelling — previous snapshot will be preserved.';});
    footer.append(time,cancel);
    box.append(title,number,progress,message,footer,diagnostic);root.append(box);
    host.setAttribute('aria-label','Followback scan progress');host.setAttribute('role','region');
    document.body.append(host);
    const started=Date.now();
    function update(loaded,total,status='Loading accounts…',phase='scanning'){
      const elapsed=Math.max(0,Math.floor((Date.now()-started)/1000));
      const mins=Math.floor(elapsed/60),secs=elapsed%60;
      number.textContent=loaded.toLocaleString()+' / '+(total==null?'—':total.toLocaleString());
      if(total===null){progress.removeAttribute('value');}else{
        progress.max=Math.max(1,total);progress.value=total===0?1:Math.min(loaded,total);
      }
      message.textContent=status;
      diagnostic.hidden=phase!=='waiting'||total===null||loaded===total;
      diagnostic.disabled=diagnostic.hidden||diagnosticRequested||cancelled;
      time.textContent=String(mins).padStart(2,'0')+':'+String(secs).padStart(2,'0')+' elapsed';
      // The only recipient is this extension's dashboard; no network access.
      try{
        const sent=globalThis.chrome?.runtime?.sendMessage?.({type:'followback-scan-progress',scanId,kind,loaded,total,elapsed,status,phase});
        sent?.catch?.(()=>{});
      }catch{}
    }
    return {get cancelled(){return cancelled;},get diagnosticRequested(){return diagnosticRequested;},update,remove:()=>host.remove()};
  }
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
      const panel=scanPanel(kind,args.scanId);
      activeScanPanel=panel;
      panel.update(0,null,'Opening '+kind+' list…','opening');
      try{
        const {d,total:visibleTotal}=await openList(owner,kind);
        const total=visibleTotal ?? args.expected;
        if(!Number.isSafeInteger(total)||total<0) throw Error('The exact '+kind+' count could not be read. Open the dashboard exact-count options, enter the verified current number and scan again, or use the JSON export.');
        if(visibleTotal!==null && args.expected!=null && visibleTotal!==args.expected) throw Error('The '+kind+' count changed. Clear the manual count and try again.');
        const found=new Map(),unverified=new Set(),conflicts=new Set();
        const collect=(scope=d,reviewKnown=false)=>{
          for(const [name,row] of rows(d,found,kind,scope,unverified,conflicts,reviewKnown))if(name!==owner)found.set(name,row);
          for(const [name,row] of linklessRows(d,found,kind,scope,conflicts))if(name!==owner)found.set(name,row);
        };
        function collectChanged(node){
          // Button text can change without its profile link changing. Recheck
          // only the nearest row that contains one profile, not the whole list.
          let el=node?.nodeType===1?node:node?.parentElement;
          for(let i=0;el&&el!==d&&i<8;i++,el=el.parentElement){
            const linked=new Set([...el.querySelectorAll('a[href]')].map(a=>getName(a.getAttribute('href'))).filter(Boolean));
            if(el.matches?.('a[href]')){
              const name=getName(el.getAttribute('href'));if(name)linked.add(name);
            }
            if(linked.size>1)break;
            if(linked.size===1){collect(el,true);return;}
          }
        }
        // Capture transient rows as Instagram mounts/recycles them, in addition
        // to periodic complete DOM passes. No external/private API calls.
        let observer=null;
        if(typeof MutationObserver==='function'){
          observer=new MutationObserver(records=>{
            if(panel.cancelled)return;
            for(const record of records){
              if(record.type==='attributes'||record.type==='characterData')collectChanged(record.target);
              if(record.type==='childList')collectChanged(record.target);
              for(const node of record.addedNodes||[])if(node.nodeType===1&&d.contains(node))collect(node,true);
            }
          });
          observer.observe(d,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['href','aria-label']});
        }
        let scroller=null,lastProgress=Date.now(),lastMessage=0,lastCount=-1,lastScrollCheck=0;
        let sweep='forward',verifiedAgain=false,bottomSince=null;
        try{
          // There is no time or account count cap. A single reverse/forward
          // verification pass covers missed virtualized rows on the same list.
          for(;;) {
            if(panel.cancelled)return {ok:false,cancelled:true,message:'Scan cancelled. Previous snapshot preserved.'};
            assertPage();
            if(!isListOpen(d,owner,kind)) throw Error('The relationship list was closed or navigated away. Scan cancelled.');
            collect();
            if(found.size!==lastCount){lastCount=found.size;lastProgress=Date.now();bottomSince=null;}
            const waiting=Date.now()-lastProgress>=12000;
            if(!scroller||!scroller.isConnected||!visible(scroller)||scroller.scrollHeight<=scroller.clientHeight+5||(waiting&&Date.now()-lastScrollCheck>5000)){
              scroller=scrollBox(d);lastScrollCheck=Date.now();
            }
            const position=scroller?.scrollTop||0, max=scroller?Math.max(0,scroller.scrollHeight-scroller.clientHeight):0;
            // A short unscrollable list also has a visible end. Do not mistake
            // a still-loading list or an empty extraction for a completed scan.
            const loading=d.getAttribute('aria-busy')==='true'||all(d,'[aria-busy="true"],[role="progressbar"],[aria-label="Loading"],[aria-label="Loading…"],[aria-label="Loading..."]').length>0;
            const atBottom=(!scroller||position>=max-1)&&!loading&&(found.size>0||total===0);
            const mismatch=found.size!==total;
            if(sweep==='reverse'&&position<=1)sweep='forward';
            if(atBottom&&sweep==='forward')bottomSince??=Date.now();else bottomSince=null;
            // Always traverse to the end, even if the count already matches.
            // If the count differs, revisit the entire visible list once.
            if(mismatch&&atBottom&&waiting&&!verifiedAgain&&bottomSince!==null&&Date.now()-bottomSince>=5000){
              sweep=scroller?'reverse':'forward';verifiedAgain=true;bottomSince=null;
            }
            const settled=atBottom&&sweep==='forward'&&bottomSince!==null&&Date.now()-bottomSince>=5000;
            const finalBottom=settled&&(!mismatch||(verifiedAgain&&waiting));
            let status='Collecting '+kind+'…',phase='scanning';
            if(sweep==='reverse'||verifiedAgain&&!atBottom){
              status='Verifying list again to recover any skipped accounts…';phase='verifying';
            }else if(atBottom){
              status=mismatch?'Reached visible end. Checking for more accounts before using the collected list…':'Reached visible end. Checking that the list is stable…';phase='waiting';
            }else if(waiting){
              status=loading?'Instagram is still loading the list. Waiting…':'Waiting for Instagram to load more. You may scroll manually or cancel.';phase='waiting';
            }
            if(conflicts.size)status+=' '+conflicts.size.toLocaleString()+' inconsistent button labels detected; list members retained.';
            if(Date.now()-lastMessage>=800||finalBottom||lastMessage===0){
              panel.update(found.size,total,status,phase);lastMessage=Date.now();
            }
            const diagnostic=()=>({owner,kind,expected:total,at:new Date().toISOString(),
              collected:[...found.keys()],unverified:[...unverified].filter(n=>!found.has(n)&&n!==owner),buttonConflicts:conflicts.size,endVerified:finalBottom});
            if(finalBottom){
              // A final DOM pass catches updates that arrived during settling.
              const before=found.size;
              collect(d,true);
              if(found.size!==before){bottomSince=null;continue;}
              panel.update(found.size,total,mismatch?'Visible list scanned. Using '+found.size.toLocaleString()+' collected accounts (count mismatch).':'Visible list scanned; count matched.','complete');
              return {ok:true,items:[...found.values()],total:found.size,expected:total,complete:!mismatch,...(mismatch?{diagnostic:diagnostic()}:{})};
            }
            if(panel.diagnosticRequested&&mismatch) {
              return {ok:false,diagnostic:diagnostic(),message:'Incomplete scan saved for diagnosis only. No snapshot changed.'};
            }
            let moved=false;
            if(scroller){
              const before=scroller.scrollTop||0;
              // Never jump farther than the actual viewport; overlapping 35%
              // prevents missing rows in a small or virtualized list.
              const step=Math.max(1,Math.floor(scroller.clientHeight*.65));
              const next=sweep==='reverse'?Math.max(0,before-step):Math.min(max,before+step);
              if(Math.abs(next-before)>0){
                scroller.scrollTop=next;
                moved=Math.abs((scroller.scrollTop||0)-before)>0;
              }
            }
            await sleep(moved?500:waiting?1800:900);
          }
        }finally{observer?.disconnect();}
      }catch(error){if(panel.cancelled)return {ok:false,cancelled:true,message:'Scan cancelled. Previous snapshot preserved.'};throw error;}finally{panel.remove();activeScanPanel=null;}
    }
    if(command==='verifyOwner'){
      await ownHeader(owner);
      return {ok:true};
    }
    if(command==='unfollowProfile'){
      const target=norm(args.target);
      if(!valid(target)||reserved.has(target)||target===owner)throw Error('Invalid unfollow target.');
      function targetPage(){
        assertPage();
        if(path()!=='/'+target)throw Error('The target profile does not match @'+target+'. No unfollow performed.');
        const active=activeProfile();
        if(active&&active!==owner)throw Error('Instagram is signed into a different account. No unfollow performed.');
      }
      const profileAction=()=>{
        targetPage();
        // Only an identifiable profile header, not a suggested-account card.
        const roots=all(document,'main header,header,main,[role="main"],section,article');
        for(const root of roots){
          const identified=all(root,'h1,h2,h3,[role="heading"],span,div').some(e=>labels(e).some(l=>l===target||l==='@'+target));
          if(!identified)continue;
          const choices=buttons(root).filter(b=>!dialogs().some(d=>d.contains(b))&&
             labels(b).some(l=>['following','follow','follow back','requested'].includes(l)));
          if(choices.length===1){
            const control=choices[0];
            const state=labels(control).find(l=>['following','follow','follow back','requested'].includes(l));
            // Positive incoming-follow evidence is used only to protect a
            // candidate. Absence of this label is not proof of non-following.
            const followsYou=all(root,'span,div,[aria-label]').some(e=>labels(e).includes('follows you'));
            return {control,state,followsYou};
          }
        }
        return null;
      };
      const initial=await wait(profileAction,20000,'Could not safely identify the actual profile action for @'+target+'.');
      if(args.bulk===true){
        if(['follow','follow back'].includes(initial.state))return {ok:true,alreadyAbsent:true};
        if(initial.followsYou)return {ok:false,skip:true,message:'The profile visibly indicates this account follows you. No unfollow performed.'};
        if(initial.state==='requested')return {ok:false,skip:true,message:'This account has a pending follow request, not an active Following relationship.'};
      }
      if(initial.state!=='following'){
        return {ok:false,manual:true,message:'The actual profile does not show Following. No unfollow was performed. Refresh your relationship snapshot.'};
      }
      targetPage();
      // Recheck the exact target and action just before the click.
      const latestAction=profileAction();
      if(!latestAction||latestAction.state!=='following'||latestAction.control!==initial.control)return {ok:false,manual:true,message:'The profile action changed before unfollowing. Review the account and rescan.'};
      if(args.bulk===true&&latestAction.followsYou)return {ok:false,skip:true,message:'The profile visibly indicates this account follows you. No unfollow performed.'};
      const before=new Set(dialogs());
      initial.control.click();
      const end=Date.now()+15000;
      let confirmClicked=false;
      while(Date.now()<end){
        targetPage();
        if(['follow','follow back'].includes(profileAction()?.state))return {ok:true};
        const surface=dialogs().find(d=>!before.has(d))||all(document,'[role="menu"]').at(-1);
        if(surface&&!confirmClicked){
          const options=exact(surface,'unfollow').concat(all(surface,'[role="menuitem"],a').filter(e=>labels(e).includes('unfollow')));
          const unique=[...new Set(options)];
          if(unique.length===1){
            // The user explicitly chose the account and we just verified its
            // profile Following state. Only use an unambiguous Unfollow action.
            const mentioned=all(surface,'a[href]').map(a=>getName(a.getAttribute('href'))).filter(Boolean);
            if(mentioned.some(name=>name!==target))return {ok:false,manual:true,message:'The unfollow dialog mentions another account. Review it manually.'};
            unique[0].click();confirmClicked=true;
          }
        }
        await sleep(450);
      }
      return {ok:false,manual:true,message:'Instagram did not verify a changed button on the actual profile. Review the open tab, then rescan.'};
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
