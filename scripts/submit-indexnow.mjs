import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const origin = 'https://lingograb.com';
const key = (await readFile('indexnow-key.txt','utf8')).trim();
if (!/^[a-f0-9]{32}$/.test(key)) throw Error('Invalid IndexNow verification file');
const map = await readFile('sitemap.xml','utf8');
const urls = [...map.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
if (!urls.length || urls.some(url=>new URL(url).origin!==origin)) throw Error('Sitemap URLs must belong to LingoGrab');
const hash = text => createHash('sha256').update(text).digest('hex');
const paths=urls.map(url=>new URL(url).pathname.slice(1));
if (new Set(paths).size!==paths.length || !paths.includes('') || paths.some(path=>path && !/^guides\/[a-z-]+\/[a-z-]+\.html$/.test(path))) throw Error('Invalid public page list');
const files = await Promise.all([...paths,'robots.txt','sitemap.xml','indexnow-key.txt'].map(async path=>{
  const bytes=await readFile(path||'index.html');
  if(paths.includes(path) && !bytes.toString().includes('<link rel="canonical" href="'+origin+'/'+path+'">')) throw Error('Invalid canonical: '+path);
  return {path,hash:hash(bytes)};
}));
if(process.argv.includes('--check')){
  console.log('Validated '+urls.length+' URLs, sitemap and IndexNow file');
  process.exit(0);
}
async function published(){
  const matches = await Promise.all(files.map(async file=>{
    const response=await fetch(origin+'/'+file.path+'?verify='+Date.now(),{signal:AbortSignal.timeout(12000),cache:'no-store'});
    return response.ok && !response.redirected && hash(Buffer.from(await response.arrayBuffer()))===file.hash;
  }));
  return matches.every(Boolean);
}
let ready=false;
for(let attempt=0;attempt<18;attempt++){
  try{ready=await published()}catch{}
  if(ready)break;
  await delay(10000);
}
if(!ready)throw Error('The exact release is not live yet; search submission was withheld');
const response=await fetch('https://api.indexnow.org/indexnow',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({host:new URL(origin).hostname,key,keyLocation:origin+'/indexnow-key.txt',urlList:urls}),
  signal:AbortSignal.timeout(25000)
});
console.log('IndexNow returned HTTP '+response.status+' for '+urls.length+' canonical URL(s).');
if(![200,202].includes(response.status))throw Error('IndexNow did not accept the submitted URLs');
