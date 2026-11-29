#!/usr/bin/env node
// Authorized UI transfer simulation, not a real Figma access test.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {captureSelectedAsset} from '../../scripts/fidelity/asset-export-ui.mjs';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const root=await fs.mkdtemp(path.join(os.tmpdir(),'pmk-asset-fixture-')),input=path.join(root,'input');
const hash=b=>createHash('sha256').update(b).digest('hex');
const save=(p,x)=>fs.writeFile(p,JSON.stringify(x,null,2));
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><defs><clipPath id="mask"><rect width="24" height="24"/></clipPath></defs><path clip-path="url(#mask)" d="M2 12L10 20L22 2" fill="none" stroke="#335577"/></svg>';
const server=http.createServer((req,res)=>{
 res.writeHead(200,{'content-type':'text/html; charset=utf-8'});
 res.end('<button id="copy">Copy as SVG</button><button id="download">Export SVG</button><button id="png">Export PNG</button><script>const svg='+JSON.stringify(svg)+';copy.onclick=()=>navigator.clipboard.writeText(svg);function dl(url,name){const a=document.createElement("a");a.href=url;a.download=name;a.click()}download.onclick=()=>dl("data:image/svg+xml,"+encodeURIComponent(svg),"icon.svg");png.onclick=()=>{const c=document.createElement("canvas");c.width=80;c.height=40;c.getContext("2d").fillRect(0,0,80,40);dl(c.toDataURL("image/png"),"photo.png")}</script>');
});
let browser;
try{
 await fs.mkdir(input);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({acceptDownloads:true,permissions:['clipboard-read','clipboard-write']});
 const page=await context.newPage();await page.goto(origin);await page.bringToFront();
 // Real browser clipboard and download events, using a controlled test UI.
 const common={page,layerId:'Icon',readSelectedLayer:async()=>'Icon',permission:'ALLOWED',outputDir:input,fixtureOnly:true};
 await page.evaluate(()=>navigator.clipboard.writeText('test clipboard sentinel'));
 const copied=await captureSelectedAsset({...common,method:'COPY_AS_SVG',clipboardConsent:true,trigger:()=>page.locator('#copy').click()});
 assert.equal(copied.status,'CAPTURED_NEEDS_INTAKE',JSON.stringify(copied));
 const stale=await captureSelectedAsset({...common,method:'COPY_AS_SVG',clipboardConsent:true,trigger:()=>page.locator('#copy').click()});
 assert.equal(stale.status,'COPY_UNCONFIRMED_USE_EXPORT');
 const downloaded=await captureSelectedAsset({...common,method:'FIGMA_EXPORT_SVG',trigger:()=>page.locator('#download').click()});
 assert.equal(downloaded.status,'CAPTURED_NEEDS_INTAKE',JSON.stringify(downloaded));assert.equal(downloaded.sha256,copied.sha256);
 const png=await captureSelectedAsset({...common,layerId:'Photo',readSelectedLayer:async()=>'Photo',method:'FIGMA_EXPORT_PNG',trigger:()=>page.locator('#png').click()});
 assert.equal(png.status,'CAPTURED_NEEDS_INTAKE',JSON.stringify(png));
 let invoked=false;
 const denied=await captureSelectedAsset({...common,permission:'RESTRICTED',method:'FIGMA_EXPORT_SVG',trigger:()=>{invoked=true}});
 assert.equal(denied.status,'BLOCKED_PERMISSION');assert(!invoked);
 await fs.writeFile(path.join(input,'proof.txt'),'SYNTHETIC selected layer evidence');
 const evidence={evidencePath:'proof.txt',evidenceSha256:hash('SYNTHETIC selected layer evidence')};
 const designFile=path.join(root,'design.json'),manifestFile=path.join(root,'receipts.json');
 await save(designFile,{schemaVersion:1,status:'VERIFIED_EVIDENCE_FILES',regions:[
  {id:'Icon',role:'icon',required:true},{id:'Logo',role:'logo',required:true},{id:'Photo',role:'img',required:true}
 ]});
 const designHash=hash(await fs.readFile(designFile));
 const receipt=(id,r)=>({regionId:id,selectedLayerId:id,method:r.method,permission:'ALLOWED',licenseOrPermission:'SYNTHETIC_TEST_ONLY',filePath:path.relative(input,r.filePath),sha256:r.sha256,...evidence});
 const base={schemaVersion:1,fixtureOnly:true,designSha256:designHash,assets:[receipt('Icon',copied),receipt('Logo',downloaded),receipt('Photo',png)]};
 const run=async(name,m,code)=>{
  await save(manifestFile,m);const output=path.join(root,name);
  const r=spawnSync(process.execPath,[path.join(repo,'scripts/fidelity/asset-intake.mjs'),'--design',designFile,'--manifest',manifestFile,'--root',input,'--out-dir',output,'--fixture-only'],{cwd:repo,encoding:'utf8',timeout:60000});
  assert.equal(r.status,code,r.stdout+' '+r.stderr);
  return {output,report:await read(path.join(output,'asset-lock.json'))};
 };
 const good=await run('good',base,0);
 assert.equal(good.report.assets[0].width,24);assert.equal(good.report.assets[2].width,80);
 assert.equal((await fs.readdir(path.join(good.output,'assets'))).length,2);
 assert(good.report.assets.every(a=>!a.originalVisualFidelityProven));
 const badSvg='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><script>alert(1)</script></svg>';
 await fs.writeFile(path.join(input,'unsafe.svg'),badSvg);
 const unsafe=await run('unsafe',{...base,assets:[{...base.assets[0],filePath:'unsafe.svg',sha256:hash(badSvg)},...base.assets.slice(1)]},2);
 assert.equal(unsafe.report.assets[0].reason,'UNSAFE_SVG_ELEMENT');
 const external='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><image href="https://example.com/private.png" width="24" height="24"/></svg>';
 await fs.writeFile(path.join(input,'external.svg'),external);
 const ext=await run('external',{...base,assets:[{...base.assets[0],filePath:'external.svg',sha256:hash(external)},...base.assets.slice(1)]},2);
 assert.equal(ext.report.assets[0].reason,'SVG_EXTERNAL_OR_UNSUPPORTED_REFERENCE');
 const restricted=await run('restricted',{...base,assets:[{regionId:'Icon',permission:'RESTRICTED'},...base.assets.slice(1)]},2);
 assert.equal(restricted.report.assets[0].status,'BLOCKED_PERMISSION');
 const missing=await run('missing',{...base,assets:base.assets.slice(0,2)},2);
 assert.equal(missing.report.missingCount,1);
 const substitution=await run('substitute',{...base,assets:[...base.assets.slice(0,2),{...base.assets[2],method:'APPROVED_SUBSTITUTE'}]},2);
 assert.equal(substitution.report.status,'PARTIAL_APPROVED_SUBSTITUTES');
 const hashFailure=await run('hash-mismatch',{...base,assets:[{...base.assets[0],sha256:'0'.repeat(64)},...base.assets.slice(1)]},2);
 assert.equal(hashFailure.report.assets[0].reason,'ASSET_HASH_CHANGED');
 console.log('ASSET_UI_RESULTS '+JSON.stringify({fixtureOnly:true,realFigma:false,clipboardCopy:true,staleClipboardRejected:true,svgDownload:true,pngDownload:true,permissionBlockedBeforeAction:true,decodedAssets:3,uniqueFiles:2,unsafeSvgBlocked:true,externalSvgBlocked:true,missingAssetBlocked:true,substitutePartial:true,tamperingBlocked:true}));
}finally{if(browser)await browser.close();server.close();await fs.rm(root,{recursive:true,force:true})}
