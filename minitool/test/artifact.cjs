// Static contract checks; actual container behavior is checked separately in the official simulator.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const acorn=require('../../ci/node_modules/acorn'),base=path.resolve(__dirname,'../dist');
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)])}
test('offline artifact has only supported local resources and no prohibited script capabilities',()=>{
 const files=walk(base),html=fs.readFileSync(base+'/index.html','utf8');assert(files.length>=12);let total=0;
 for(const file of files){const rel=path.relative(base,file),ext=path.extname(file);assert(!/(node_modules|\.git|\.DS_Store|\.map$)/.test(rel));assert(['.js','.html','.css','.svg'].includes(ext),rel);total+=fs.statSync(file).size;if(ext==='.js'){const source=fs.readFileSync(file,'utf8');acorn.parse(source,{ecmaVersion:2017,sourceType:'script'});assert(!/\b(?:fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|WebAssembly|localStorage|sessionStorage|indexedDB|eval\s*\(|new\s+Function\s*\(|new\s+Worker\s*\(|window\.open\s*\(|navigator\.clipboard|document\.execCommand)/.test(source),rel)}}
 assert(total<5*1024*1024,'uncompressed source budget');assert(!/<(?:iframe|object|base|form)\b|\son\w+\s*=|javascript:|type=["']module/i.test(html));
 for(const tag of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){assert(!tag[2].trim());assert(/\bsrc=["']\.\//.test(tag[1]))}
 for(const attr of html.matchAll(/\b(?:src|href)=["']([^"']+)["']/gi)){assert(attr[1].startsWith('./'));assert(fs.existsSync(path.join(base,attr[1])))}
 const css=fs.readFileSync(base+'/style.css','utf8');assert(!/@import|url\(\s*["']?https?:|\b(?:clamp|min|max)\(|\bgap:|padding-inline|margin-inline/.test(css));
 console.log(JSON.stringify({files:files.length,uncompressedBytes:total}));
});
test('complete books preserve IDs, source references and reviewed answers without choice-answer UI',()=>{
 const ctx={window:{}};vm.createContext(ctx);for(const lang of ['en','fr']){vm.runInContext(fs.readFileSync(base+'/assets/corpus-'+lang+'.js','utf8'),ctx);const cards=ctx.window.LGMiniBooks[lang],original=JSON.parse(fs.readFileSync('data/tatoeba-corpus-'+lang+'.json','utf8'));assert.equal(cards.length,lang==='en'?2500:1500);assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);assert.deepEqual(cards.map(c=>c.id).join(','),original.map(c=>c.id).join(','));assert(cards.every(c=>c.lang===lang&&c.sourceIds.length>=2&&c.cloze.includes('___')&&!c.choices&&c.contentVersion));}
});
