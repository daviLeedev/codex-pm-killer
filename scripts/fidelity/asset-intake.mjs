#!/usr/bin/env node
/** Validates authorized UI exports or user-supplied assets into a private content-addressed pack.
 * No Figma calls. Does not convert a layer export into a claim of original imported photo bytes.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {cliArg,load,fileHash,atomicWrite,required,verifiedFile,isSha,safePath,sha256} from './core.mjs';
const designFile=cliArg('design'),manifestFile=cliArg('manifest'),rootArg=cliArg('root'),outArg=cliArg('out-dir');
required(designFile&&manifestFile&&rootArg&&outArg,'Usage: asset-intake.mjs --design VERIFIED.json --manifest ASSET_RECEIPTS.json --root PRIVATE_INPUT --out-dir NEW_PRIVATE_PACK');
const root=await fs.realpath(rootArg),out=path.resolve(outArg),design=await load(designFile),manifest=await load(manifestFile);
required(design.status==='VERIFIED_EVIDENCE_FILES'&&Array.isArray(design.regions),'VERIFIED_DESIGN_INVENTORY_REQUIRED');
const designHash=await fileHash(designFile);
required(manifest.schemaVersion===1&&manifest.designSha256===designHash&&Array.isArray(manifest.assets)&&manifest.assets.length<=200,'ASSET_MANIFEST_DESIGN_MISMATCH');
const fixtureOnly=manifest.fixtureOnly===true;
required(!fixtureOnly||process.argv.includes('--fixture-only'),'SYNTHETIC_ASSETS_REQUIRE_FIXTURE_MODE');
required(!out.startsWith(root+path.sep)&&out!==root,'OUTPUT_PACK_MUST_BE_SEPARATE_FROM_INPUT_ROOT');
await fs.mkdir(out,{recursive:false,mode:0o700});
await fs.mkdir(path.join(out,'assets'),{mode:0o700});
const requiredRegions=design.regions.filter(r=>r.required!==false&&(['img','image','icon','logo','illustration'].includes(String(r.role).toLowerCase())||(r.assetKind&&!['none','NONE'].includes(r.assetKind))));
const byRegion=new Map(),errors=[],results=[],seen=new Set();
for(const x of manifest.assets){
 if(!x||typeof x.regionId!=='string'||byRegion.has(x.regionId)){errors.push('DUPLICATE_OR_INVALID_REGION_RECEIPT');continue}
 byRegion.set(x.regionId,x);
 if(!design.regions.some(r=>r.id===x.regionId))errors.push('UNKNOWN_DESIGN_REGION:'+x.regionId);
}
const methods={COPY_AS_SVG:'svg',FIGMA_EXPORT_SVG:'svg',FIGMA_EXPORT_PNG:'png',FIGMA_EXPORT_JPG:'jpg'};
const mime={svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',webp:'image/webp'};
const require=createRequire(path.resolve(process.cwd(),'package.json'));
let chromium;try{({chromium}=require('playwright'))}catch{({chromium}=require('@playwright/test'))}
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({offline:true,javaScriptEnabled:true});
 await context.route('**/*',route=>route.abort());
 const page=await context.newPage();
 async function inspect(bytes,ext){
  required(bytes.length>0&&bytes.length<=16*1024*1024,'ASSET_SIZE_LIMIT');
  if(ext==='png')required(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),'PNG_SIGNATURE_INVALID');
  if(ext==='jpg')required(bytes[0]===255&&bytes[1]===216,'JPEG_SIGNATURE_INVALID');
  if(ext==='webp')required(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP','WEBP_SIGNATURE_INVALID');
  const value=await page.evaluate(async({svg,base64,mime})=>{
   let embeddedRaster=false;
   if(svg!==null){
    if(/<!DOCTYPE|<!ENTITY|<\?(?!xml\b)/i.test(svg))return {error:'UNSAFE_XML_DECLARATION'};
    const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),root=doc.documentElement;
    if(root.localName!=='svg'||root.namespaceURI!=='http://www.w3.org/2000/svg'||doc.querySelector('parsererror'))return {error:'INVALID_SVG_XML'};
    const nodes=[root,...root.querySelectorAll('*')];
    if(nodes.length>20000)return {error:'SVG_NODE_LIMIT'};
    const forbidden=new Set(['script','foreignobject','iframe','object','embed','style','animate','animatemotion','animatetransform','set','discard','a','audio','video']);
    for(const el of nodes){
     if(el.namespaceURI!=='http://www.w3.org/2000/svg'||forbidden.has(el.localName.toLowerCase()))return {error:'UNSAFE_SVG_ELEMENT'};
     for(const attr of el.attributes){
      const key=attr.localName.toLowerCase(),v=attr.value;
      if(attr.namespaceURI==='http://www.w3.org/2000/xmlns/')continue;
      if(key.startsWith('on')||key==='base'||/javascript\s*:|vbscript\s*:|@import|expression\s*\(/i.test(v)||v.includes('\\'))return {error:'UNSAFE_SVG_ATTRIBUTE'};
      if(key==='href'){
       if(/^#[A-Za-z0-9_.:-]+$/.test(v))continue;
       if(el.localName==='image'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(v)){embeddedRaster=true;continue}
       return {error:'SVG_EXTERNAL_OR_UNSUPPORTED_REFERENCE'};
      }
      if(/url\s*\(/i.test(v)){
       const stripped=v.replace(/url\(\s*['"]?#[A-Za-z0-9_.:-]+['"]?\s*\)/gi,'');
       if(/url\s*\(/i.test(stripped))return {error:'SVG_EXTERNAL_OR_UNSUPPORTED_URL'};
      }
     }
    }
   }
   const img=new Image();
   img.src='data:'+mime+';base64,'+base64;
   try{await img.decode()}catch{return {error:'BROWSER_IMAGE_DECODE_FAILED'}}
   if(!(img.naturalWidth>0&&img.naturalHeight>0)||img.naturalWidth*img.naturalHeight>40000000)return {error:'INVALID_OR_EXCESSIVE_DIMENSIONS'};
   return {width:img.naturalWidth,height:img.naturalHeight,embeddedRaster};
  },{svg:ext==='svg'?bytes.toString('utf8'):null,base64:bytes.toString('base64'),mime:mime[ext]});
  required(!value.error,value.error);return value;
 }
 for(const r of requiredRegions){
  const x=byRegion.get(r.id),row={regionId:r.id,required:true,status:'BLOCKED_NOT_ACQUIRED'};
  if(!x){results.push(row);continue}
  seen.add(r.id);
  try{
   if(!x.filePath){
    row.status=x.permission==='RESTRICTED'?'BLOCKED_PERMISSION':x.permission==='UNKNOWN'?'BLOCKED_PERMISSION_UNKNOWN':'BLOCKED_NOT_ACQUIRED';
    results.push(row);continue;
   }
   const direct=Object.hasOwn(methods,x.method);
   const supplied=x.method==='USER_SUPPLIED',substitute=x.method==='APPROVED_SUBSTITUTE';
   required(direct||supplied||substitute,'UNKNOWN_ASSET_SOURCE');
   required(typeof x.licenseOrPermission==='string'&&x.licenseOrPermission.trim().length>0,'ASSET_USE_PERMISSION_REQUIRED');
   if(direct){
    required(x.permission==='ALLOWED','FIGMA_EXPORT_NOT_AUTHORIZED');
    required(x.selectedLayerId===r.id,'EXPORT_LAYER_NOT_BOUND_TO_DESIGN');
    required(isSha(x.evidenceSha256)&&x.evidencePath,'EXPORT_ACTION_EVIDENCE_REQUIRED');
    await verifiedFile(root,x.evidencePath,x.evidenceSha256);
   }
   required(isSha(x.sha256),'ASSET_HASH_REQUIRED');
   const input=await fs.realpath(safePath(root,x.filePath));
   required(input.startsWith(root+path.sep),'ASSET_PATH_ESCAPE');
   const stat=await fs.stat(input);required(stat.isFile()&&stat.size<=16*1024*1024,'ASSET_FILE_INVALID');
   const bytes=await fs.readFile(input);required(sha256(bytes)===x.sha256,'ASSET_HASH_CHANGED');
   let ext=path.extname(input).slice(1).toLowerCase();if(ext==='jpeg')ext='jpg';
   required(Object.hasOwn(mime,ext)&&(!direct||methods[x.method]===ext),'ASSET_FORMAT_MISMATCH');
   const actual=await inspect(bytes,ext),relative='assets/'+x.sha256+'.'+ext,destination=path.join(out,relative);
   try{await fs.writeFile(destination,bytes,{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e;required(await fileHash(destination)===x.sha256,'DEDUP_HASH_MISMATCH')}
   Object.assign(row,{status:direct?'FIGMA_LAYER_EXPORT_BYTES_VERIFIED':supplied?'USER_SUPPLIED_BYTES_VERIFIED':'SUBSTITUTE_BYTES_VERIFIED',method:x.method,path:relative,sha256:x.sha256,format:ext,bytes:bytes.length,...actual,
    originalImportedRasterBytesProven:false,originalVisualFidelityProven:false});
  }catch(e){row.status='BLOCKED_INVALID_ASSET';row.reason=e.message}
  results.push(row);
 }
 for(const [id,x] of byRegion)if(!seen.has(id))errors.push('UNEXPECTED_ASSET_RECEIPT:'+id);
}finally{await browser.close()}
const missing=results.filter(r=>r.status.startsWith('BLOCKED')),substitutes=results.filter(r=>r.status==='SUBSTITUTE_BYTES_VERIFIED');
const report={schemaVersion:1,fixtureOnly,designSha256:designHash,manifestSha256:await fileHash(manifestFile),status:errors.length||missing.length?'BLOCKED_ASSET_INTAKE':substitutes.length?'PARTIAL_APPROVED_SUBSTITUTES':'ASSET_BYTES_READY_NEEDS_RUNTIME_QA',
 assets:results,errors,requiredCount:requiredRegions.length,missingCount:missing.length,substituteCount:substitutes.length,
 warning:'Source and authorization are host attestations. File hash and browser decode prove bytes only; layer exports may be cropped/resampled. Never infer original source photo or visual equality.'};
await atomicWrite(path.join(out,'asset-lock.json'),report);console.log(JSON.stringify({status:report.status,required:report.requiredCount,missing:report.missingCount,substitutes:report.substituteCount,errors}));
if(report.status!=='ASSET_BYTES_READY_NEEDS_RUNTIME_QA')process.exitCode=2;
