// Pure relationship logic. No Chrome APIs or network access.
export const STORAGE_KEY = 'followback-v1';
const VALID = /^[a-z0-9._]{1,30}$/;
const RESERVED = new Set(['accounts','explore','reels','reel','p','stories','direct','about','legal','developer','challenge','web','api','tv','emails','privacy','terms','notifications','following','followers','search']);
export function username(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace(/^@/, '').toLowerCase();
  return VALID.test(normalized) && !RESERVED.has(normalized) ? normalized : null;
}

export function profileUsername(href) {
  try {
    const url = new URL(href, 'https://www.instagram.com/');
    if (!['www.instagram.com','instagram.com'].includes(url.hostname) || url.protocol !== 'https:') return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === '_u') parts.shift();
    return parts.length === 1 ? username(decodeURIComponent(parts[0])) : null;
  } catch { return null; }
}
export function safeAvatar(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(url.hostname) ? url.href : '';
  } catch { return ''; }
}
export function normalizeList(list) {
  if (!Array.isArray(list)) throw new Error('A relationship list is missing or invalid.');
  const byName = new Map();
  for (const row of list) {
    const name = username(typeof row === 'string' ? row : row?.username);
    if (!name) throw new Error('An invalid username was found. Nothing was saved.');
    const existing = byName.get(name);
    const avatar = safeAvatar(row?.avatar) || existing?.avatar || '';
    const followedAt = typeof row?.followedAt === 'number' && row.followedAt > 0 && row.followedAt < 1e11 ? row.followedAt : existing?.followedAt || null;
    byName.set(name, {username:name, avatar, followedAt});
  }
  return [...byName.values()].sort((a,b)=>a.username.localeCompare(b.username));
}
export function emptyState() {
  return {version:1, owner:'', snapshot:null, partialSnapshot:null, history:[], scans:[], actions:[]};
}
export function validateSnapshot(raw) {
  const owner = username(raw?.owner);
  const time = Date.parse(raw?.at);
  if (!owner || !Number.isFinite(time)) throw new Error('Invalid account or snapshot date.');
  const followers = normalizeList(raw.followers), following = normalizeList(raw.following);
  if (followers.some(x=>x.username===owner) || following.some(x=>x.username===owner)) throw new Error('Your own username appeared in the relationship list. Scan or export again.');
  return {owner, at:new Date(time).toISOString(), source: raw.source==='export'?'export':'scan', followers, following};
}
export function commitSnapshot(state, raw) {
  const current = validateSnapshot(raw);
  if (state.owner && state.owner !== current.owner) throw new Error('This dashboard is locked to @'+state.owner+'. Reset data before using another account.');
  const old = state.snapshot;
  if (activeSnapshot(state) && Date.parse(current.at) <= Date.parse(activeSnapshot(state).at)) throw new Error('Snapshot must be newer than your last scan.');
  const history = [...state.history];
  if (old) {
    const before = new Map(old.followers.map(x=>[x.username,x]));
    const after = new Map(current.followers.map(x=>[x.username,x]));
    const oldFollowing = new Set(old.following.map(x=>x.username));
    const newFollowing = new Set(current.following.map(x=>x.username));
    for (const [name,row] of before) if (!after.has(name)) history.unshift({
      type:'lost', username:name, avatar:row.avatar, wasMutual:oldFollowing.has(name), at:current.at, since:old.at
    });
    for (const [name,row] of after) if (!before.has(name)) history.unshift({
      type:'gained', username:name, avatar:row.avatar, at:current.at, since:old.at
    });
    for (const name of oldFollowing) if (!newFollowing.has(name)) history.unshift({type:'following_removed',username:name,at:current.at,since:old.at});
    for (const name of newFollowing) if (!oldFollowing.has(name)) history.unshift({type:'following_added',username:name,at:current.at,since:old.at});
  }
  return {...state, owner:current.owner, snapshot:current, partialSnapshot:null, history, scans:[{at:current.at,source:current.source,followers:current.followers.length,following:current.following.length}, ...state.scans]};
}
// Partial scans are useful for current comparisons but never replace the
// verified historical baseline. They are stored separately across reloads.
export function activeSnapshot(state){return state.partialSnapshot||state.snapshot;}
export function scanCoverage(state,kind){return state.partialSnapshot?.coverage?.[kind]||null;}
export function commitCollectedScan(state,raw){
  const current=validateSnapshot(raw);
  const coverage={};
  for(const kind of ['followers','following']){
    const expected=raw.expected?.[kind];
    if(!Number.isSafeInteger(expected)||expected<0)throw Error('Invalid expected '+kind+' count.');
    const collected=current[kind].length;
    coverage[kind]={expected,collected,complete:collected===expected};
  }
  if(coverage.followers.complete&&coverage.following.complete)return commitSnapshot(state,current);
  if(state.owner&&state.owner!==current.owner)throw Error('This dashboard belongs to @'+state.owner+'.');
  if(activeSnapshot(state)&&Date.parse(current.at)<=Date.parse(activeSnapshot(state).at))throw Error('Snapshot must be newer than your last scan.');
  // Compare observed memberships across consecutive scans. Missing entries in
  // incomplete lists are only potential changes, never confirmed history.
  const prior=activeSnapshot(state), followers=new Set(current.followers.map(r=>r.username)), following=new Set(current.following.map(r=>r.username));
  const possible=new Map();
  for(const event of state.partialSnapshot?.possibleLost||[]){
    if(following.has(event.username)&&!followers.has(event.username))possible.set(event.username,event);
  }
  if(prior){
    const priorFollowing=new Set(prior.following.map(r=>r.username));
    for(const r of prior.followers)if(priorFollowing.has(r.username)&&following.has(r.username)&&!followers.has(r.username)&&!possible.has(r.username))
      possible.set(r.username,{username:r.username,at:current.at,since:prior.at});
  }
  return {...state,owner:current.owner,partialSnapshot:{...current,coverage,possibleLost:[...possible.values()]},
    scans:[{at:current.at,source:'partial',followers:current.followers.length,following:current.following.length,coverage},...state.scans]};
}
export function categories(state) {
  const s = activeSnapshot(state);
  if (!s) return {nonFollowers:[], lost:[], mutual:[], fans:[], followers:[], following:[], history:[]};
  const f = new Set(s.followers.map(x=>x.username));
  const g = new Set(s.following.map(x=>x.username));
  const nonFollowers = s.following.filter(x=>!f.has(x.username));
  const latest = new Map();
  for (const event of state.history) {
    if (['lost','gained'].includes(event.type) && !latest.has(event.username)) latest.set(event.username,event);
  }
  const lost = (scanCoverage(state,'followers')?.complete===false?[]:nonFollowers).filter(x=>{
    const event=latest.get(x.username);
    return event?.type==='lost' && event.wasMutual;
  }).map(x=>({...x, detectedAt:latest.get(x.username).at, since:latest.get(x.username).since}));
  if(state.partialSnapshot){
    const seen=new Set(lost.map(r=>r.username)), candidates=new Map(nonFollowers.map(r=>[r.username,r]));
    for(const event of state.partialSnapshot.possibleLost||[]){
      if(candidates.has(event.username)&&!seen.has(event.username)){
        lost.push({...candidates.get(event.username),detectedAt:event.at,since:event.since,provisional:true});seen.add(event.username);
      }
    }
  }
  return {
    nonFollowers, lost, mutual:s.following.filter(x=>f.has(x.username)),
    fans:s.followers.filter(x=>!g.has(x.username)), followers:s.followers, following:s.following, history:state.history
  };
}
export function recordUnfollow(state, target, at, alreadyAbsent=false) {
  const name=username(target);
  if (!activeSnapshot(state) || !name || !activeSnapshot(state).following.some(x=>x.username===name)) throw new Error('Account not in your last following list.');
  const remove=s=>s?{...s,following:s.following.filter(x=>x.username!==name)}:null;
  return {...state, snapshot:remove(state.snapshot),partialSnapshot:remove(state.partialSnapshot), actions:alreadyAbsent?state.actions:[{username:name,at,type:'unfollow'},...state.actions], history:[{username:name,at,type:alreadyAbsent?'following_removed':'unfollow_confirmed'},...state.history]};
}
// Meta's JSON export: followers_1.json, followers_2.json, following.json.
export function parseExportFiles(files) {
  const groups = {followers:[], following:[]};
  const parts = new Set();
  for (const {name,data} of files) {
    const basename=name.split(/[\\/]/).pop().toLowerCase();
    let kind;
    const part=basename.match(/^followers(?:_(\d+))?\.json$/);
    if (part) {kind='followers'; if(parts.has(part[1]||'1')) throw new Error('Duplicate followers file.'); parts.add(part[1]||'1');}
    else if (basename==='following.json') kind='following';
    else continue;
    if (kind==='following' && groups.following.length) throw new Error('Select exactly one following.json.');
    const rows=Array.isArray(data)?data:data?.['relationships_'+kind];
    if (!Array.isArray(rows)) throw new Error('Unrecognized Instagram export: '+basename);
    const parsed=rows.map(row=>{
      const item=row?.string_list_data?.[0];
      const name=username(item?.value)||profileUsername(item?.href)||username(row?.title);
      if(!name) throw new Error('Unrecognized relationship in '+basename);
      const fromHref=profileUsername(item?.href);
      if(fromHref && fromHref!==name) throw new Error('Inconsistent username in '+basename);
      return {username:name, followedAt:item?.timestamp};
    });
    groups[kind].push(parsed);
  }
  if (!groups.followers.length || !groups.following.length) throw new Error('Select all followers_*.json files and following.json from the same export.');
  const ordered=[...parts].map(Number).sort((a,b)=>a-b);
  if(ordered.some((n,i)=>n!==i+1)) throw new Error('One or more numbered followers files are missing.');
  return {followers:normalizeList(groups.followers.flat()), following:normalizeList(groups.following.flat())};
}


// Diagnostic data is separate from relationship snapshots and never produces
// follow/unfollow events. Comparison cannot prove what Instagram rendered.
export const DIAGNOSTIC_KEY='followback-diagnostic-v1';
export function validateDiagnostic(raw){
  const owner=username(raw?.owner),kind=raw?.kind,at=Date.parse(raw?.at),expected=raw?.expected;
  if(!owner||!['followers','following'].includes(kind)||!Number.isFinite(at)||!Number.isSafeInteger(expected)||expected<0)throw Error('Invalid incomplete scan diagnostic.');
  const collected=normalizeList(raw.collected).map(r=>r.username);
  if(collected.length===expected||collected.includes(owner))throw Error('Diagnostic must represent an incomplete relationship list.');
  const seen=new Set(collected);
  const unverified=normalizeList(raw.unverified).map(r=>r.username).filter(n=>!seen.has(n)&&n!==owner);
  return {owner,kind,at:new Date(at).toISOString(),expected,collected,unverified,buttonConflicts:Number.isSafeInteger(raw.buttonConflicts)&&raw.buttonConflicts>=0?raw.buttonConflicts:0,endVerified:raw.endVerified===true};
}
export function compareDiagnostic(raw,lists){
  const d=validateDiagnostic(raw),exported=normalizeList(lists[d.kind]).map(r=>r.username);
  if(exported.includes(d.owner))throw Error('The export includes your own username in the relationship list. Check the account.');
  const scanned=new Set(d.collected),reference=new Set(exported),uncertain=new Set(d.unverified);
  const missing=exported.filter(n=>!scanned.has(n)),scanOnly=d.collected.filter(n=>!reference.has(n));
  const rejected=missing.filter(n=>uncertain.has(n));
  return {exportCount:exported.length,missing,scanOnly,rejected,
    sameSet:missing.length===0&&scanOnly.length===0};
}
