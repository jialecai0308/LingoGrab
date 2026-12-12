(function(root){
  'use strict';
  function key(text){return text.trim().normalize('NFC').toLowerCase().replace(/’/g,"'").replace(/\s+/g,' ')}
  function cells(line){
    if(line.includes('\t')) return line.split('\t');
    if(line.includes(',')){
      var result=[],part='',quoted=false;
      for(var i=0;i<line.length;i++){
        var c=line[i];
        if(c==='"'&&quoted&&line[i+1]==='"'){part+='"';i++}
        else if(c==='"'){quoted=!quoted}
        else if(c===','&&!quoted){result.push(part);part=''}
        else part+=c;
      }
      if(quoted)return [];
      result.push(part);return result;
    }
    var m=line.match(/^(.+?)\s+(?=[\u3400-\u9fff])(.+)$/);
    return m?[m[1],m[2]]:[line];
  }
  function parse(raw,lookup){
    var rows=[],issues=[],seen=new Set();
    raw.replace(/^\uFEFF/,'').split(/\r\n?|\n/).forEach(function(line,index){
      if(!line.trim())return;
      var row=cells(line.trim()).map(function(v){return v.trim()}),word=row[0]||'',meaning=row[1]||'';
      if(!rows.length&&/^(word|term|target|单词|词组)$/i.test(word)&&/^(meaning|definition|translation|释义|中文)$/i.test(meaning))return;
      if(!word||word.length>80||meaning.length>180||row.length>2||!/[a-zà-ÿœ]/i.test(word)){issues.push(index+1);return}
      var found=!meaning&&lookup(word);
      if(!meaning&&!found){issues.push(index+1);return}
      var id=key(word)+'\n'+key(meaning||found.translation||found.meaning);
      if(!seen.has(id)){seen.add(id);rows.push({target:word,meaning:meaning||found.meaning||found.translation,translation:meaning||found.translation||found.meaning,cloze:meaning?'___':found.cloze})}
    });
    return {rows:rows,issues:issues};
  }
  function button(text,action){var b=document.createElement('button');b.type='button';b.className='wl-button';b.textContent=text;b.onclick=action;return b}
  function mount(options){
    var bar=document.getElementById('ownShelf'),dlg=document.createElement('dialog');
    dlg.className='wl-dialog';dlg.setAttribute('aria-labelledby','wlTitle');
    dlg.innerHTML='<div class="wl-head"><h2 id="wlTitle">导入词书</h2><button type="button" class="wl-button" aria-label="关闭">×</button></div><form id="wlForm"><label>词书名称<input id="wlName" maxlength="60" required></label><label>词条<textarea id="wlRows" rows="6" spellcheck="false" placeholder="pack light  轻装出行&#10;follow up  跟进"></textarea></label><div id="wlFileSlot"></div><p id="wlFormat">每行一个词或词组，可附中文释义。</p><button id="wlSave" type="submit" class="wl-button wl-primary">保存词书</button></form><div id="wlDetail" hidden><input id="wlFind" type="search" aria-label="查找词条" placeholder="查找词条"><ul id="wlItems"></ul><div id="wlPager"></div><button id="wlPractice" class="wl-button wl-primary">练习这本词书</button></div><p id="wlStatus" role="status"></p>';
    document.body.appendChild(dlg);
    var el=function(id){return dlg.querySelector('#'+id)},current='',page=0,lang='',pending=false;
    function close(){if(dlg.close)dlg.close();else dlg.removeAttribute('open')}
    dlg.querySelector('[aria-label="关闭"]').onclick=function(){if(!pending)close()};
    dlg.addEventListener('cancel',function(e){if(pending)e.preventDefault()});
    function open(title){
      lang=options.lang();current=title||'';page=0;el('wlStatus').textContent='';el('wlTitle').textContent=current||'导入词书';
      el('wlForm').hidden=!!current;el('wlDetail').hidden=!current;
      if(current){el('wlFind').value='';showPage()}else{el('wlName').value='';el('wlRows').value='';if(file)file.value=''}
      if(dlg.showModal)dlg.showModal();else dlg.setAttribute('open','');
    }
    function bookCards(){return options.cards().filter(function(c){return c.lang===lang&&c.wordbook===current})}
    function showPage(){
      var query=key(el('wlFind').value),items=bookCards().filter(function(c){return key(c.target+' '+c.translation).includes(query)}),pages=Math.max(1,Math.ceil(items.length/25));
      page=Math.min(page,pages-1);var list=el('wlItems');list.textContent='';
      items.slice(page*25,page*25+25).forEach(function(c){var li=document.createElement('li'),w=document.createElement('b'),m=document.createElement('span');w.textContent=c.target;m.textContent=c.translation;li.append(w,m);list.appendChild(li)});
      var pager=el('wlPager');pager.textContent='';
      if(pages>1){var prev=button('上一页',function(){page--;showPage()}),next=button('下一页',function(){page++;showPage()});prev.disabled=page===0;next.disabled=page===pages-1;pager.append(prev,document.createTextNode((page+1)+' / '+pages),next)}
      el('wlStatus').textContent=items.length?'共 '+items.length+' 个词条':'没有匹配的词条';
    }
    el('wlFind').oninput=function(){page=0;showPage()};
    el('wlPractice').onclick=function(){var cards=bookCards();close();options.practice(cards)};
    var file;
    if(options.files){
      file=document.createElement('input');file.type='file';file.accept='.txt,.csv,.tsv';file.setAttribute('aria-label','选择 TXT、CSV 或 TSV 词表');
      file.onchange=async function(){var chosen=file.files[0];if(!chosen)return;try{if(chosen.size>1024*1024)throw Error();var value=await chosen.text();if(file.files[0]!==chosen)return;el('wlRows').value=value;if(!el('wlName').value)el('wlName').value=chosen.name.replace(/\.[^.]+$/,'').slice(0,60);el('wlStatus').textContent=''}catch(e){el('wlStatus').textContent='请选用 1 MB 以内的 UTF-8 词表。'}};
      el('wlFileSlot').appendChild(file);
    }
    el('wlForm').onsubmit=async function(e){
      e.preventDefault();if(pending)return;var title=el('wlName').value.trim(),text=el('wlRows').value;
      if(text.length>1024*1024){el('wlStatus').textContent='请分批导入，每批不超过 1 MB。';return}
      if(!title||!text.trim()){el('wlStatus').textContent='请填写词书名称和词条。';return}
      pending=true;el('wlSave').disabled=true;
      try{
        var needsLookup=text.split(/\r?\n/).some(function(line){return line.trim()&&cells(line.trim()).length===1});
        var catalog=needsLookup?await options.catalog(lang):[],map=new Map();catalog.forEach(function(c){if(c.target&&c.translation&&c.cloze&&!map.has(key(c.target)))map.set(key(c.target),c)});
        var data=parse(text,function(word){return map.get(key(word))});
        if(data.issues.length){el('wlStatus').textContent='请检查第 '+data.issues.slice(0,8).join('、')+' 行。可写成「词组  中文释义」。';return}
        if(!data.rows.length){el('wlStatus').textContent='请至少添加一个词条。';return}
        await options.save(title,lang,data.rows);close();draw();open(title);
      }catch(err){el('wlStatus').textContent='词书未保存。保留了输入，可稍后重试。'}
      finally{pending=false;el('wlSave').disabled=false}
    };
    function draw(){bar.textContent='';if(!options.visible()){bar.hidden=true;return}bar.hidden=false;var titles=new Set();options.cards().forEach(function(c){if(c.wordbook&&c.lang===options.lang())titles.add(c.wordbook)});titles.forEach(function(t){bar.appendChild(button(t,function(){open(t)}))});bar.appendChild(button('＋ 导入词书',function(){open()}))}
    draw();return draw;
  }
  function merge(cards,title,lang,rows,normalize){
    var result=cards.slice(),seen=new Set(result.filter(function(c){return c.wordbook===title&&c.lang===lang}).map(function(c){return key(c.target)+'\n'+key(c.translation)}));
    rows.forEach(function(r){var composite=key(r.target)+'\n'+key(r.translation);if(seen.has(composite))return;seen.add(composite);var id='words-'+(root.crypto&&root.crypto.randomUUID?root.crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));result.push(normalize(Object.assign({},r,{id:id,wordbook:title,lang:lang,source:title,sourceLabel:title,explanation:r.meaning})))});
    return result;
  }
  root.LGWordlists={mount:mount,merge:merge};
})(window);
