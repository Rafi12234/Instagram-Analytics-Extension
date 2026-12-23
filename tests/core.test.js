import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,commitSnapshot,categories,parseExportFiles,recordUnfollow,username,profileUsername,normalizeList,validateDiagnostic,compareDiagnostic,commitCollectedScan,activeSnapshot,scanCoverage} from '../core.js';
const at=(day)=>'2026-12-'+String(day).padStart(2,'0')+'T12:00:00.000Z';
const snap=(day,followers,following,owner='myaccount')=>({owner,at:at(day),source:'scan',followers,following});
const names=rows=>rows.map(x=>x.username);
test('first scan identifies non-followbacks but does not invent historical unfollows',()=>{
  const s=commitSnapshot(emptyState(),snap(1,['alice','carl'],['alice','bob']));
  const c=categories(s);
  assert.deepEqual(names(c.nonFollowers),['bob']);
  assert.deepEqual(names(c.mutual),['alice']);
  assert.deepEqual(names(c.fans),['carl']);
  assert.equal(c.lost.length,0); assert.equal(s.history.length,0);
});
test('later snapshot detects lost mutual follower, new followers, and keeps prior non-followback separate',()=>{
  let s=commitSnapshot(emptyState(),snap(1,['alice','carl'],['alice','bob']));
  s=commitSnapshot(s,snap(2,['carl','dina'],['alice','bob']));
  let c=categories(s);
  assert.deepEqual(names(c.nonFollowers),['alice','bob']);
  assert.deepEqual(names(c.lost),['alice']);
  assert.equal(c.lost[0].detectedAt,at(2));assert.equal(c.lost[0].since,at(1));
  assert.ok(s.history.some(x=>x.type==='gained'&&x.username==='dina'));
  s=commitSnapshot(s,snap(3,['alice','carl','dina'],['alice','bob']));
  assert.deepEqual(names(categories(s).lost),[]);
  assert.ok(s.history.some(x=>x.type==='lost'&&x.username==='alice'));
});
test('former nonmutual followers are kept in history but not called lost follow-backs',()=>{
  let s=commitSnapshot(emptyState(),snap(1,['alice'],['bob']));
  s=commitSnapshot(s,snap(2,[],['alice','bob']));
  assert.equal(categories(s).lost.length,0);
  assert.ok(s.history.some(x=>x.type==='lost'&&x.username==='alice'&&!x.wasMutual));
});
test('verified unfollow updates current view and logs action',()=>{
  let s=commitSnapshot(emptyState(),snap(1,['alice'],['alice','bob']));
  s=recordUnfollow(s,'bob',at(2));
  assert.deepEqual(names(categories(s).nonFollowers),[]);
  assert.equal(s.actions[0].username,'bob');
  assert.equal(s.history[0].type,'unfollow_confirmed');
});
test('account isolation and out-of-order snapshots',()=>{
  const s=commitSnapshot(emptyState(),snap(2,['alice'],['bob']));
  assert.throws(()=>commitSnapshot(s,snap(3,[],[],'someoneelse')),/locked/);
  assert.throws(()=>commitSnapshot(s,snap(1,[],[])),/newer/);
});
test('username normalization, dedupe, and URL safety',()=>{
  assert.equal(username(' @Alice_01 '),'alice_01');
  assert.equal(username('a/b'),null);
  assert.equal(profileUsername('https://www.instagram.com/_u/Foo/'),'foo');
  assert.equal(profileUsername('https://untrusted.example/foo/'),null);
  assert.deepEqual(names(normalizeList(['Alice','alice','BOB'])),['alice','bob']);
  assert.throws(()=>normalizeList(['bad/name']),/invalid/);
});
const row=(value,href='https://www.instagram.com/'+value+'/')=>({title:value,string_list_data:[{value,href,timestamp:1700000000}]});
test('split Instagram exports, following title-only schema and timestamps',()=>{
  const lists=parseExportFiles([
    {name:'followers_1.json',data:[row('alice')]},
    {name:'followers_2.json',data:[row('bob')]},
    {name:'following.json',data:{relationships_following:[{title:'carl',string_list_data:[{href:'https://www.instagram.com/_u/carl/',timestamp:1700000000}]}]}}
  ]);
  assert.deepEqual(names(lists.followers),['alice','bob']);
  assert.deepEqual(names(lists.following),['carl']);
  assert.equal(lists.following[0].followedAt,1700000000);
});
test('incomplete, duplicate and mismatched files rejected',()=>{
  assert.throws(()=>parseExportFiles([{name:'followers_1.json',data:[]}]),/Select all/);
  assert.throws(()=>parseExportFiles([{name:'followers_2.json',data:[]},{name:'following.json',data:{relationships_following:[]}}]),/missing/);
  assert.throws(()=>parseExportFiles([{name:'followers_1.json',data:[]},{name:'followers_1.json',data:[]}]),/Duplicate/);
  assert.throws(()=>parseExportFiles([{name:'followers_1.json',data:[row('x','https://www.instagram.com/y/')]},{name:'following.json',data:[]}]),/Inconsistent/);
});

const diagnosticFixture={owner:'myaccount',kind:'followers',at:at(1),expected:6,collected:['alice','bob'],unverified:['carl','alice'],endVerified:true};
test('diagnostic comparison identifies four missing names and which had unverified links',()=>{
  const result=compareDiagnostic(diagnosticFixture,{followers:['alice','bob','carl','dina','eve','fred']});
  assert.deepEqual(result.missing,['carl','dina','eve','fred']);
  assert.deepEqual(result.rejected,['carl']);assert.deepEqual(result.scanOnly,[]);
  assert.equal(result.sameSet,false);assert.equal(result.exportCount,6);
});
test('identical lists despite a four-account displayed-count mismatch',()=>{
  const result=compareDiagnostic(diagnosticFixture,{followers:['alice','bob']});
  assert.equal(result.sameSet,true);assert.equal(result.exportCount,2);
  assert.deepEqual(result.missing,[]);assert.deepEqual(result.scanOnly,[]);
});
test('diagnostic rejects complete lists, wrong kind, invalid usernames and owner in export',()=>{
  assert.throws(()=>validateDiagnostic({...diagnosticFixture,expected:2}));
  assert.throws(()=>validateDiagnostic({...diagnosticFixture,kind:'other'}));
  assert.throws(()=>validateDiagnostic({...diagnosticFixture,collected:['not valid']}));
  assert.throws(()=>compareDiagnostic(diagnosticFixture,{followers:['myaccount']}));
});

test('partial scans use only collected lists, preserve complete history, and show possible losses',()=>{
  const baseline=commitSnapshot(emptyState(),snap(1,['alice','carl'],['alice','bob']));
  const partial=commitCollectedScan(baseline,{...snap(2,['carl'],['alice','bob','dina']),expected:{followers:5,following:3}});
  assert.equal(partial.snapshot,baseline.snapshot);
  assert.deepEqual(partial.history,baseline.history);
  assert.deepEqual(names(categories(partial).nonFollowers),['alice','bob','dina']);
  assert.equal(categories(partial).lost[0].username,'alice');
  assert.equal(categories(partial).lost[0].provisional,true);
  assert.equal(scanCoverage(partial,'followers').complete,false);
  const persisted=JSON.parse(JSON.stringify(partial));
  assert.equal(activeSnapshot(persisted).followers.length,1);
  const next=commitCollectedScan(persisted,{...snap(3,['alice','carl'],['alice','bob','dina']),expected:{followers:6,following:3}});
  assert.deepEqual(categories(next).lost,[]);
  assert.deepEqual(next.history,baseline.history);
});
test('first partial scan works, a verified individual unfollow updates collected data, then a full scan establishes baseline',()=>{
  let state=commitCollectedScan(emptyState(),{...snap(1,['alice'],['alice','bob']),expected:{followers:5,following:2}});
  assert.equal(state.snapshot,null);assert.deepEqual(names(categories(state).nonFollowers),['bob']);
  state=recordUnfollow(state,'bob',at(2));
  assert.deepEqual(names(categories(state).following),['alice']);
  assert.equal(state.history[0].type,'unfollow_confirmed');
  state=commitCollectedScan(state,{...snap(3,['alice'],['alice']),expected:{followers:1,following:1}});
  assert.equal(state.partialSnapshot,null);assert.equal(state.snapshot.followers.length,1);
});
test('later verified scan compares with last complete baseline rather than inferred partial losses',()=>{
  const baseline=commitSnapshot(emptyState(),snap(1,['alice','carl'],['alice','bob']));
  const partial=commitCollectedScan(baseline,{...snap(2,['carl'],['alice','bob']),expected:{followers:5,following:2}});
  const full=commitCollectedScan(partial,{...snap(3,['alice','carl'],['alice','bob']),expected:{followers:2,following:2}});
  assert.equal(full.partialSnapshot,null);assert.deepEqual(full.history,[]);
});
test('overcount diagnostics and collected scans remain explicitly partial',()=>{
  const state=commitCollectedScan(emptyState(),{...snap(1,['alice','carl'],['alice','bob']),expected:{followers:1,following:2}});
  assert.equal(state.partialSnapshot.coverage.followers.complete,false);
  assert.equal(validateDiagnostic({...diagnosticFixture,expected:1}).collected.length,2);
});
