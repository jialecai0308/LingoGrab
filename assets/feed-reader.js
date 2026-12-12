(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const storeKey = 'lingograb-feeds-v1';
  const bbc = 'https://podcasts.files.bbci.co.uk/p02pc9tn.rss';
  const nasa = 'https://www.nasa.gov/feed/';
  const dialog = $('feedDialog');
  const status = text => { $('feedStatus').textContent = text; };
  let items = [], parts = [], activeUrl = '', revision = 0, controller;
  function publicAddress(raw) {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        !url.hostname.includes('.') || !/[a-z]{2,}$/i.test(url.hostname) ||
        /\.(localhost|local|internal|test|invalid)$/i.test(url.hostname)) throw Error('请填写公开的 HTTPS 订阅地址。');
    url.hash = '';
    return url.href;
  }
  function saved() {
    try { const list = JSON.parse(localStorage.getItem(storeKey) || '[]'); return Array.isArray(list) ? list : []; }
    catch { return []; }
  }
  function write(list) { localStorage.setItem(storeKey, JSON.stringify(list)); }
  function options(select, pairs) {
    select.replaceChildren(...pairs.map(([value,label]) => new Option(label,value)));
  }
  function drawSources() {
    options($('feedSources'), [['','选择订阅'],...saved().map(s => [s.url,s.title])]);
    $('feedSources').value = activeUrl;
    $('feedSaved').hidden = saved().length === 0;
  }
  function reset() {
    revision++;
    if (controller) controller.abort();
    controller = new AbortController();
    items = []; parts = []; $('feedResult').hidden = true; $('feedText').value = ''; status('');
    return revision;
  }
  async function read(url, signal) {
    const response = await fetch(publicAddress(url), {credentials:'omit', referrerPolicy:'no-referrer',signal,cache:'no-cache'});
    if (!response.ok) throw Error('来源暂时无法访问。');
    const limit = 6 * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > limit) throw Error('订阅文件过大。');
    const reader = response.body.getReader(), decoder = new TextDecoder(), text = [];
    let total = 0;
    try {
      for (;;) {
        const {done,value} = await reader.read(); if (done) break;
        total += value.byteLength;
        if (total > limit) { await reader.cancel(); throw Error('订阅文件过大。'); }
        text.push(decoder.decode(value,{stream:true}));
      }
      text.push(decoder.decode()); return text.join('');
    } finally { reader.releaseLock(); }
  }
  function plain(html) {
    const t = document.createElement('template'); t.innerHTML = html;
    t.content.querySelectorAll('script,style,noscript,iframe,svg,form').forEach(n=>n.remove());
    t.content.querySelectorAll('br,p,li,div,section,h1,h2,h3,h4').forEach(n=>n.append('\n'));
    return (t.content.textContent || '').replace(/[^\S\n]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  }
  function parse(xml) {
    const doc = new DOMParser().parseFromString(xml,'application/xml');
    if (doc.querySelector('parsererror')) throw Error('请输入 RSS 或 Atom 订阅地址。');
    const channel = doc.documentElement.localName==='feed'?doc.documentElement:doc.querySelector('channel');
    if (!channel) throw Error('这个链接没有提供 RSS 或 Atom 订阅。');
    const child = (node,tag) => Array.from(node.children).find(e=>e.localName===tag);
    const content = (node,tag) => {const e=child(node,tag);if(!e)return '';return e.children.length?e.innerHTML:e.textContent};
    const label = plain(content(channel,'title')), seen = new Set(), entries=[];
    for (const node of Array.from(channel.children).filter(n=>['item','entry'].includes(n.localName))) {
      const title = plain(content(node,'title')), id = content(node,'guid')||content(node,'id')||content(node,'link')||title;
      if (!title || seen.has(id)) continue;
      const podcast=Array.from(node.children).some(n=>n.localName==='enclosure'&&/^audio\//i.test(n.getAttribute('type')||''));
      const article=content(node,'encoded')||content(node,'content'), description=content(node,'description')||content(node,'summary');
      const transcript=Array.from(node.children).filter(n=>n.localName==='transcript'&&/^https:\/\//.test(n.getAttribute('url')||'')).find(n=>['text/plain','text/vtt','application/x-subrip','application/srt'].includes(n.getAttribute('type')));
      const text=plain(article || description); if(!text&&!transcript)continue;
      seen.add(id);entries.push({title,text,kind:podcast?'节目简介':article?'文章正文':'文章摘要',transcript:transcript&&{url:transcript.getAttribute('url'),type:transcript.getAttribute('type')}});
      if(entries.length===25)break;
    }
    if (!entries.length) throw Error('这个订阅暂时没有可用的文字。');
    return {title:label,entries};
  }
  function preview(text,kind){
    parts=window.LingoGrabPassages.split(text);$('feedKind').textContent=kind;
    options($('feedPart'),parts.map((v,i)=>[String(i),'第 '+(i+1)+' 段 / '+parts.length]));
    $('feedPart').hidden=parts.length<2;$('feedText').value=parts[0]||'';
    $('feedUse').disabled=!parts.length;
  }
  function selectItem() {
    revision++;if(controller)controller.abort();controller=new AbortController();
    const item=items[Number($('feedItems').value)];if(!item)return;
    $('feedTranscript').hidden=!item.transcript; $('feedTranscript').disabled=false;
    preview(item.text,item.kind);status('');
  }
  async function load(raw, subscribe) {
    const id = reset(); let url;
    try{url=publicAddress(raw.trim())}catch{status('请填写公开的 HTTPS 订阅地址。');return}
    status('正在读取订阅…');const request=controller;const timer=setTimeout(()=>request.abort(),18000);
    try {
      const data=parse(await read(url,request.signal)); if(id!==revision)return;
      if(subscribe) {
        const list=saved().filter(s=>s.url!==url);list.unshift({url,title:data.title||new URL(url).hostname});write(list);
      }
      activeUrl=url;items=data.entries;drawSources();options($('feedItems'),items.map((row,i)=>[String(i),row.title]));
      $('feedResult').hidden=false;selectItem();
    }catch(e){
      if(id!==revision)return;
      status(/[\u3400-\u9fff]/.test(e.message)?e.message:'暂时无法读取。部分订阅限制网页访问，可以粘贴原文。');
    }finally{clearTimeout(timer)}
  }
  $('openFeeds').onclick=()=>{
    drawSources();$('feedUrl').value='';dialog.showModal();
    const known=saved(); if(known.length)load(known.some(s=>s.url===activeUrl)?activeUrl:known[0].url,false);
    else{reset();activeUrl=''}
  };
  $('feedClose').onclick=()=>dialog.close();
  dialog.addEventListener('close',reset);
  $('feedAdd').onsubmit=e=>{e.preventDefault();load($('feedUrl').value,true)};
  $('feedBBC').onclick=()=>load(bbc,true);$('feedNASA').onclick=()=>load(nasa,true);
  $('feedSources').onchange=function(){if(this.value)load(this.value,false)};
  $('feedRefresh').onclick=()=>{const url=$('feedSources').value;if(url)load(url,false)};
  $('feedRemove').onclick=()=>{const url=$('feedSources').value;if(!url)return;try{write(saved().filter(s=>s.url!==url))}catch{status('暂时无法保存订阅修改。');return}activeUrl='';reset();drawSources();if(saved().length)load(saved()[0].url,false)};
  $('feedItems').onchange=selectItem;
  $('feedPart').onchange=function(){$('feedText').value=parts[Number(this.value)]||''};
  $('feedTranscript').onclick=async()=>{
    const item=items[Number($('feedItems').value)],id=revision,request=controller;
    if(!item||!item.transcript)return;
    $('feedTranscript').disabled=true;status('正在读取逐字稿…');const timer=setTimeout(()=>request.abort(),18000);
    try{
      const raw=await read(item.transcript.url,request.signal);
      if(id!==revision)return;
      const isTimed=item.transcript.type!=='text/plain';
      const text=isTimed?plain(raw.split(/\r?\n/).filter(line=>line.trim()&&!/^WEBVTT|^\d+$|-->/.test(line.trim())).join('\n')):raw.trim();
      if(!text)throw Error(); preview(text,'节目逐字稿');status('');
    }catch{if(id===revision)status('逐字稿暂时无法读取，可以用节目简介练习。')}
    finally{clearTimeout(timer);if(id===revision){$('feedTranscript').disabled=false;controller=new AbortController()}}
  };
  $('feedUse').onclick=()=>{
    const text=$('feedText').value.trim();if(text.length<20||text.length>3000){status('请选择 20 至 3000 个字符的原文。');return}
    const box=$('importText');box.value=text;box.dispatchEvent(new Event('input',{bubbles:true}));dialog.close();box.focus();
  };
})();
