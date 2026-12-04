import fs from 'node:fs'
import {catalog,validateRelease,releaseScript} from '../ci/content-catalog.mjs'
const arg=name=>process.argv[process.argv.indexOf(name)+1],id=arg('--review'),releaseId=arg('--release'),key=process.env.LINGOGRAB_ADMIN_KEY
if(!process.argv.includes('--review')||!process.argv.includes('--release')||!key)throw Error('Use --review ID --release VERSION and LINGOGRAB_ADMIN_KEY. No credentials are written to files.')
const response=await fetch('https://www.getyuli.com/api/lingograb-review',{method:'POST',headers:{'Content-Type':'application/json','x-admin-key':key},body:JSON.stringify({id,action:'export'})})
const result=await response.json();if(!response.ok||!result.ok)throw Error('Approved revision could not be read: '+String(result.error||response.status))
const current=JSON.parse(fs.readFileSync('data/content-revisions.json','utf8'));const next={...current,releaseId,revisions:[...current.revisions,result.draft]};validateRelease(next,catalog())
fs.writeFileSync('data/content-revisions.json',JSON.stringify(next,null,2)+'\n');fs.writeFileSync('data/content-revisions.js',releaseScript(next))
console.log('Updated content release '+releaseId+'. Run checks and the existing Git/CI release process; then verify the live release in the admin panel.')
