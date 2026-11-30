#!/usr/bin/env node
/** Frozen B/C/D payloads; text normalized to LF for reproducible Windows/Linux checkout. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {cliArg,required,sha256,fileHash,atomicWrite,load} from './fidelity/core.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const lockPath=path.join(root,'benchmarks/variants/v649.lock.json');
const common=['VERSION','scripts/visual-first/compare-core.mjs','scripts/visual-first/pixels.py','scripts/fidelity/core.mjs'];
const same=xs=>Object.fromEntries(xs.map(x=>[x,x]));
export const names={B:'figma-fidelity-guide',C:'pmk-visual-core',D:'codex-pm-killer'};
export const maps={
 B:{'SKILL.md':'benchmarks/variants/B/SKILL.md'},
 C:{...same(common),'SKILL.md':'benchmarks/variants/C/SKILL.md','agents/openai.yaml':'benchmarks/variants/C/openai.yaml','references/v6.4.9-visual-first.md':'benchmarks/variants/C/guide.md','scripts/visual-first/review.mjs':'benchmarks/variants/C/review.mjs'},
 D:same([...common,'SKILL.md','agents/openai.yaml','references/v6.4.9-visual-first.md','scripts/visual-first/review.mjs','scripts/fidelity/trace-css.mjs','scripts/fidelity/asset-export-ui.mjs','scripts/fidelity/asset-intake.mjs','scripts/fidelity/inventory.mjs','scripts/fidelity/extract-svg-raster.py','scripts/fidelity/windows-clipboard.mjs'])
};
const historicalB='c782359ad8ed6667f91f926f394ad3dc63f42f5a80f18955b474b8abd4855b80';
const sorted=o=>Object.fromEntries(Object.entries(o).sort(([a],[b])=>a<b?-1:a>b?1:0));
const canonical=o=>Buffer.from(JSON.stringify(o));
async function expected(group){
 required(Object.hasOwn(maps,group),'UNKNOWN_VARIANT');
 const bytes={},hashes={};
 for(const [dest,source] of Object.entries(sorted(maps[group]))){
  const content=await fs.readFile(path.join(root,source),'utf8');
  bytes[dest]=Buffer.from(content.replace(/\r\n/g,'\n'));
  hashes[dest]=sha256(bytes[dest]);
 }
 if(group==='B')required(hashes['SKILL.md']===historicalB,'HISTORICAL_B_BYTES_CHANGED');
 const manifest={schemaVersion:1,version:'6.4.9',group,skillName:names[group],files:hashes,payloadSha256:sha256(canonical(hashes))};
 const manifestBytes=Buffer.from(JSON.stringify(manifest,null,2)+'\n');
 return {bytes,manifest,manifestBytes,lock:{skillName:names[group],payloadSha256:manifest.payloadSha256,manifestSha256:sha256(manifestBytes),files:hashes}};
}
export async function candidateLock(){
 const groups={};
 for(const g of ['B','C','D'])groups[g]=(await expected(g)).lock;
 for(const f of common)required(groups.C.files[f]===groups.D.files[f],'SHARED_FILE_DIVERGED:'+f);
 return {schemaVersion:1,version:'6.4.9',groups,sharedCompareFiles:common,scope:'Payload and manifest SHA-256, normalized UTF-8 LF; no benchmark data or model context.'};
}
export async function loadFrozen(){
 const frozen=await load(lockPath),actual=await candidateLock();
 required(JSON.stringify(frozen)===JSON.stringify(actual),'FROZEN_VARIANT_LOCK_MISMATCH');
 return frozen;
}
async function list(folder){
 const out=[];
 async function walk(dir,rel=''){
  for(const e of await fs.readdir(dir,{withFileTypes:true})){
   const name=rel?rel+'/'+e.name:e.name,p=path.join(dir,e.name);
   required(!e.isSymbolicLink(),'SYMLINK_IN_PACKAGE:'+name);
   if(e.isDirectory())await walk(p,name);
   else {required(e.isFile(),'NON_FILE_IN_PACKAGE');out.push(name)}
  }
 }
 await walk(folder);return out.sort();
}
export async function verifyVariant(group,folder,frozen){
 const g=frozen.groups[group];required(g,'UNKNOWN_VARIANT');
 const stat=await fs.lstat(folder);required(stat.isDirectory()&&!stat.isSymbolicLink(),'PACKAGE_DIRECTORY_REQUIRED');
 const paths=await list(folder),want=[...Object.keys(g.files),'package-manifest.json'].sort();
 required(JSON.stringify(paths)===JSON.stringify(want),'PACKAGE_FILE_SET_MISMATCH:'+group);
 for(const [f,h] of Object.entries(g.files))required(await fileHash(path.join(folder,f))===h,'PACKAGE_HASH_MISMATCH:'+group+':'+f);
 required(await fileHash(path.join(folder,'package-manifest.json'))===g.manifestSha256,'MANIFEST_HASH_MISMATCH:'+group);
 return {group,payloadFiles:Object.keys(g.files).length,payloadSha256:g.payloadSha256};
}
export async function buildVariant(group,out,frozen){
 const e=await expected(group);required(JSON.stringify(e.lock)===JSON.stringify(frozen.groups[group]),'FROZEN_VARIANT_MISMATCH');
 const abs=path.resolve(out);await fs.mkdir(path.dirname(abs),{recursive:true});await fs.mkdir(abs);
 for(const [f,b] of Object.entries(e.bytes)){const dest=path.join(abs,f);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,b,{flag:'wx'})}
 await fs.writeFile(path.join(abs,'package-manifest.json'),e.manifestBytes,{flag:'wx'});
 return verifyVariant(group,abs,frozen);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const candidate=cliArg('candidate-lock');
 if(candidate){
  const c=await candidateLock();await atomicWrite(candidate,c);console.log('V649_LOCK_CANDIDATE '+JSON.stringify(c));
 }else{
  const frozen=await loadFrozen(),out=cliArg('out'),verify=cliArg('verify');
  required(!!out!==!!verify,'Usage: --out NEW_DIR | --verify PACKAGE_ROOT | --candidate-lock PRIVATE_FILE (maintainer only)');
  const dir=path.resolve(out??verify),results=[];
  if(out){await fs.mkdir(path.dirname(dir),{recursive:true});await fs.mkdir(dir);for(const g of ['B','C','D'])results.push(await buildVariant(g,path.join(dir,g,names[g]),frozen));await atomicWrite(path.join(dir,'v649.lock.json'),frozen)}
  else {required(await fileHash(path.join(dir,'v649.lock.json'))===sha256(Buffer.from(JSON.stringify(frozen,null,2)+'\n')),'ROOT_LOCK_MISMATCH');for(const g of ['B','C','D'])results.push(await verifyVariant(g,path.join(dir,g,names[g]),frozen))}
  console.log(JSON.stringify({status:out?'PACKAGED_FROZEN_VARIANTS':'FROZEN_VARIANTS_VERIFIED',groups:results}));
 }
}
