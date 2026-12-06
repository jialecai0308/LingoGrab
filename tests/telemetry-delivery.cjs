const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 let posted=[],dropped=false;
 const api=http.createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization, X-Admin-Key');
  if(req.method==='OPTIONS'){res.writeHead(204).end();return}
  if(req.url==='/api/track'){let body='';for await(const c of req)body+=c;posted.push(JSON.parse(body));res.setHeader('Content-Type','application/json');res.end(JSON.stringify(dropped?{ok:true,dropped:'test_storage_error'}:{ok:true,accepted:posted.at(-1).events.length}));return}
  res.writeHead(404).end();
 });
 await new Promise(r=>api.listen(0,'127.0.0.1',r));const target='http://127.0.0.1:'+api.address().port,root=path.resolve(__dirname,'..');
 const site=http.createServer(async(req,res)=>{try{const f=path.resolve(root,'.'+(req.url.split('?')[0]==='/'?'/index.html':req.url.split('?')[0]));if(!f.startsWith(root+path.sep))throw Error();let bytes=fs.readFileSync(f);if(f.endsWith('index.html'))bytes=Buffer.from(bytes.toString().replaceAll('https://www.getyuli.com',target));res.setHeader('Content-Type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'application/javascript':'text/plain');res.end(bytes)}catch{res.writeHead(404).end()}});
 await new Promise(r=>site.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+site.address().port;
 const b=await chromium.launch({executablePath:process.env.LG_CHROME_PATH});
 try{for(const width of [320,390,1280]){
  posted=[];const context=await b.newContext({viewport:{width,height:900},hasTouch:width<600}),p=await context.newPage(),errors=[];
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await p.goto(url,{waitUntil:'networkidle'});const id=await p.evaluate(()=>deviceId());
  assert.equal(posted.flatMap(x=>x.events).filter(x=>x.e==='lg_study_start').length,0,'merely opening a question is not a study start');
  await p.locator('#answer').fill('private-answer-marker');await p.locator('#checkBtn').click();
  await p.locator('#answer').fill(await p.evaluate(()=>card().c.target));await p.locator('#checkBtn').click();
  await p.getByRole('button',{name:'设置学习偏好',exact:true}).click();await p.getByRole('button',{name:'保存并回到今天',exact:true}).click();await p.locator('[data-screen=library]:visible').first().click();await p.waitForTimeout(300);
  const before=posted.flatMap(x=>x.events),pvBefore=before.filter(x=>x.e==='lg_pv').length;
  assert.equal(before.filter(x=>x.e==='lg_study_start').length,1);assert.equal(before.filter(x=>x.e==='lg_study_submit').length,2);assert.equal(before.filter(x=>x.e==='lg_session_complete').length,1);
  assert.ok(before.some(x=>x.e==='lg_view'&&x.l==='library'));assert.ok(before.some(x=>x.e==='lg_transport'&&x.l==='fetch_v1'));assert.equal(JSON.stringify(posted).includes('private-answer-marker'),false);
  await p.reload({waitUntil:'networkidle'});assert.equal(await p.evaluate(old=>deviceId()===old,id),true);
  const after=posted.flatMap(x=>x.events);assert.equal(new Set(posted.map(x=>x.v)).size,1);assert.equal(after.filter(x=>x.e==='lg_pv').length,pvBefore+1,'reload is one real view, not two automatic route renders');assert.equal(after.filter(x=>x.e==='lg_study_start').length,1);
  dropped=true;const n=posted.length;assert.equal(await p.evaluate(()=>sendTelemetry([{e:'lg_transport',l:'fetch_v1'}])),false);assert.equal(posted.length,n+1,'a rejected receipt is not blindly resent');dropped=false;
  await p.goto(url+'/admin.html',{waitUntil:'networkidle'});await p.evaluate(()=>{const d=demoDataBeijing();Object.assign(d.overview,{uv:3,uvHumans:2,uvPeople:1,pv:16,pvHumans:6,avgPvPerVisitor:5.3,avgPvPerVisitorHumans:3,avgPvPerVisitorPeople:6});d.dataHealth.collection={repairDay:'2026-12-06',transportFirstSeen:'',historyMayBeIncomplete:true};d.cardActivity={submissions:0,completions:0};for(const [mode,count]of [['all',3],['humans',2],['people',1]])d.funnelByMode[mode]=[['visit','访问产品',count],['content','浏览内容路线',0],['start','开始学习',0],['complete','完成一轮',0]].map(([key,label,count])=>({key,label,count,strict:true}));apply(d,false)});
  const values=()=>p.locator('#overview .value').allTextContents();assert.deepEqual((await values()).slice(0,2),['2','6']);assert.ok((await p.locator('#analyticsCoverage').innerText()).includes('漏记'));assert.deepEqual(await p.locator('#funnel .funnel-value').allTextContents(),['2','—','—','—']);assert.deepEqual(await p.locator('#cardActivity .value').allTextContents(),['—','—']);
  await p.locator('[data-audience=people]').click();assert.deepEqual((await values()).slice(0,2),['1','6']);assert.ok((await p.locator('#overview .card').nth(1).innerText()).includes('6.0'));
  await p.locator('[data-audience=all]').click();assert.deepEqual((await values()).slice(0,2),['3','16']);
  assert.deepEqual(errors.filter(x=>/CORS|credentials|blocked by/i.test(x)),[]);assert.deepEqual(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  console.log('PASS real cross-origin delivery, stable anonymous ID, per-card/trial events and dashboard cohorts at '+width+'px');await context.close();
 }}finally{await b.close();site.close();api.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
