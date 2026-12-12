const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const {chromium} = require('playwright');
const JSZip = require('../assets/vendor/jszip.min.js');

const root = path.join(__dirname, '..');
const sentence = 'Tomorrow I will follow up with the supplier.';
const boundary = 'I will leave this part in the book.';
const other = 'We can pack light and leave early.';
async function fixture(encrypted = false) {
  const z = new JSZip();
  z.file('mimetype', 'application/epub+zip');
  z.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="Book/main.opf"/></rootfiles></container>');
  z.file('Book/main.opf', '<package><metadata><title>Test book</title></metadata><manifest><item id="b" href="second.xhtml" media-type="application/xhtml+xml"/><item id="a" href="first%20chapter.xhtml" media-type="application/xhtml+xml"/><item id="toc" href="toc.xhtml" properties="nav" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>');
  z.file('Book/toc.xhtml', '<html><nav><a href="first%20chapter.xhtml">Work</a><a href="second.xhtml">Travel</a></nav></html>');
  z.file('Book/first chapter.xhtml', '<html><body><p>'+sentence+'</p><p>'+boundary.repeat(140)+'</p></body></html>');
  z.file('Book/second.xhtml', '<html><body><script>not reading material</script><img src="https://fixtures.invalid/image"/><p>'+other+'</p></body></html>');
  if (encrypted) z.file('META-INF/encryption.xml','<encryption><CipherReference URI="Book/first%20chapter.xhtml"/><CipherReference URI="Book/second.xhtml"/></encryption>');
  return {name:'Book.epub',mimeType:'application/epub+zip',buffer:await z.generateAsync({type:'nodebuffer',compression:'DEFLATE'})};
}

(async () => {
  const {isolatePage} = await import('../ci/browser-fixtures.mjs');
  const server = http.createServer(async (req, res) => {
    const file = path.resolve(root, '.' + new URL(req.url, 'http://local').pathname.replace(/^\/$/,'/index.html'));
    if (!file.startsWith(root+path.sep)) return res.writeHead(404).end();
    try {
      const body = await fs.readFile(file);
      res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const browser = await chromium.launch({executablePath:process.env.LG_CHROME_PATH});
  try {
    for (const width of [390, 1280]) {
      const p = await browser.newPage({viewport:{width,height:840}});
      const payloads = [], resourceRequests = [];
      await isolatePage(p);
      p.on('request',r=>{if(r.url().includes('fixtures.invalid/image')) resourceRequests.push(r.url());});
      await p.route('**/api/pickup', route => {
        payloads.push(route.request().postDataJSON());
        return route.fulfill({json:{content:JSON.stringify([{target:'pack light',meaning:'轻装出行',example:other,translation:'我们可以轻装出行，早点出发。',lang:'en'}])}});
      });
      await p.goto('http://127.0.0.1:'+server.address().port);
      await p.evaluate(()=>go('import'));
      const source=p.locator('#importText'), excerpt=p.locator('#bookExcerpt'), picker=p.locator('#bookFile');
      await source.fill('Keep my existing draft.');
      await p.getByRole('button',{name:'导入书籍'}).click();
      await picker.setInputFiles(await fixture());
      await p.waitForFunction(()=>document.getElementById('bookExcerpt').value.includes('follow up'));
      assert.deepEqual(await p.locator('#bookChapter option').allTextContents(),['Work','Travel']);
      assert.ok(await p.locator('#bookPart option').count()>1);
      assert.ok((await excerpt.inputValue()).length<=3000);
      await p.keyboard.press('Escape');
      assert.equal(await source.inputValue(),'Keep my existing draft.');
      await p.locator('#openBook').click();
      await p.locator('#bookChapter').selectOption('1');
      await p.waitForFunction(s=>document.getElementById('bookExcerpt').value===s,other);
      await p.locator('#bookUse').click();
      assert.equal(await source.inputValue(),other);
      assert.equal(payloads.length,0);
      assert.equal(resourceRequests.length,0);
      await p.locator('#aiAnalyseBtn').click();
      await p.locator('#candidates [data-add-practice]').click();
      assert.equal(payloads.length,1);
      assert.equal(payloads[0].text,other);
      assert.ok(!JSON.stringify(payloads[0]).includes(boundary));
      assert.equal(await p.locator('#answer').isVisible(),true);
      await p.locator('#answer').fill('pack light');
      await p.locator('#answer').press('Enter');
      await p.waitForFunction(()=>document.querySelector('#feedback')?.textContent.includes('答对'));
      await p.evaluate(()=>go('import'));
      await p.locator('#openBook').click();
      await picker.setInputFiles(await fixture(true));
      await p.getByText('这本书的正文受保护。可以粘贴你能复制的书摘。').waitFor();
      await picker.setInputFiles({name:'Notes.txt',mimeType:'text/plain',buffer:Buffer.from(sentence)});
      await p.waitForFunction(str=>document.getElementById('bookExcerpt').value===str,sentence);
      await p.locator('#bookUse').click();
      assert.equal(await source.inputValue(),sentence);
      await p.close();
    }
    for (const isMini of [false,true]) {
      const p=await browser.newPage({viewport:{width:390,height:844}});await isolatePage(p);
      if(isMini)await p.addInitScript(()=>{window.xhs={launchOptions:{miniToolEnv:{buildVersion:9490000}},miniTool:{getStorage:async({key})=>({data:sessionStorage.getItem(key)}),setStorage:async({key,data})=>{sessionStorage.setItem(key,data);return {errMsg:'setStorage:ok'}}}}});
      const start=async()=>{await p.locator(isMini?'[data-view="library"]':'button[data-screen="library"]:visible').first().click()};
      await p.goto('http://127.0.0.1:'+server.address().port+(isMini?'/minitool/dist/index.html':'/'));await start();
      await p.getByRole('button',{name:'＋ 导入词书'}).click();await p.locator('#wlName').fill('旅行随身词书');
      await p.locator('#wlRows').fill('pack light  轻装出行\n');await p.locator('#wlSave').click();await p.getByText('轻装出行',{exact:true}).first().waitFor();
      await p.getByRole('dialog',{name:'旅行随身词书'}).getByRole('button',{name:'关闭',exact:true}).click();await p.reload();await start();
      await p.getByRole('button',{name:'旅行随身词书'}).click();assert.equal(await p.locator('#wlItems li').count(),1);
      await p.locator('#wlPractice').click();await p.locator('#answer').fill('pack light');await p.locator('#answer').press('Enter');
      await p.waitForFunction(()=>document.querySelector('#feedback')?.textContent.includes('答对'));
      await start();await p.getByRole('button',{name:'＋ 导入词书'}).click();
      const rows='word,meaning\n"pack light","轻装出行"\nfollow up,跟进';
      if(!isMini)await p.locator('#wlFileSlot input').setInputFiles({name:'旅行随身词书.csv',mimeType:'text/csv',buffer:Buffer.from(rows)});
      else{await p.locator('#wlName').fill('旅行随身词书');await p.locator('#wlRows').fill(rows)}
      await p.locator('#wlSave').click();await p.waitForFunction(()=>document.querySelectorAll('#wlItems li').length===2);
      await p.locator('#wlFind').fill('跟进');assert.equal(await p.locator('#wlItems li').count(),1);
      await p.close();
    }
    {
      const p=await browser.newPage({viewport:{width:390,height:844}});await isolatePage(p);
      const feed='https://feed.example.org/english',transcript='https://feed.example.org/ep.vtt';let version=1;
      await p.route(feed,route=>route.fulfill({contentType:'application/xml',headers:{'access-control-allow-origin':'*'},body:
        '<rss xmlns:podcast="https://podcastindex.org/namespace/1.0"><channel><title>Travel English</title><item><title>Trip '+version+'</title><guid>ep1</guid><description>We can pack light and leave early.</description><enclosure type="audio/mpeg" url="https://feed.example.org/episode.mp3"/><podcast:transcript type="text/vtt" url="'+transcript+'"/></item><item><title>Duplicate</title><guid>ep1</guid><description>Same item.</description></item></channel></rss>'}));
      await p.route(transcript,route=>route.fulfill({headers:{'access-control-allow-origin':'*'},body:'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nI will follow up with the hotel tomorrow.'}));
      await p.goto('http://127.0.0.1:'+server.address().port);await p.evaluate(()=>go('import'));
      await p.locator('#openFeeds').click();await p.locator('#feedUrl').fill(feed);await p.locator('#feedAdd button').click();
      await p.locator('#feedResult').waitFor();assert.equal(await p.locator('#feedItems option').count(),1);assert.equal(await p.locator('#feedKind').innerText(),'节目简介');
      await p.locator('#feedTranscript').click();await p.waitForFunction(()=>document.querySelector('#feedKind').textContent==='节目逐字稿');
      await p.locator('#feedUse').click();assert.equal(await p.locator('#importText').inputValue(),'I will follow up with the hotel tomorrow.');
      version=2;await p.reload();await p.evaluate(()=>go('import'));await p.locator('#openFeeds').click();
      await p.waitForFunction(()=>document.querySelector('#feedItems option')?.textContent==='Trip 2');
      await p.locator('#feedRemove').click();assert.equal(await p.locator('#feedSaved').isVisible(),false);await p.close();
    }
    if (process.env.LG_SAMPLE_EPUB) {
      const p = await browser.newPage();
      await isolatePage(p);
      await p.goto('http://127.0.0.1:'+server.address().port);
      await p.evaluate(()=>go('import'));
      await p.locator('#openBook').click();
      await p.locator('#bookFile').setInputFiles(process.env.LG_SAMPLE_EPUB);
      await p.waitForFunction(()=>document.getElementById('bookExcerpt').value.includes('Alice'));
      const chapter = await p.locator('#bookChapter option:checked').innerText();
      const count = await p.locator('#bookChapter option').count();
      assert.match(chapter,/Down the Rabbit-Hole/i);
      assert.ok(count>=12);
      console.log('Real Gutenberg EPUB: '+count+' sections; opened '+chapter+'; '+await p.locator('#bookPart option').count()+' passages');
      await p.close();
    }
    // Exercise the packaged mini-tool with isolated platform fixtures, including a stored long draft.
    const mini = await browser.newPage({viewport:{width:390,height:844}});
    await isolatePage(mini);
    await mini.addInitScript(() => {
      window.capturedSources = [];
      let saved = '';
      window.xhs = {launchOptions:{miniToolEnv:{buildVersion:9490000}},miniTool:{
        getStorage:async()=>({data:saved}),setStorage:async({data})=>{saved=data;return {errMsg:'setStorage:ok'};}
      },AI:{createModel:()=>({generateText:async({messages})=>{
        const {source} = JSON.parse(messages[1].content);
        window.capturedSources.push(source);
        return {choices:[{message:{content:JSON.stringify([{target:'pack light',example:'We can pack light and leave early.',meaning:'轻装出行',translation:'我们可以轻装出行，早点出发。'}])}}]};
      }})}};
    });
    await mini.goto('http://127.0.0.1:'+server.address().port+'/minitool/dist/index.html');
    const original = (sentence+' ').repeat(70)+other;
    await mini.locator('#sourceText').fill(original);
    assert.ok(await mini.locator('#excerptSelect option').count()>1);
    await mini.locator('#excerptSelect').selectOption({index:1});
    await mini.locator('#generateSource').click();
    await mini.locator('#addAndPractice').click();
    let sent = await mini.evaluate(()=>window.capturedSources);
    assert.equal(sent.length,1);
    assert.ok(sent[0].includes(other) && sent[0].length<=3000 && sent[0]!==original);
    assert.ok(await mini.locator('#answer').isVisible());
    await mini.close();
    console.log('PASS book import at 390 and 1280: spine, chapters, excerpts, cancel, local-only preview, cloze, DRM and TXT');
  } finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
})().catch(error=>{console.error(error);process.exitCode=1;});
