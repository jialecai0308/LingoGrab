import fs from 'node:fs'
import {catalog,validateRelease,releaseScript} from './content-catalog.mjs'
const release=validateRelease(JSON.parse(fs.readFileSync('data/content-revisions.json','utf8')),catalog())
if(fs.readFileSync('data/content-revisions.js','utf8')!==releaseScript(release))throw Error('Generated release script is stale')
console.log('Content release validated: '+release.releaseId+' / '+release.revisions.length+' reviewed revisions')
