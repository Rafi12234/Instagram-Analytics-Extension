// Optional: npm install --no-save playwright; npx playwright install chromium; node tests/browser-smoke.cjs
// Uses only fabricated Instagram pages intercepted locally, never a real account.
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
function fixture(own=true,ambiguous=false,modern=false){
return `<!doctype html><html><head><style>body{font-family:sans-serif} [role=dialog]{padding:10px;border:1px solid;max-height:400px} a,button{margin:8px;display:inline-block}</style></head><body>
<article><section><h1>myaccount</h1>${own?(modern?'<div><span>Edit profile</span></div>':'<a href="/accounts/edit/">Edit profile</a>'):''}
${modern?'<div role="button" id="followers"><span>2</span> followers</div><div role="button" id="following"><span>2</span> following</div>':'<a href="/myaccount/followers/" id="followers"><span title="2">2</span> followers</a><a href="/myaccount/following/" id="following"><span title="2">2</span> following</a>'}</section></article>
<script>
let following=['alice','bob']; let followers=['alice','carl'];
for(const kind of ['followers','following'])document.getElementById(kind).onclick=e=>{
e.preventDefault(); const d=document.createElement('section');d.setAttribute('role','dialog');d.innerHTML='<h2>'+kind+'</h2><input placeholder="Search"><div id="rows"></div>'; document.body.append(d);
function render(){const q=d.querySelector('input').value;const rows=d.querySelector('#rows');rows.replaceChildren();
for(const n of (kind==='followers'?followers:following).filter(n=>n.includes(q))){
const r=document.createElement('div');r.innerHTML='<a href="/'+n+'/">'+n+'</a><button>Following</button>';rows.append(r);
r.querySelector('button').onclick=()=>{const c=document.createElement('div');c.setAttribute('role','dialog');c.innerHTML='<p>Unfollow ${ambiguous?'this person':'@'}'+(${ambiguous}?'':n)+'?</p><button>Unfollow</button><button>Cancel</button>';document.body.append(c);
c.querySelector('button').onclick=()=>{r.querySelector('button').textContent='Follow';c.remove();};c.querySelectorAll('button')[1].onclick=()=>c.remove();};
}}
d.querySelector('input').oninput=render;render();
};</script></body></html>`;
}
(async()=>{
const {instagramPage}=await import('../instagram.js');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'followback-test-'));
let browser;
try{
 const exe=process.env.CHROMIUM_PATH || chromium.executablePath();
 browser=await chromium.launchPersistentContext(temp,{headless:true,executablePath:exe,ignoreDefaultArgs:['--disable-extensions'],args:['--no-sandbox','--disable-extensions-except='+root,'--load-extension='+root]});
 let worker=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker',{timeout:15000});
 const id=new URL(worker.url()).host;
 const dashboard=await browser.newPage();
 const errors=[];dashboard.on('pageerror',err=>errors.push(err.message));
 await dashboard.goto('chrome-extension://'+id+'/dashboard.html');
 await dashboard.getByPlaceholder('your_username').fill('myaccount');
 await dashboard.locator('#options summary').click();
 await dashboard.locator('#exportAt').fill('2026-01-01T12:00');
 const makeRows=(names)=>names.map(value=>({string_list_data:[{value,href:'https://www.instagram.com/'+value+'/'}]}));
 const uploads=(followers,following)=>[{name:'followers_1.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(makeRows(followers)))},{name:'following.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({relationships_following:makeRows(following)}))}];
 dashboard.on('dialog',d=>d.accept());
 await dashboard.locator('#importFiles').setInputFiles(uploads(['alice','carl'],['alice','bob']));
 await dashboard.locator('#import').click();
 await dashboard.getByText('Imported 2 followers and 2 following.').waitFor();
 assert.equal(await dashboard.locator('#metric-nonFollowers').innerText(),'1');
 assert.equal(await dashboard.locator('#metric-lost').innerText(),'0');
 await dashboard.locator('#exportAt').fill('2026-01-02T12:00');
 await dashboard.locator('#importFiles').setInputFiles(uploads(['carl','dina'],['alice','bob']));
 await dashboard.locator('#import').click();
 await dashboard.waitForFunction(()=>document.getElementById('metric-lost').textContent==='1');
 await dashboard.locator('button.nav[data-view="lost"]').click();
 assert.equal(await dashboard.locator('.person-info a').innerText(),'@alice');
 await dashboard.reload();
 assert.equal(await dashboard.locator('#metric-lost').innerText(),'1');
 assert.equal(await dashboard.locator('#owner').isDisabled(),true);
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS: unpacked extension starts, import, detection, dashboard and local persistence');
 await dashboard.evaluate(()=>chrome.storage.local.set({'followback-diagnostic-v1':{owner:'myaccount',kind:'followers',at:'2026-01-02T12:00:00Z',expected:6,collected:['carl','dina'],unverified:['eve'],buttonConflicts:0,endVerified:true}}));
 await dashboard.reload();
 await dashboard.locator('#diagnostic').waitFor();
 await dashboard.locator('#options summary').click();
 await dashboard.locator('#importFiles').setInputFiles(uploads(['carl','dina','eve','fred','gina','hank'],['alice','bob']));
 await dashboard.locator('#compareDiagnostic').click();
 await dashboard.locator('#diagnostic-result').waitFor();
 assert.equal(await dashboard.locator('#diagnostic-missing').textContent(),'@eve\n@fred\n@gina\n@hank');
 assert.equal(await dashboard.locator('#diagnostic-rejected').textContent(),'@eve');
 assert.equal(await dashboard.locator('#metric-lost').innerText(),'1');
 assert.equal(await dashboard.locator('#metric-followers').innerText(),'2');
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS: incomplete scan diagnostic compares four missing usernames without changing the snapshot');
 const ig=await browser.newPage();
 let html=fixture();
 await ig.route('https://www.instagram.com/**',route=>route.fulfill({status:200,contentType:'text/html',body:html}));
 await ig.goto('https://www.instagram.com/myaccount/');
 let out;
 // Playwright only takes a single argument; wrap the injected function via its source.
 const invoke=(command,args)=>ig.evaluate(({source,command,args})=>Function('return ('+source+')')()(command,args),{source:instagramPage.toString(),command,args});
 await ig.reload();out=await invoke('scan',{owner:'myaccount',kind:'followers'});
 assert.equal(out.ok,true,out.message);assert.deepEqual(out.items.map(x=>x.username),['alice','carl']);
 await ig.reload();out=await invoke('scan',{owner:'myaccount',kind:'following'});
 assert.equal(out.ok,true,out.message);assert.deepEqual(out.items.map(x=>x.username),['alice','bob']);
 await ig.reload();out=await invoke('unfollow',{owner:'myaccount',target:'bob'});
 assert.equal(out.ok,true,out.message);console.log('PASS: complete scan and exact-row individual unfollow with verified confirmation');
 html=fixture(true,true);await ig.reload();out=await invoke('unfollow',{owner:'myaccount',target:'bob'});
 assert.equal(out.ok,false);assert.equal(out.manual,true);assert.equal(await ig.getByRole('button',{name:'Unfollow',exact:true}).count(),1);
 console.log('PASS: ambiguous confirmation left untouched for manual review');
 html=fixture(true,false,true);await ig.reload();out=await invoke('scan',{owner:'myaccount',kind:'followers'});
 assert.equal(out.ok,true,out.message);assert.deepEqual(out.items.map(x=>x.username),['alice','carl']);
 console.log('PASS: modern profile layout without header or anchor count controls');
}finally{if(browser)await browser.close();fs.rmSync(temp,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
