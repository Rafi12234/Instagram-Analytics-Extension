import {STORAGE_KEY,emptyState,username,commitSnapshot,commitCollectedScan,activeSnapshot,scanCoverage,categories,parseExportFiles,recordUnfollow,DIAGNOSTIC_KEY,validateDiagnostic,compareDiagnostic} from './core.js';
import {instagramPage} from './instagram.js';
import {readExportInputs} from './zip.js';
const $=id=>document.getElementById(id);
const HOST='https://www.instagram.com/*';
let diagnostic=null, state=emptyState(), view='nonFollowers', page=0, task=null;
const pageSize=50;
const viewInfo={
  nonFollowers:['Not following back','People you follow who do not currently follow you.'],
  lost:['Lost follow-backs','Previously mutual connections that stopped following you and you still follow.'],
  mutual:['Mutual follows','Accounts where both people follow each other.'],
  fans:["Followers you don't follow",'People who follow you but you do not follow back.'],
  followers:['All followers','Everyone in your latest follower snapshot.'],
  following:['All following','Everyone you follow in the latest snapshot, including verified individual changes.'],
  history:['Activity history','Changes detected between complete snapshots and confirmed unfollows.']
};
const events={lost:'Stopped following you',gained:'Started following you',following_removed:'No longer in your following list',following_added:'Added to your following list',unfollow_confirmed:'You unfollowed this account'};
const date=t=>new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
const profile=n=>'https://www.instagram.com/'+encodeURIComponent(n)+'/';
function showStatus(message,type='info',cancel=false) {
  $('status').hidden=!message;
  $('status').className='status '+type;
  $('statusText').textContent=message;
  $('cancel').hidden=!cancel;
}
function updateProgress({kind,loaded=0,total=null,elapsed=0,status='Opening Instagram list…',phase='opening'}){
  $('scan-progress').hidden=false;
  $('progress-stage').textContent=(kind==='following'?'2 / 2 · Following':'1 / 2 · Followers')+(phase==='waiting'?' · Waiting':phase==='verifying'?' · Verifying':'');
  $('progress-number').textContent=loaded.toLocaleString()+' / '+(total==null?'—':total.toLocaleString());
  $('progress-message').textContent=status;
  const bar=$('progress-bar');
  if(total===null){bar.removeAttribute('value');$('progress-percent').textContent='';}
  else{bar.max=Math.max(1,total);bar.value=total===0?1:Math.min(loaded,total);$('progress-percent').textContent=(total===0?100:Math.min(100,Math.floor(loaded/total*100)))+'%';}
  $('progress-elapsed').textContent=String(Math.floor(elapsed/60)).padStart(2,'0')+':'+String(elapsed%60).padStart(2,'0')+' elapsed';
}
// Messages are accepted only from the dedicated Instagram tab and the active
// scan token/stage. Nothing about the scanned usernames is transmitted here.
chrome.runtime.onMessage.addListener((message,sender)=>{
  if(message?.type!=='followback-scan-progress'||task?.type!=='scan'||task.cancelled||
     sender.id!==chrome.runtime.id||sender.tab?.id!==task.tab||message.scanId!==task.id||message.kind!==task.kind)return;
  if(!Number.isSafeInteger(message.loaded)||message.loaded<0||
     !(message.total===null||Number.isSafeInteger(message.total)&&message.total>=0)||
     !Number.isSafeInteger(message.elapsed)||message.elapsed<0||typeof message.status!=='string')return;
  updateProgress(message);
});
function updateControls(){
  const busy=!!task;
  for(const id of ['scan','owner','importFiles','exportAt','import','expectedFollowers','expectedFollowing','reset','backup','compareDiagnostic']) $(id).disabled=busy;
  if(state.owner) {$('owner').value=state.owner;$('owner').disabled=true;}
  $('backup').disabled=busy||!activeSnapshot(state);
  $('compareDiagnostic').disabled=busy||!diagnostic;
  const count=categories(state).nonFollowers.length;
  $('unfollowAll').hidden=view!=='nonFollowers'||!activeSnapshot(state);
  $('unfollowAll').disabled=busy||count===0;
  $('unfollowAll').textContent='Unfollow all ('+count.toLocaleString()+')';
}
function render(){
  const all=categories(state), snapshot=activeSnapshot(state), partial=state.partialSnapshot;
  const incompleteFollowers=scanCoverage(state,'followers')?.complete===false;
  const incompleteFollowing=scanCoverage(state,'following')?.complete===false;
  $('coverage').hidden=!partial;
  $('nonFollowers-label').textContent=$('nav-nonFollowers-label').textContent=incompleteFollowers?'Possible non-followbacks':'Not following back';
  $('lost-label').textContent=$('nav-lost-label').textContent=partial?'Lost / possible lost':'Lost follow-backs';
  for(const kind of ['followers','following']){
    const c=scanCoverage(state,kind);
    $(kind+'-coverage').textContent=c?c.collected.toLocaleString()+' / '+c.expected.toLocaleString()+' scanned':'Current snapshot';
  }
  if(partial){
    const f=partial.coverage.followers,g=partial.coverage.following;
    $('coverage-counts').textContent='Followers: '+f.collected.toLocaleString()+' / '+f.expected.toLocaleString()+' · Following: '+g.collected.toLocaleString()+' / '+g.expected.toLocaleString()+' (Instagram counts at scan time).';
    $('coverage-warning').textContent=(incompleteFollowers?'Some apparent non-followbacks may actually follow you. ':'')+(incompleteFollowing?'Some following accounts may not have been collected. ':'')+'Potential lost follow-backs are marked separately; confirmed history is preserved.';
  }
  for(const key of Object.keys(all)) {
    const count=snapshot?all[key].length.toLocaleString():'—';
    if($('nav-'+key)) $('nav-'+key).textContent=count;
    if($('metric-'+key)) $('metric-'+key).textContent=count;
  }
  $('subtitle').textContent=state.owner?'Tracking @'+state.owner+' · '+state.scans.length+' saved scan'+(state.scans.length===1?'':'s'):'Connect your Instagram account to begin.';
  $('last-scan').textContent=snapshot?(partial?'Collected scan: ':'Snapshot: ')+date(snapshot.at):'No scan yet';
  $('view-title').textContent=view==='nonFollowers'&&incompleteFollowers?'Possible non-followbacks':view==='lost'&&partial?'Lost / possible lost follow-backs':viewInfo[view][0];
  $('view-description').textContent=view==='nonFollowers'&&incompleteFollowers?'Collected following accounts not found in the collected followers list. Missing followers may appear here.':view==='lost'&&partial?'Observed changes across scans. Possible losses are not confirmed unfollows.':view==='fans'&&incompleteFollowing?'Collected followers absent from the collected following list; some may already be followed.':partial&&['followers','following'].includes(view)?'Accounts collected from the visible Instagram list.':viewInfo[view][1];
  document.querySelectorAll('.nav').forEach(el=>{el.classList.toggle('active',el.dataset.view===view); if(el.dataset.view===view)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
  const query=$('search').value.trim().toLowerCase().replace(/^@/,'');
  const records=all[view].filter(x=>x.username.includes(query));
  const pages=Math.max(1,Math.ceil(records.length/pageSize));
  page=Math.min(page,pages-1);
  $('result-count').textContent=snapshot?records.length.toLocaleString()+' matching '+(view==='history'?'events':'accounts'):'No snapshot yet';
  $('list').replaceChildren();
  if(!records.length){
    const box=document.createElement('div');box.className='empty';
    const title=document.createElement('strong');const desc=document.createElement('p');
    title.textContent=!snapshot?'Start with your first snapshot':query?'No matching accounts':view==='lost'?'No lost follow-backs detected':view==='history'?'No changes recorded yet':'No accounts in this list';
    desc.textContent=!snapshot?'Enter your Instagram username and scan. Your first complete scan sets the baseline.':query?'Try a different username.':view==='lost'||view==='history'?'Scan again after some time to detect changes. Your first scan cannot reveal past unfollows.':'This category is empty in your latest snapshot.';
    box.append(title,desc);$('list').append(box);
  }
  for(const item of records.slice(page*pageSize,(page+1)*pageSize)){
    const row=document.createElement('div');row.className='person';
    const avatar=document.createElement('div');avatar.className='avatar';avatar.textContent=item.username.slice(0,2).toUpperCase();
    if(item.avatar){const img=document.createElement('img');img.alt='';img.referrerPolicy='no-referrer';img.loading='lazy';img.addEventListener('error',()=>img.remove());img.src=item.avatar;avatar.replaceChildren(img);img.addEventListener('error',()=>{avatar.textContent=item.username.slice(0,2).toUpperCase();},{once:true});}
    const info=document.createElement('div');info.className='person-info';
    const a=document.createElement('a');a.href=profile(item.username);a.target='_blank';a.rel='noopener noreferrer';a.textContent='@'+item.username; info.append(a);
    const meta=document.createElement('small');
    if(view==='history') meta.textContent=(events[item.type]||item.type)+(item.wasMutual?' · previously mutual':'')+' · '+date(item.at);
    else if(item.detectedAt) meta.textContent=(item.provisional?'Possible loss · observed ':'Detected ')+date(item.detectedAt);
    else if(item.followedAt) meta.textContent='Export relationship date: '+date(item.followedAt*1000);
    else meta.textContent=view==='nonFollowers'?(incompleteFollowers?'Not found in scanned followers':'Does not follow you back'):(partial?'In collected list':'In latest snapshot');
    info.append(meta);row.append(avatar,info);
    const link=document.createElement('a');link.href=profile(item.username);link.target='_blank';link.rel='noopener noreferrer';link.className='profile-link';link.textContent='View profile ↗';row.append(link);
    $('list').append(row);
  }
  $('pagination').hidden=pages<=1;
  $('prev').disabled=page===0;$('next').disabled=page>=pages-1;$('page-number').textContent='Page '+(page+1)+' of '+pages;
  updateControls();
}
function renderDiagnostic(){
  $('diagnostic').hidden=!diagnostic;
  $('diagnostic-result').hidden=true;
  if(!diagnostic)return;
  const d=diagnostic, count=d.collected.length;
  $('diagnostic-summary').textContent='@'+d.owner+' · '+d.kind+' · '+date(d.at)+' · '+count.toLocaleString()+' / '+d.expected.toLocaleString()+' collected ('+Math.abs(d.expected-count).toLocaleString()+' count difference). '+(d.endVerified?'Visible end reached after rechecking.':'Saved during waiting: the list may still have been loading.');
  $('diagnostic-candidates').textContent=d.unverified.length+' candidate profile link(s) lacked sufficient row evidence. '+d.buttonConflicts+' inconsistent Following button label(s). No incomplete data was used for history.';
}
async function saveDiagnostic(raw){
  diagnostic=validateDiagnostic(raw);
  await chrome.storage.local.set({[DIAGNOSTIC_KEY]:diagnostic});
  renderDiagnostic();
  $('options').open=true;
  $('scan-progress').hidden=true;
  showStatus('Diagnostic saved locally. '+diagnostic.collected.length+' / '+diagnostic.expected+' '+diagnostic.kind+' collected. Compare your official export to identify the discrepancy.');
}
async function readState(){
  const data=await chrome.storage.local.get([STORAGE_KEY,DIAGNOSTIC_KEY]);
  const saved=data[STORAGE_KEY];
  if(saved?.version===1&&Array.isArray(saved.history)&&Array.isArray(saved.scans)&&Array.isArray(saved.actions)) state=saved;
  if(data[DIAGNOSTIC_KEY]){try{diagnostic=validateDiagnostic(data[DIAGNOSTIC_KEY]);}catch{}}
  if(diagnostic&&!state.owner)$('owner').value=diagnostic.owner;
  renderDiagnostic();render();
}
async function save(next){
  await chrome.storage.local.set({[STORAGE_KEY]:next});
  state=next;
  render();
}
function getOwner(){
  const name=username($('owner').value);
  if(!name) throw Error('Enter your own valid Instagram username.');
  if(state.owner&&state.owner!==name) throw Error('This dashboard belongs to @'+state.owner+'.');
  return name;
}
function expected(id){
  const val=$(id).value;
  if(val==='') return null;
  const n=Number(val);
  if(!Number.isSafeInteger(n)||n<0)throw Error('Exact counts must be non-negative whole numbers.');
  return n;
}
async function allowInstagram(){
  // Called directly from user click, before any non-user-gesture asynchronous work.
  return chrome.permissions.request({origins:[HOST]});
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function checkTask(current){if(current.cancelled||task!==current) throw Error('Operation cancelled. No incomplete data saved.');}
async function openTab(current,url,active=true){
  const tab=await chrome.tabs.create({url,active});
  current.tab=tab.id;
  checkTask(current);
  return tab.id;
}
async function execute(current,owner,command,args){
  checkTask(current);
  let ready=false;
  for(let i=0;i<80;i++){
    checkTask(current);
    const t=await chrome.tabs.get(current.tab);
    if(t.status==='complete'&&t.url?.startsWith('https://www.instagram.com/')){ready=true;break;}
    await delay(250);
  }
  if(!ready) throw Error('Instagram did not finish loading. Check your connection and try again.');
  const [result]=await chrome.scripting.executeScript({target:{tabId:current.tab},func:instagramPage,args:[command,{owner,...args}]});
  checkTask(current);
  if(!result?.result) throw Error('Instagram did not return a result.');
  return result.result;
}
async function closeTab(current) {
  if(current.tab!=null) {try{await chrome.tabs.remove(current.tab)}catch{} current.tab=null;}
}
async function finish(current,keep=false) {
  if(!keep) await closeTab(current);
  if(task===current) task=null;
  render();
}
async function runScan(){
  if(task)return;
  let owner,counts;
  try {owner=getOwner();counts={followers:expected('expectedFollowers'),following:expected('expectedFollowing')};}
  catch(error){showStatus(error.message,'error');return;}
  $('bulk-progress').hidden=true;
  const current={type:'scan',cancelled:false,tab:null,id:crypto.randomUUID(),kind:'followers'};task=current;render();$('scan-progress').hidden=true;
  try{
    if(!await allowInstagram())throw Error('Instagram site access is required to scan. You can still import a JSON export.');
    checkTask(current);
    showStatus('Scanning followers — keep the Instagram tab open. If Followback asks you to click Followers, click it on your profile.','info',true);
    updateProgress({kind:'followers'});
    await openTab(current,profile(owner));
    const followers=await execute(current,owner,'scan',{kind:'followers',expected:counts.followers,scanId:current.id});
    if(!followers.ok&&followers.diagnostic){await saveDiagnostic(followers.diagnostic);return;}
    if(!followers.ok){if(followers.cancelled)current.cancelled=true;throw Error(followers.message);}
    showStatus('Collected '+followers.total+' followers. Scanning following list — click Following if requested.','info',true);
    current.kind='following';updateProgress({kind:'following'});
    await chrome.tabs.update(current.tab,{url:profile(owner)});
    // Wait for the old page (and its dialog) to unload.
    await delay(900);
    const following=await execute(current,owner,'scan',{kind:'following',expected:counts.following,scanId:current.id});
    if(!following.ok&&following.diagnostic){await saveDiagnostic(following.diagnostic);return;}
    if(!following.ok){if(following.cancelled)current.cancelled=true;throw Error(following.message);}
    checkTask(current);
    const next=commitCollectedScan(state,{owner,at:new Date().toISOString(),source:'scan',followers:followers.items,following:following.items,expected:{followers:followers.expected,following:following.expected}});
    await save(next);
    $('scan-progress').hidden=true;
    const mismatch=!!next.partialSnapshot;
    if(mismatch){
      const details=followers.diagnostic||following.diagnostic;
      if(details){diagnostic=validateDiagnostic(details);await chrome.storage.local.set({[DIAGNOSTIC_KEY]:diagnostic});renderDiagnostic();}
      showStatus('Scan finished. Using '+followers.total+' collected followers and '+following.total+' collected following despite the count difference.','success');
    }else{
      showStatus('Scan complete. '+followers.total+' followers and '+following.total+' following verified.','success');
    }
  }catch(error){
    if(current.cancelled)$('scan-progress').hidden=true;
    else if(!$('scan-progress').hidden)$('progress-message').textContent='Scan stopped. No new scan was saved. You can import the official relationship ZIP below.';
    showStatus(current.cancelled?'Scan cancelled. Previous snapshot preserved.':error.message+(current.tab!=null?' Your Instagram tab is left open for inspection.':''),'error');
  }
  finally{await finish(current,!current.cancelled&&$('status').classList.contains('error'));}
}
function renderBulk(current,message,finished=false){
  $('bulk-progress').hidden=false;
  $('bulk-stage').textContent=finished?'Bulk unfollow finished':current.stopRequested?'Stopping after current account…':'Bulk unfollow in progress';
  $('bulk-message').textContent=message;
  $('bulk-number').textContent=current.processed.toLocaleString()+' / '+current.total.toLocaleString();
  $('bulk-bar').max=Math.max(1,current.total);
  $('bulk-bar').value=current.processed;
  $('bulk-summary').textContent=current.unfollowed.toLocaleString()+' unfollowed · '+current.already.toLocaleString()+' already not following · '+current.skipped.toLocaleString()+' skipped · '+(current.total-current.processed).toLocaleString()+' remaining';
  $('bulk-skipped').hidden=current.skippedDetails.length===0;
  $('bulk-skipped-label').textContent='Skipped accounts ('+current.skippedDetails.length.toLocaleString()+')';
  $('bulk-skipped-names').textContent=current.skippedDetails.join('\n');
  $('stopBulk').hidden=finished;
  $('stopBulk').disabled=finished||current.stopRequested;
}
async function runBulkUnfollow(){
  if(task||view!=='nonFollowers')return;
  // Snapshot the entire list, independent of search or pagination.
  const targets=categories(state).nonFollowers.map(x=>x.username);
  if(!targets.length)return;
  const owner=state.owner, snapshotAt=activeSnapshot(state)?.at, coverage=scanCoverage(state,'followers');
  const warning=coverage?.complete===false?
    '\n\nYour follower scan is incomplete ('+coverage.collected.toLocaleString()+' / '+coverage.expected.toLocaleString()+'). Some of these accounts may actually follow you. The extension skips profiles that visibly say Follows you, but not all profiles expose that label.':
    '\n\nThis uses your last saved scan; relationships may have changed since then.';
  if(!confirm('Unfollow all '+targets.length.toLocaleString()+' accounts listed as not following back from @'+owner+'? This includes every page and ignores the search filter.'+warning+'\n\nAccounts are processed one at a time. Instagram may restrict this activity. The operation stops at the first block or unverified action, and you can stop after the current account. Continue?'))return;
  const current={type:'bulk',cancelled:false,stopRequested:false,tab:null,total:targets.length,processed:0,unfollowed:0,already:0,skipped:0,skippedDetails:[]};task=current;render();$('scan-progress').hidden=true;
  let keep=false, status='success', message='Preparing Instagram…';
  renderBulk(current,message);showStatus('Bulk unfollow started. Keep this dashboard open.');
  try{
    if(!await allowInstagram())throw Error('Instagram site access is required.');
    // Refuse stale or concurrent operations. A shared web lock prevents
    // two dashboard instances from starting competing bulk queues.
    const run=async()=>{
      const stored=(await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
      if(!stored||stored.owner!==owner||activeSnapshot(stored)?.at!==snapshotAt)throw Error('The saved scan changed. Review the list and start again.');
      state=stored;
      if(current.stopRequested)return;
      await openTab(current,profile(owner),false);
      const verified=await execute(current,owner,'verifyOwner',{});
      if(!verified.ok)throw Error(verified.message||'Could not verify your Instagram account.');
      for(const target of targets){
        if(current.stopRequested)break;
        // Recheck stored state before each action, so a concurrent edit or
        // newly recorded relationship cannot silently become a bulk target.
        const fresh=(await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
        if(!fresh||fresh.owner!==owner||activeSnapshot(fresh)?.at!==snapshotAt)throw Error('The saved scan changed during the operation. Review it before starting again.');
        state=fresh;
        if(!categories(state).nonFollowers.some(x=>x.username===target)){
          current.skipped++;current.processed++;current.skippedDetails.push('@'+target+' — no longer in the target list');renderBulk(current,'Skipped @'+target+' because it is no longer in the target list.');continue;
        }
        renderBulk(current,'Checking @'+target+'…');
        await chrome.tabs.update(current.tab,{url:profile(target)});
        await delay(900);
        if(current.stopRequested)break;
        // Do not cancel the in-flight result: record a confirmed change
        // before stopping. No parallel actions or retries.
        const result=await execute(current,owner,'unfollowProfile',{target,bulk:true});
        if(result.ok){
          const after=(await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
          if(!after||after.owner!==owner||activeSnapshot(after)?.at!==snapshotAt)throw Error('Instagram changed @'+target+' but the local scan was replaced during the action. Rescan before continuing.');
          state=after;
          if(activeSnapshot(state).following.some(r=>r.username===target))await save(recordUnfollow(state,target,new Date().toISOString(),result.alreadyAbsent===true));
          if(result.alreadyAbsent)current.already++;else current.unfollowed++;
          current.processed++;
          renderBulk(current,result.alreadyAbsent?'@'+target+' was already not followed.':'Instagram confirmed unfollow of @'+target+'.');
        }else if(result.skip===true){
          current.skipped++;current.processed++;current.skippedDetails.push('@'+target+' — '+result.message);
          renderBulk(current,'Skipped @'+target+': '+result.message);
        }else{
          // Preserve the page for inspection. Never retry or continue past
          // a warning, restriction, or ambiguous action.
          keep=true;
          throw Error('@'+target+': '+(result.message||'Instagram did not confirm the action.'));
        }
      }
    };
    const locks=globalThis.navigator?.locks;
    if(locks?.request){
      await locks.request('followback-bulk-unfollow',{ifAvailable:true},async lock=>{
        if(!lock)throw Error('A bulk operation is already running in another dashboard.');
        await run();
      });
    }else await run();
    message=current.stopRequested?'Stopped at your request. Confirmed changes were saved.':'Finished processing the selected list.';
  }catch(error){
    status='error';message='Stopped: '+error.message;
    // Keep the profile available for inspection when an action may have
    // failed or Instagram restricted account activity.
    keep=keep||current.tab!=null;
  }finally{
    renderBulk(current,message,true);
    showStatus(message+' '+current.unfollowed.toLocaleString()+' unfollowed, '+(current.total-current.processed).toLocaleString()+' remaining.',status);
    if(keep&&current.tab!=null){try{await chrome.tabs.update(current.tab,{active:true});}catch{}}
    await finish(current,keep);
  }
}
async function importSnapshot(){
  if(task)return;
  let owner,time;
  try{
    owner=getOwner();
    time=new Date($('exportAt').value);
    if(!Number.isFinite(time.getTime())||time.getTime()>Date.now()) throw Error('Enter the snapshot export date and time (not in the future).');
    if(!confirm('Use this complete Instagram export from @'+owner+' from '+date(time)+'? Only import all files from one all-time export.'))return;
  }catch(error){showStatus(error.message,'error');return;}
  const current={type:'import',cancelled:false};task=current;render();$('scan-progress').hidden=true;
  try{
    const files=await readExportInputs($('importFiles').files);
    const lists=parseExportFiles(files);
    await save(commitSnapshot(state,{...lists,owner,at:time.toISOString(),source:'export'}));
    showStatus('Imported '+lists.followers.length+' followers and '+lists.following.length+' following.','success');
  }catch(error){showStatus(error.message,'error');}finally{await finish(current);}
}
async function runDiagnosticComparison(){
  if(task||!diagnostic)return;
  const d=diagnostic;
  try{
    if(getOwner()!==d.owner)throw Error('Enter the same account as the diagnostic: @'+d.owner);
    if(!confirm('Compare your own complete all-time export for @'+d.owner+'? Differences may be caused by changes between the scan and export. This will not update snapshots.'))return;
  }catch(error){showStatus(error.message,'error');return;}
  const current={type:'diagnostic',cancelled:false};task=current;render();$('diagnostic-result').hidden=true;
  try{
    const lists=parseExportFiles(await readExportInputs($('importFiles').files));
    const r=compareDiagnostic(d,lists);
    $('diagnostic-verdict').textContent='Export: '+r.exportCount.toLocaleString()+' · Scan: '+d.collected.length.toLocaleString()+' · Displayed/entered total: '+d.expected.toLocaleString()+'. '+(r.sameSet?'The export and scan contain identical usernames. This suggests a count mismatch, not a missed username, if the data is from the same time.':r.rejected.length?'Some missing usernames had links detected by the scanner but lacked enough row evidence. Other differences may reflect list loading, omissions, or changes between dates.':'The usernames below differ. The comparison alone cannot establish whether Instagram withheld the rows, the scanner missed them, or the account changed since the scan.');
    for(const [id,list,label] of [['missing',r.missing,'Missing from scan'],['extra',r.scanOnly,'Only in scan'],['rejected',r.rejected,'Missing usernames whose links were seen but not verified']]){
      $('diagnostic-'+id+'-label').textContent=label+' ('+list.length.toLocaleString()+')';
      $('diagnostic-'+id).textContent=list.length?list.map(n=>'@'+n).join('\n'):'None';
    }
    $('diagnostic-result').hidden=false;
    showStatus('Diagnostic comparison complete. Your relationship snapshot is unchanged.','success');
  }catch(error){showStatus(error.message,'error');}finally{await finish(current);}
}
$('compareDiagnostic').addEventListener('click',runDiagnosticComparison);
$('scan').addEventListener('click',runScan);
$('unfollowAll').addEventListener('click',runBulkUnfollow);
$('stopBulk').addEventListener('click',()=>{
  if(task?.type!=='bulk'||task.stopRequested)return;
  task.stopRequested=true;
  renderBulk(task,'Stopping after the current account is checked. Confirmed changes will be saved.');
});
$('import').addEventListener('click',importSnapshot);
$('openInstagram').addEventListener('click',()=>chrome.tabs.create({url:username($('owner').value)?profile(username($('owner').value)):'https://www.instagram.com/'}));
$('cancel').addEventListener('click',async()=>{if(task?.type==='scan'){task.cancelled=true;await closeTab(task);showStatus('Cancelling scan…');}});
$('search').addEventListener('input',()=>{page=0;render();});
document.querySelectorAll('[data-view]').forEach(btn=>btn.addEventListener('click',()=>{view=btn.dataset.view;page=0;$('search').value='';render();}));
$('prev').addEventListener('click',()=>{page--;render();});
$('next').addEventListener('click',()=>{page++;render();});
$('backup').addEventListener('click',()=>{
  if(!activeSnapshot(state))return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='followback-local-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('reset').addEventListener('click',async()=>{
  if(task||!confirm('Permanently clear your account, snapshots and history from this browser?'))return;
  await chrome.storage.local.remove([STORAGE_KEY,DIAGNOSTIC_KEY]);diagnostic=null;renderDiagnostic();$('scan-progress').hidden=true;state=emptyState();$('bulk-progress').hidden=true;$('owner').value='';$('expectedFollowers').value='';$('expectedFollowing').value='';render();showStatus('Local data cleared.','success');
});
// Update any other dashboard instance when storage changes, and do not allow
// a dashboard to cache stale state from another instance.
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes[STORAGE_KEY]&&!task){state=changes[STORAGE_KEY].newValue||emptyState();if(!state.owner)$('owner').value='';render();}});
$('exportAt').value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
readState().catch(e=>showStatus('Could not load local data: '+e.message,'error'));
