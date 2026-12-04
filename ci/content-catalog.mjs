import fs from 'node:fs'
import vm from 'node:vm'
import {createHash} from 'node:crypto'
export function catalog(root=process.cwd()){
 const html=fs.readFileSync(root+'/index.html','utf8'),context={window:{}};vm.createContext(context)
 vm.runInContext(fs.readFileSync(root+'/data/en-curated-cards.js','utf8'),context)
 const start=html.indexOf('const DECKS={'),end=html.indexOf('const corpusRequests',start)
 vm.runInContext(html.slice(start,end)+';globalThis.result=DECKS',context)
 for(const lang of ['en','fr'])context.result[lang+'-context']={id:lang+'-context',origin:'tatoeba',cards:JSON.parse(fs.readFileSync(root+'/data/tatoeba-corpus-'+lang+'.json','utf8'))}
 return context.result
}
export function validateRelease(release,decks){
 if(release.schemaVersion!==1||!/^[-a-zA-Z0-9_.]{1,80}$/.test(release.releaseId)||!Array.isArray(release.revisions))throw Error('Invalid content release')
 const versions=new Map(),seen=new Set(),allowed=new Set(['evidenceHash','reviewId','reviewRevision','deckId','cardId','baseVersion','contentVersion','acceptedAnswers','explanation','reviewedAt','reviewStatus'])
 for(const item of release.revisions){
  const deck=decks[item.deckId],card=deck?.cards.find(c=>c.id===item.cardId),key=item.deckId+':'+item.cardId
  if(!card||Object.keys(item).some(k=>!allowed.has(k))||!/^[0-9a-f-]{36}$/i.test(item.reviewId)||item.reviewStatus!=='approved')throw Error('Unknown or unapproved public card revision')
  const snapshot=createHash('sha256').update(JSON.stringify({cloze:card.cloze||'',target:card.target||'',translation:card.translation||''})).digest('hex')
  if(item.evidenceHash!==snapshot)throw Error('Review snapshot does not match the published card')
  const version=versions.get(key)||(deck.origin==='tatoeba'?'tatoeba-v1':'curated-v1')
  if(item.baseVersion!==version||!item.contentVersion||seen.has(item.contentVersion))throw Error('Stale or duplicate content revision')
  if(!Array.isArray(item.acceptedAnswers)||!item.acceptedAnswers.length||item.acceptedAnswers.some(x=>typeof x!=='string'||!x.trim()||x.length>120||/@|\d{6}/.test(x)))throw Error('Invalid public accepted answer')
  if(typeof item.explanation!=='string'||item.explanation.length>500||!Number.isFinite(Date.parse(item.reviewedAt)))throw Error('Invalid editorial record')
  versions.set(key,item.contentVersion);seen.add(item.contentVersion)
 }
 return release
}
export const releaseScript=release=>'window.LINGOGRAB_CONTENT_RELEASE='+JSON.stringify(release)+';\n'
