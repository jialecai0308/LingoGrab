import {readFile, writeFile, mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';

const origin = 'https://lingograb.com';
const topics = [
  ['article-flashcards', 'import', 'I’ll ___ ___ with the supplier after the meeting.', 'follow up'],
  ['epub-to-flashcards', 'import', 'We set off at dawn to ___ the last ferry.', 'catch'],
  ['import-vocabulary', 'library', 'pack light,轻装出行\nfollow up,跟进\ntake notes,做笔记', ''],
];
// The product controls are labelled in simplified Chinese in every market.
const locales = {
  'zh-Hans': {
    label:'简体中文', sample:'试着填空', reveal:'看答案', csv:'示例词表', more:'接下来', open:['粘贴原文','去导入书籍','打开词库'],
    guides:[
      ['英语文章怎么做成填空卡？','从一封邮件或一段字幕里挑一句，下次遇到同样的场景，试着自己把词组写出来。','会议结束后，我会联系供应商跟进。','跟进某件事用 follow up。后面要说跟谁联系，再接 with 和人。',[
        '在「我的」里选好学习语言。打开「生成」，粘贴 20 至 3,000 个字符的英语或法语原文。保留前后文，删去姓名等敏感信息。',
        '点「生成练习卡」。选中的原文会发送给 AI。对照原句读一遍预览，只在想练的表达旁点「加入」。',
        '点「练习已制成的卡片」，根据中文提示补全原句。想再练时，去「词库」里的「我的卡片」找。']],
      ['用 EPUB 或 TXT 书摘练英语','读完一章，挑出一小段做成练习卡。保留原句里的线索，隔几天再试一次。','为了赶上最后一班渡轮，我们天一亮就出发了。','catch a ferry 是赶上渡轮。把 ferry 换成 train，试着再说一遍。',[
        '在「生成」里点「导入书籍」，选择可读取文字的 EPUB（上限 32 MB）或 TXT（上限 4 MB）。加密电子书和扫描图片无法直接提取。',
        '选章节和片段。比如想练 catch a ferry，就把出发时间和目的地也留下。删去多余内容，保留 20 至 3,000 个字符。',
        '点「使用这段原文」检查选段。点「生成练习卡」时，只有选段会作为原文发给 AI。确认预览后点「全部加入并练习」。']],
      ['把自己的 CSV 词表导入词库','从表格复制两列，或选择 TXT、CSV、TSV 文件。用中文释义做提示，练习默写英语或法语。','每行一个词或词组，第二列写中文释义。','',[
        '打开「词库」的「词书」，选英语或法语，点「＋ 导入词书」。先给这本词书起个名字，例如“出差常用语”。',
        '粘贴词条或选择文件。用英文逗号或制表符分列。释义里也有英文逗号时，用制表符更方便。遇到未识别的词，补上中文释义。',
        '点「保存词书」，再打开这本词书，点「练习这本词书」。如果想保留每个词所在的句子，可以改用原文制卡。']],
    ]
  },
  'zh-Hant': {
    label:'繁體中文',sample:'試著填空',reveal:'看答案',csv:'詞表範例',more:'接著試試',open:['貼上原文','匯入電子書','開啟詞庫'],
    guides:[
      ['把英文文章做成填空字卡','從一封信或一段字幕挑一句話，遮住關鍵片語，看看下次遇到相同情境能不能寫出來。','開完會，我會聯絡供應商跟進。','follow up 表示跟進。要補充聯絡的對象，可在後面接 with 和人名。',[
        '在「我的」選好學習語言。前往「生成」，貼上 20 至 3,000 個字元的英文或法文原文，先刪除姓名等敏感資訊。',
        '點「生成练习卡」會把這段原文傳給 AI。對照原句預覽，挑想練的片語，點「加入」。',
        '點「练习已制成的卡片」，依照中文提示補完原句。下次可在「词库」的「我的卡片」找到字卡。']],
      ['用 EPUB 或 TXT 電子書學英文','讀完一章，選一段做填空練習。保留故事裡的線索，過幾天再試一次。','為了趕上最後一班渡輪，我們天一亮就出發了。','catch a ferry 表示趕上渡輪。把 ferry 換成 train，再說一次。',[
        '在「生成」點「导入书籍」，選擇含文字的 EPUB（上限 32 MB）或 TXT（上限 4 MB）。不支援加密書籍或掃描圖片。',
        '選擇章節與段落。想練 catch a ferry，就保留出發的時間和目的地。將選文調整到 20 至 3,000 個字元。',
        '點「使用这段原文」檢查內容。點「生成练习卡」時，只有選文會作為原文傳給 AI。預覽後點「全部加入并练习」。']],
      ['匯入自己的 CSV 單字表','從試算表複製兩欄，或匯入 TXT、CSV、TSV 檔。看中文提示，練習寫出英文或法文。','每行一個單字或片語，第二欄填中文意思。','',[
        '開啟「词库」的「词书」，選英文或法文，點「＋ 导入词书」，取個容易辨認的名稱。',
        '貼上詞條或選擇檔案。以半形逗號或 Tab 分欄。中文說明含半形逗號時，建議用 Tab。遇到無法辨認的字，請加上中文意思。',
        '點「保存词书」，開啟這本單字書後選「练习这本词书」。若想連原句一起練，可以改用文章製作字卡。']],
    ]
  },
  en:{
    label:'English',sample:'Fill in the gap',reveal:'Show answer',csv:'Sample CSV',more:'More guides',open:['Paste a passage','Import a book','Open the library'],
    guides:[
      ['Turn an article into fill-in-the-blank flashcards','Use a sentence from an email or a subtitle to practise recalling an English or French phrase. LingoGrab uses Chinese prompts and controls.','After the meeting, I’ll contact the supplier to check on progress.','Use follow up for checking on progress. Add with before the person you contact.',[
        'Set your study language in 我的. Open 生成 and paste 20–3,000 characters of English or French. Remove names and private details first.',
        'Choose 生成练习卡 to send the passage to the AI service. Compare the suggested phrases with the original sentence. Click 加入 beside one you want to keep.',
        'Choose 练习已制成的卡片 and type the missing words using the Chinese cue. Find saved cards under 词库 → 我的卡片.']],
      ['Make English flashcards from an EPUB or TXT book','Choose a passage, keep the clues you need and turn it into a gap-fill exercise. The study screen uses Chinese cues.','We left early so we would be in time for the ferry.','You catch a ferry just as you catch a train. Try changing the destination and saying the sentence again.',[
        'Open 生成 → 导入书籍. Choose an unencrypted EPUB with selectable text (up to 32 MB) or a TXT file (up to 4 MB). Scanned pages cannot be read as text.',
        'Choose a chapter and passage. Keep 20–3,000 characters. To practise catch a ferry, keep the part that tells you why the travellers left so early.',
        'Select 使用这段原文 to check the excerpt. When you choose 生成练习卡, only the selected text is sent as reading material to the AI service. Preview the cards and choose 全部加入并练习.']],
      ['Import a vocabulary list from CSV, TSV or TXT','Turn spreadsheet rows into English or French review cards with Chinese definitions. The app controls are in Chinese.','Use one phrase per line, followed by its Chinese meaning.','',[
        'In 词库 → 词书, choose English or French. Click ＋ 导入词书 and name the list.',
        'Paste two columns or choose a file. Separate the phrase and meaning with a comma or a tab. Use tabs if your definitions contain commas. Add a definition for any unrecognised term.',
        'Click 保存词书. Open the saved list and select 练习这本词书. To practise words in their original sentences, use a passage instead.']],
    ]
  },
  fr:{
    label:'Français',sample:'Complétez la phrase',reveal:'Voir la réponse',csv:'Exemple de fichier CSV',more:'Autres guides',open:['Coller un texte','Importer un livre','Ouvrir la bibliothèque'],
    guides:[
      ['Créer des fiches à trous à partir d’un article','Choisissez une phrase dans un courriel ou des sous-titres pour réviser une expression anglaise ou française. Les indices et les menus sont en chinois.','Après la réunion, je recontacterai le fournisseur pour faire le point.','Follow up indique que l’on reprend contact pour faire le point. Avec une personne, on ajoute with devant son nom.',[
        'Choisissez la langue à étudier dans 我的. Dans 生成, collez un extrait anglais ou français de 20 à 3 000 caractères. Retirez les données personnelles.',
        'Cliquez sur 生成练习卡 pour envoyer cet extrait au service d’IA. Comparez chaque expression proposée avec la phrase originale, puis cliquez sur 加入 pour la garder.',
        'Cliquez sur 练习已制成的卡片 et complétez la phrase à partir de l’indice chinois. Retrouvez vos fiches dans 词库 → 我的卡片.']],
      ['Réviser l’anglais avec un livre EPUB ou TXT','Transformez un extrait de livre en exercice à trous. Les indices de l’exercice sont en chinois.','Nous sommes partis à l’aube pour prendre le dernier ferry.','Catch a ferry signifie prendre un ferry. Remplacez ferry par train et répétez la phrase.',[
        'Dans 生成 → 导入书籍, ouvrez un EPUB non chiffré contenant du texte (32 Mo maximum) ou un TXT (4 Mo maximum). Les pages numérisées sous forme d’images ne sont pas prises en charge.',
        'Choisissez un chapitre puis un extrait de 20 à 3 000 caractères. Pour travailler catch a ferry, gardez le passage qui explique le départ matinal.',
        'Vérifiez votre sélection avec 使用这段原文. Cliquez sur 生成练习卡 pour envoyer uniquement le passage choisi comme texte source à l’IA. Vérifiez les fiches puis cliquez sur 全部加入并练习.']],
      ['Importer une liste de vocabulaire au format CSV, TSV ou TXT','Révisez des mots anglais ou français à partir d’un tableau de définitions chinoises. Les menus sont en chinois.','Saisissez une expression par ligne, suivie de sa traduction chinoise.','',[
        'Dans 词库 → 词书, choisissez l’anglais ou le français. Cliquez sur ＋ 导入词书 et donnez un nom à la liste.',
        'Collez les deux colonnes ou choisissez un fichier. Séparez le terme de sa traduction par une virgule ou une tabulation. Si la définition contient une virgule, utilisez une tabulation. Ajoutez une définition aux mots non reconnus.',
        'Cliquez sur 保存词书. Ouvrez la liste et choisissez 练习这本词书. Pour travailler les expressions dans leur contexte, partez plutôt d’un extrait de texte.']],
    ]
  }
};

const style = `
*{box-sizing:border-box}body{margin:auto;padding:0 20px 64px;max-width:760px;background:#eef5f9;color:#2c3d47;font:17px/1.75 system-ui,sans-serif;overflow-wrap:anywhere}
a{color:#285c79;text-underline-offset:.25em}
header,nav,footer{display:flex;align-items:center;gap:10px 18px;flex-wrap:wrap}
header{justify-content:space-between;padding:24px 0 36px}header a{font-size:15px;text-decoration:none}header a:hover,header [aria-current]{text-decoration:underline}
header>a{font-size:20px;font-weight:600;display:flex;align-items:center;gap:10px;color:inherit}
h1{text-wrap:balance;font:500 clamp(29px,5vw,42px)/1.32 Georgia,"Songti SC",serif;margin:0}
p{margin:12px 0 0}section{background:white;border:1px solid #dbe7ed;border-radius:18px;padding:22px;margin:24px 0}
strong,summary{color:#326785}summary{cursor:pointer;padding-top:10px}pre{font:500 19px/1.6 system-ui;white-space:pre-wrap;margin:12px 0 0}
ol{padding-left:1.6em}li{padding-left:6px;margin:14px 0}li::marker{color:#326785;font-weight:bold}
.action{display:inline-block;background:#386d8b;color:white;padding:11px 24px;margin:8px 0 32px;border-radius:32px;text-decoration:none}
footer{border-top:1px solid #ccdce5;padding:24px 0;flex-direction:column;align-items:start}
@media(max-width:550px){body{font-size:16px}header{padding:16px 0 24px}nav{gap:14px}section{padding:16px}}
`;
const langs=Object.keys(locales);
const pathFor=(lang,i)=>'/guides/'+lang.toLowerCase()+'/'+topics[i][0]+'.html';
const urls=['/'];
const modified='2026-12-29';
async function output(path,html){
  if(process.argv.includes('--write'))await writeFile(path,html);
  else assert.ok(await readFile(path,'utf8')===html,'Stale '+path+' — run node scripts/guides.mjs --write');
}
for (const [lang,t] of Object.entries(locales)) {
  if(process.argv.includes('--write'))await mkdir('guides/'+lang.toLowerCase(),{recursive:true});
  for(const [i,[slug,screen,example,answer]] of topics.entries()){
    const [title,description,cue,note,steps]=t.guides[i];
    const path=pathFor(lang,i),url=origin+path;
    urls.push(path);
    const article={'@context':'https://schema.org','@type':'Article',headline:title,description,inLanguage:lang,url,author:{'@type':'Organization',name:'LingoGrab',url:origin+'/'}};
    await output(path.slice(1),`<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} | LingoGrab</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${url}">
<link rel="icon" href="/favicon.svg?v=blue2" type="image/svg+xml">
${[...langs,'x-default'].map(l=>'<link rel="alternate" hreflang="'+l+'" href="'+origin+pathFor(l==='x-default'?'en':l,i)+'">').join('\n')}
<meta property="og:type" content="article">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${origin}/assets/brand-icon.png">
<script type="application/ld+json">${JSON.stringify(article)}</script>
<style>${style}</style>
</head>
<body>
<header><a href="/"><img src="/favicon.svg?v=blue2" width="36" height="36" alt="">LingoGrab</a>
<nav>${langs.map(l=>'<a href="'+pathFor(l,i)+'" lang="'+l+'"'+(l===lang?' aria-current="page"':'')+'>'+locales[l].label+'</a>').join('')}</nav></header>
<main>
<h1>${title}</h1>
<p>${description}</p>
<section>
<strong>${answer?t.sample:t.csv}</strong>
<p>${cue}</p>
<pre lang="en">${example}</pre>
${answer?'<details><summary>'+t.reveal+'</summary><b lang="en">'+answer+'</b><p>'+note+'</p></details>':''}
</section>
<ol>
${steps.map(s=>'<li>'+s+'</li>').join('\n')}
</ol>
<a class="action" href="/?utm_source=guide-${lang.toLowerCase()}-${slug}#${screen}">${t.open[i]} →</a>
</main>
<footer><strong>${t.more}</strong>
${t.guides.map(([name],j)=>j===i?'':'<a href="'+pathFor(lang,j)+'">'+name+'</a>').join('\n')}
</footer>
</body>
</html>
`);
  }
}
await output('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u=>'  <url><loc>'+origin+u+'</loc><lastmod>'+modified+'</lastmod></url>').join('\n')}
</urlset>
`);
console.log('Checked '+urls.length+' canonical pages');
