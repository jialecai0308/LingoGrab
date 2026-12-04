const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  try {
    if (!file.startsWith(root + path.sep)) throw new Error('Invalid file');
    const data = await fs.readFile(file);
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch {
    response.writeHead(404).end();
  }
});

async function verify(browser, url, width) {
  const page = await browser.newPage({ viewport: { width, height: 850 }, hasTouch: width < 600 });
  const browserErrors = [];
  const votes = [];
  const ai = [];
  let smartFailure = 'model_timeout';
  let smartRequests = 0;
  page.on('pageerror', error => browserErrors.push(error.message));
  const { isolatePage } = await import('../ci/browser-fixtures.mjs');
  await isolatePage(page);
  await page.route('**/api/track', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/feedback', route => {
    votes.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/pickup', route => {
    const payload=route.request().postDataJSON();
    if(payload.task==='recommend'){
      smartRequests++;
      if(smartFailure)return route.fulfill({status:smartFailure==='model_timeout'?504:503,json:{error:smartFailure}});
      return route.fulfill({json:{content:JSON.stringify(['follow up','check in','move forward','touch base','keep track'].map(target=>({target,lang:'en',meaning:'沟通协作',example:`We should ${target} after the meeting.`,level:'B1',reason:'协作高频'})))}});
    }
    ai.push(payload);
    return route.fulfill({ json: { content: '补充例句：Send me an update after the meeting.' } });
  });

  try {
    assert.equal((await page.goto(url)).status(), 200);
    const choice = page.locator('#choiceOptions');
    await choice.waitFor({ state: 'visible' });
    const target = await page.evaluate(() => card().c.target);
    await choice.locator('button').filter({ hasNotText: new RegExp('^' + target + '$') }).first().click();
    const answer = page.locator('#answer');
    const blank = page.locator('#cloze .blank');
    assert.equal(await blank.textContent(), target, 'a wrong choice reveals the word');
    await answer.fill(target.slice(0, 1));
    assert.equal(await blank.textContent(), '?', 'the first retry character clears the answer in the sentence');
    assert.ok(!(await answer.getAttribute('placeholder')).includes(target));
    await answer.fill('');
    assert.equal(await blank.textContent(), '?', 'deleting the draft does not reveal the answer again');
    await answer.fill(target);
    await page.getByRole('button', { name: '提交答案', exact: true }).click();
    assert.equal(await blank.textContent(), target, 'successful submission completes the sentence');
    await page.getByRole('button', { name: '设置学习偏好', exact: true }).click();
    await page.getByRole('button', { name: '保存并回到今天' }).click();

    assert.equal(await page.locator('#todayMore').evaluate(el => el.open), false);
    assert.ok(await page.getByRole('button', { name: '继续练习', exact: true }).isVisible());
    // Use a fixed curated card to verify the copy and a known accepted synonym.
    await page.evaluate(() => {
      beginQueue([{ type: 'deck', deckId: 'en-b1', id: 'en-update' }], { route: 'today' });
      go('study');
    });
    await answer.fill('updation');
    await answer.press('Enter');
    const feedback = page.locator('#feedback');
    const explanation = await page.evaluate(() => card().c.explanation);
    assert.equal((await feedback.innerText()).split(explanation).length - 1, 1);
    assert.equal(await page.locator('#feedback h3').textContent(), '本题目标是 update');
    assert.equal(await page.getByRole('button', { name: '有帮助', exact: true }).isVisible(), false);
    await page.locator('.feedback-rating summary').click();
    await page.getByRole('button', { name: '有帮助', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#reactionStatus')?.textContent === '已收到，谢谢');
    assert.equal(votes[0].meta.rating, 'like');
    assert.equal(await page.getByRole('button', { name: '有帮助', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#aiExtra').isVisible(), false);
    if (process.env.LG_SCREENSHOT && width < 600) await feedback.screenshot({ path: process.env.LG_SCREENSHOT });
    await page.getByRole('button', { name: '问 AI', exact: true }).click();
    await page.getByText('补充例句：Send me an update after the meeting.', { exact: false }).waitFor();
    assert.equal(ai[0].task, 'explain');
    assert.equal(ai[0].userAnswer, 'updation');
    assert.equal(await page.locator('#reactionStatus').textContent(), '已收到，谢谢');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const toolbar = await page.locator('.feedback-tools').boundingBox();
    assert.ok(toolbar.height <= 48, 'secondary controls share one row');
    assert.ok(await page.getByRole('button', { name: '没帮助', exact: true }).isVisible());

    await answer.fill('report');
    assert.equal(await blank.textContent(), '?');
    await answer.press('Enter');
    assert.equal(await blank.textContent(), 'report');
    assert.equal(await page.locator('#feedback h3').textContent(), '也可以这样说：report');
    assert.equal(await page.evaluate(() => state.studyRecords['deck:en-b1:en-update'].lastResult), 'retried');
    await page.locator('.feedback-rating summary').click();
    const like = page.getByRole('button', { name: '有帮助', exact: true });
    await like.press('Enter');
    await page.waitForFunction(() => document.querySelector('#reactionStatus')?.textContent === '已收到，谢谢');
    assert.equal(votes.length, 2, 'Enter on the vote button does not advance the question');
    assert.equal(await page.locator('#feedback h3').textContent(), '也可以这样说：report');
    // Word boundaries are represented without exposing the target while typing a retry.
    await page.evaluate(() => {
      const c=DECKS['en-b1'].cards.find(c=>c.target.split(/\s+/).length>1);
      beginQueue([{type:'deck',deckId:'en-b1',id:c.id}],{route:'book',deckId:'en-b1'}); go('study');
    });
    const phrase=await page.evaluate(()=>card().c.target);
    const slots=page.locator('#cloze .blank');
    assert.equal(await slots.count(), phrase.split(/\s+/).length);
    assert.equal((await slots.allTextContents()).join('').trim(), '');
    await answer.fill('wrong-answer'); await answer.press('Enter');
    assert.equal((await slots.allTextContents()).join(' '), phrase);
    await answer.fill(phrase.slice(0,1));
    assert.equal((await slots.allTextContents()).join('').trim(), '');
    await answer.fill(phrase); await answer.press('Enter');
    const completedKey=await page.evaluate(()=>card().key);
    await page.locator('#nextBtn').click();
    await page.locator('#continueBookBtn').click();
    assert.ok(await answer.isVisible());
    assert.ok(!(await page.evaluate(()=>studyQueue.map(refKey))).includes(completedKey));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    assert.equal(await page.evaluate(()=>{const el=document.createElement('div');el.innerHTML=clozeMarkup('A ___ test','?',"follow-up");return el.querySelectorAll('.blank').length}),1);
    assert.equal(await page.evaluate(()=>{const el=document.createElement('div');el.innerHTML=clozeMarkup('A ___ test','<img src=x onerror=alert(1)>');return el.querySelectorAll('img').length}),0);
    // Every catalog book must open a preview, including corpus books without previewSeeds.
    const ids = await page.evaluate(() => Object.keys(DECKS));
    for (const id of ids) {
      await page.evaluate(id => { currentScope='system'; currentFilter=DECKS[id].lang; go('library'); }, id);
      await page.locator(`[data-library-deck="${id}"]`).click();
      assert.equal(await page.locator('#deckDetailModal').isVisible(), true, `${id} preview opens`);
      assert.ok(await page.locator('#deckSamples span').count(), `${id} preview contains real examples`);
      await page.evaluate(() => closeDeckDetail());
    }
    await page.evaluate(() => openDeckDetail('en-context'));
    await page.locator('#deckDetailStart').click();
    await page.locator('#choiceOptions').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => card().ref.deckId), 'en-context');
    await page.evaluate(()=>go('smart'));
    await page.locator('#smartGoal').fill('汇报项目进展');
    const pickedBefore=await page.evaluate(()=>state.picked.length);
    for(const [code,message] of [['model_timeout','响应超时'],['model_busy','服务繁忙'],['invalid_model_output','内容不完整']]){
      smartFailure=code;
      await page.locator('#smartRecommendBtn').click();
      await page.locator('#smartFailureMessage').waitFor({state:'visible'});
      assert.ok((await page.locator('#smartFailureMessage').innerText()).includes(message));
      if(process.env.LG_SMART_SCREENSHOT&&width===320&&code==='model_timeout')await page.screenshot({path:process.env.LG_SMART_SCREENSHOT,fullPage:true});
      assert.equal(await page.locator('#smartGoal').inputValue(),'汇报项目进展');
      assert.equal(await page.locator('#smartRecommendBtn').isDisabled(),false);
      assert.equal(await page.evaluate(()=>state.picked.length),pickedBefore);
    }
    smartFailure=null;
    await page.locator('#retrySmartBtn').click();
    await page.locator('#smartCandidates .candidate').first().waitFor();
    assert.equal(await page.locator('#smartCandidates .candidate').count(),5);
    assert.equal(smartRequests,4);
    await page.locator('#smartCandidates [data-add-all]').click();
    assert.equal(await page.evaluate(()=>state.picked.length),pickedBefore+5);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('pickup-mvp-state')).picked.length),pickedBefore+5);
    assert.equal(await page.evaluate(()=>{state.dailyActivity={};return dueRefs().filter(ref=>ref.type==='picked').length}),5);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    const favicon = await page.locator('link[rel="icon"]').first().getAttribute('href');
    assert.equal((await page.request.get(new URL(favicon, url).href)).status(), 200);
    await page.goto(new URL('admin.html', url).href);
    assert.equal(await page.locator('link[rel="icon"]').first().getAttribute('href'), favicon);
    assert.deepEqual(browserErrors, []);
    console.log(`PASS practice feedback at ${width}px`);
  } finally {
    await page.close();
  }
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.LG_CHROME_PATH });
    await verify(browser, url, 320);
    await verify(browser, url, 1280);
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
