#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {loadFrozen,buildVariant,verifyVariant,names} from '../../scripts/package-benchmark-variants.mjs';
import {fileHash} from '../../scripts/fidelity/core.mjs';
const root=await fs.mkdtemp(path.join(os.tmpdir(),'pmk-v649-package-'));
try{
 const lock=await loadFrozen(),res=[];
 for(const g of ['B','C','D']){const dest=path.join(root,g,names[g]);res.push(await buildVariant(g,dest,lock));await verifyVariant(g,dest,lock)}
 const b=path.join(root,'B',names.B),c=path.join(root,'C',names.C),d=path.join(root,'D',names.D);
 assert.equal(await fileHash(path.join(b,'SKILL.md')),'c782359ad8ed6667f91f926f394ad3dc63f42f5a80f18955b474b8abd4855b80');
 for(const f of lock.sharedCompareFiles)assert.deepEqual(await fs.readFile(path.join(c,f)),await fs.readFile(path.join(d,f)));
 for(const f of ['scripts/fidelity/trace-css.mjs','scripts/fidelity/asset-intake.mjs','scripts/runtime/pmk.mjs','benchmarks/factorial/PROTOCOL.md'])await assert.rejects(fs.access(path.join(c,f)));
 const review=await fs.readFile(path.join(c,'scripts/visual-first/review.mjs'),'utf8');
 assert(review.includes('COMPARE_ONLY'));
 for(const f of ['scripts/visual-first/compare-core.mjs','scripts/visual-first/pixels.py']){
  const code=await fs.readFile(path.join(c,f),'utf8');assert(!/async function verifiedReport|op==='verify'|op==='inspect'|trace-css\.mjs/.test(code),'D-only code leaked');
 }
 const target=path.join(c,'scripts/visual-first/compare-core.mjs'),original=await fs.readFile(target);
 await fs.appendFile(target,'\n// tampered');await assert.rejects(verifyVariant('C',c,lock),/PACKAGE_HASH_MISMATCH/);await fs.writeFile(target,original);
 const extra=path.join(c,'unapproved.txt');await fs.writeFile(extra,'extra');await assert.rejects(verifyVariant('C',c,lock),/PACKAGE_FILE_SET_MISMATCH/);await fs.unlink(extra);
 const manifest=path.join(d,'package-manifest.json'),mb=await fs.readFile(manifest);await fs.appendFile(manifest,' ');await assert.rejects(verifyVariant('D',d,lock),/MANIFEST_HASH_MISMATCH/);await fs.writeFile(manifest,mb);
 for(const g of ['B','C','D'])await verifyVariant(g,path.join(root,g,names[g]),lock);
 console.log('V649_VARIANTS_RESULTS '+JSON.stringify({groups:res,historicalBExact:true,sharedByteIdentical:true,forbiddenFilesAbsent:true,tamperRejected:true,extraFileRejected:true,manifestTamperRejected:true}));
}finally{await fs.rm(root,{recursive:true,force:true})}
