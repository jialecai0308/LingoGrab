const http=require('node:http'), fs=require('node:fs/promises'), path=require('node:path');
const assert=require('node:assert/strict'), {createHash}=require('node:crypto');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const publicOrigin='https://lingograb.com';
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
  try{
    const bytes=await fs.readFile(file);
    const type={'.html':'text/html','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml'}[path.extname(file)];
    res.setHeader('Content-Type',type||'application/octet-stream');
    res.end(bytes);
  }catch{res.writeHead(404).end()}
});
(async()=>{
  const {isolatePage}=await import('../ci/browser-fixtures.mjs');
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch();
  const base='http://127.0.0.1:'+server.address().port;
  try{
    const map=await fs.readFile('sitemap.xml','utf8');
    const paths=[...map.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname);
    assert.equal(paths.length,13);
    for(const width of [360,1366]){
      const page=await browser.newPage({viewport:{width,height:840}});
      page.setDefaultTimeout(7000);
      await isolatePage(page);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(base);
      await page.locator('#study #answer').waitFor();
      const icon=await page.locator('link[rel=icon]').evaluate(a=>a.href);
      assert.equal(await page.locator('nav[aria-label="使用指南"] a').count(),3);
      for(const p of paths.slice(1)){
        const response=await page.goto(base+p);
        assert.equal(response.status(),200);
        assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),publicOrigin+p);
        assert.equal(await page.locator('link[rel=icon]').evaluate(a=>a.href),icon);
        const alts=await page.locator('link[hreflang]').evaluateAll(links=>links.map(a=>new URL(a.href).pathname));
        assert.equal(alts.length,5);
        assert.ok(alts.includes(p)&&alts.every(a=>paths.includes(a)));
        assert.equal(await page.locator('h1').count(),1);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,p);
        if(process.env.LG_GUIDE_SHOTS && p.endsWith('article-flashcards.html')&&p.includes('zh-hans')){
          await page.screenshot({path:'/tmp/lg-guide-'+width+'.png',fullPage:true});
        }
        await page.locator('.action').click();
        await page.locator(p.endsWith('import-vocabulary.html')?'#ownShelf button':'#importText').first().waitFor();
      }
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS 12 guide routes, languages and controls at '+width);
    }
    const page=await browser.newPage();
    await isolatePage(page);
    await page.goto(base);
    for (const lang of ['en','fr']){
      const file='data/tatoeba-corpus-'+lang+'.json';
      const expected=createHash('sha256').update(await fs.readFile(file)).digest('hex');
      assert.equal(await page.evaluate(lang=>corpusHashes[lang],lang),expected);
      await page.evaluate(lang=>loadCorpusDeck(DECKS[lang+'-context']),lang);
      await page.waitForFunction(async file=>!!await caches.match(file),file,{timeout:5000});
    }
    let downloads=0;
    await page.route('**/data/tatoeba-corpus-*.json',r=>{downloads++;return r.abort()});
    await page.reload();
    await page.locator('#study #answer').waitFor({timeout:5000});
    for(const lang of ['en','fr'])assert.equal(await page.evaluate(async lang=>{
      const deck=DECKS[lang+'-context'];
      await loadCorpusDeck(deck);
      return hasFullDeck(deck);
    },lang),true);
    assert.equal(downloads,0);
    console.log('PASS repeat visit with both corpus downloads unavailable');
  }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
