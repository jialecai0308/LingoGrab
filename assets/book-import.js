/* Read local books as text. Only the passage explicitly applied to the composer can be submitted. */
(() => {
  'use strict';
  const MiB = 1024 * 1024;
  const passageLimit = 3000;
  const $ = id => document.getElementById(id);
  let zipLoader, book, passages = [], revision = 0;
  const localElements = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
  const compact = text => text.replace(/\s+/g, ' ').trim();

  function loadZipReader() {
    if (!zipLoader) {
      zipLoader = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'assets/vendor/jszip.min.js';
        script.onload = () => resolve(window.JSZip);
        script.onerror = () => { zipLoader = null; script.remove(); reject(Error('读取组件加载失败，请重新选择文件。')); };
        document.head.append(script);
      });
    }
    return zipLoader;
  }

  function parseXml(text) {
    if (/<!ENTITY\s/i.test(text)) throw Error('这本书的文本格式暂不支持。');
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (localElements(doc, 'parsererror').length) throw Error('书籍格式有误，无法读取这部分内容。');
    return doc;
  }

  function localPath(base, ref) {
    if (!ref || /^(?:[\w+.-]+:|\/|\\)/.test(ref)) return '';
    try {
      const url = new URL(ref, new URL(base, 'https://book.invalid/'));
      return url.origin === 'https://book.invalid' ? decodeURIComponent(url.pathname.slice(1)) : '';
    } catch { return ''; }
  }

  async function readEntry(zip, path, limit) {
    const entry = zip.file(path);
    if (!entry || entry.dir) throw Error('书中缺少所选章节。');
    const bytes = await new Promise((resolve, reject) => {
      const stream = entry.internalStream('uint8array');
      const chunks = [];
      let size = 0;
      stream.on('data', chunk => {
        size += chunk.length;
        if (size > limit) { stream.pause(); reject(Error('这一章太大，请改选其他章节。')); return; }
        chunks.push(chunk);
      });
      stream.on('error', reject);
      stream.on('end', () => resolve(new Blob(chunks)));
      stream.resume();
    });
    return bytes.text();
  }

  function chapterText(doc) {
    const body = localElements(doc, 'body')[0];
    if (!body) return '';
    // Work on an inert XML document. Never attach book markup or fetch its resources.
    for (const tag of ['script', 'style', 'noscript', 'svg', 'iframe', 'nav', 'audio', 'video']) {
      localElements(body, tag).forEach(el => el.remove());
    }
    for (const tag of ['p', 'div', 'section', 'li', 'h1', 'h2', 'h3', 'h4', 'tr', 'br']) {
      localElements(body, tag).forEach(el => el.after(doc.createTextNode('\n\n')));
    }
    return body.textContent.split(/\n\s*\n/).map(compact).filter(Boolean).join('\n\n');
  }

  async function readEpub(file) {
    const JSZip = await loadZipReader();
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    if (Object.keys(zip.files).length > 20000) throw Error('书中资源过多，请改用分卷文件。');
    const xml = async (path, limit = MiB) => parseXml(await readEntry(zip, path, limit));
    const container = await xml('META-INF/container.xml');
    const packagePath = localElements(container, 'rootfile')[0]?.getAttribute('full-path');
    if (!packagePath) throw Error('找不到这本 EPUB 的目录。');
    const pkg = await xml(packagePath);
    const items = new Map(localElements(pkg, 'item').map(el => [el.id, {
      path: localPath(packagePath, el.getAttribute('href')),
      type: el.getAttribute('media-type'), props: (el.getAttribute('properties') || '').split(/\s+/)
    }]));
    const labels = new Map();
    const toc = [...items.values()].find(x => x.props.includes('nav')) ||
      [...items.values()].find(x => x.type === 'application/x-dtbncx+xml');
    if (toc && zip.file(toc.path)) {
      try {
        const nav = await xml(toc.path);
        const links = toc.props.includes('nav') ? localElements(nav, 'a') : localElements(nav, 'navPoint');
        for (const link of links) {
          const ncx = link.localName === 'navPoint';
          const ref = ncx ? localElements(link, 'content')[0]?.getAttribute('src') : link.getAttribute('href');
          const name = compact(ncx ? localElements(link, 'navLabel')[0]?.textContent || '' : link.textContent);
          const resolved = localPath(toc.path, ref);
          if (resolved && name && !labels.has(resolved)) labels.set(resolved, name);
        }
      } catch { /* A missing table of contents does not prevent reading the spine. */ }
    }
    const encrypted = new Set();
    if (zip.file('META-INF/encryption.xml')) {
      const info = await xml('META-INF/encryption.xml');
      for (const ref of localElements(info, 'CipherReference')) encrypted.add(localPath('', ref.getAttribute('URI')));
    }
    const spine = localElements(pkg, 'itemref').map(ref => items.get(ref.getAttribute('idref')))
      .filter(item => item && /^(application\/xhtml\+xml|text\/html)$/.test(item.type) && !item.props.includes('nav') && zip.file(item.path));
    if (!spine.length) throw Error('书里没有可读取的文字章节。');
    if (spine.every(x => encrypted.has(x.path))) throw Error('这本书的正文受保护。可以粘贴你能复制的书摘。');
    return {
      title: localElements(pkg, 'title')[0]?.textContent.trim() || file.name,
      chapters: spine.map((item, i) => ({label: labels.get(item.path) || '第 ' + (i + 1) + ' 节', path: item.path, named: labels.has(item.path)})),
      async read(chapter) {
        if (encrypted.has(chapter.path)) throw Error('这一章的正文受保护，可以选择其他章节。');
        return chapterText(await xml(chapter.path, 4 * MiB));
      }
    };
  }

  function status(message) {
    $('bookStatus').textContent = message;
    $('bookStatus').hidden = !message;
  }
  function showPart() {
    const part = passages[Number($('bookPart').value)] || '';
    $('bookExcerpt').value = part;
    $('bookUse').disabled = !part;
  }
  async function readChapter() {
    const id = ++revision;
    passages = [];
    $('bookPart').replaceChildren();
    $('bookParts').hidden = true;
    showPart();
    status('正在读取…');
    try {
      const text = await book.read(book.chapters[Number($('bookChapter').value)]);
      if (id !== revision) return;
      passages = window.LingoGrabPassages.split(text);
      $('bookPart').replaceChildren(...passages.map((part, i) => new Option((i + 1) + ' · ' + compact(part).slice(0, 38), i)));
      $('bookParts').hidden = passages.length < 2;
      showPart();
      status(passages.length ? '' : '这一节没有可提取的文字，请换一节。');
    } catch (error) { if (id === revision) status(error.message); }
  }

  $('openBook').onclick = () => $('bookPicker').showModal();
  $('bookClose').onclick = () => $('bookPicker').close();
  $('bookChapter').onchange = readChapter;
  $('bookPart').onchange = showPart;
  $('bookFile').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    const id = ++revision;
    $('bookFields').hidden = true;
    book = null;
    status('正在读取…');
    try {
      const txt = /\.txt$/i.test(file.name);
      if (!txt && !/\.epub$/i.test(file.name)) throw Error('请选择 EPUB 或 TXT 文件。');
      if (file.size > (txt ? 4 : 32) * MiB) throw Error(txt ? '请选择小于 4 MB 的 TXT 文件。' : '请选择小于 32 MB 的 EPUB 文件。');
      const result = txt ? {title: file.name, chapters: [{label: '全文'}], read: () => file.text()} : await readEpub(file);
      if (id !== revision) return;
      book = result;
      $('bookTitle').textContent = book.title;
      $('bookChapter').replaceChildren(...book.chapters.map((item, i) => new Option(item.label, i)));
      const firstChapter = book.chapters.findIndex(chapter => chapter.named && /^(chapter\b|chapitre\b|第.{1,8}[章节])/.test(chapter.label.toLowerCase()));
      if (firstChapter >= 0) $('bookChapter').selectedIndex = firstChapter;
      $('bookFields').hidden = false;
      await readChapter();
    } catch (error) {
      if (id === revision) status(/[\u3400-\u9fff]/.test(error.message) ? error.message : '无法打开这个文件，请确认它是完整的 EPUB 或 TXT。');
    }
  };
  $('bookUse').onclick = () => {
    const text = $('bookExcerpt').value.trim();
    if (text.length < 20 || text.length > passageLimit) { status('请选择 20 至 3000 个字符的原文。'); return; }
    const field = $('importText');
    field.value = text;
    field.dispatchEvent(new Event('input', {bubbles: true}));
    $('bookPicker').close();
    field.focus();
  };
})();
