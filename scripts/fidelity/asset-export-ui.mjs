/** Playwright host helper. Uses only the selected layer's visible, authorized Figma UI.
 * Host supplies the existing authenticated page and observed UI callbacks. No login, network extraction, or private API.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {sha256,required} from './core.mjs';

export async function captureSelectedAsset({page,layerId,readSelectedLayer,trigger,method,permission,outputDir,clipboardConsent=false,readHostClipboard=null,fixtureOnly=false,timeout=15000}){
 const origin=new URL(page.url());
 const allowed=fixtureOnly?['localhost','127.0.0.1','[::1]'].includes(origin.hostname):origin.protocol==='https:'&&(origin.hostname==='figma.com'||origin.hostname.endsWith('.figma.com'));
 required(allowed,'AUTHORIZED_FIGMA_PAGE_REQUIRED');
 if(permission!=='ALLOWED')return {status:permission==='RESTRICTED'?'BLOCKED_PERMISSION':'BLOCKED_PERMISSION_UNKNOWN',layerId};
 required(typeof layerId==='string'&&layerId&&typeof readSelectedLayer==='function'&&typeof trigger==='function','VISIBLE_LAYER_AND_ACTION_CALLBACKS_REQUIRED');
 required(await readSelectedLayer()===layerId,'SELECTED_LAYER_MISMATCH');
 const ext={COPY_AS_SVG:'svg',FIGMA_EXPORT_SVG:'svg',FIGMA_EXPORT_PNG:'png',FIGMA_EXPORT_JPG:'jpg'}[method];
 required(ext,'UNSUPPORTED_OFFICIAL_UI_METHOD');
 let bytes,folder;
 try{
  if(method==='COPY_AS_SVG'){
   if(!clipboardConsent)return {status:'BLOCKED_HOST_CLIPBOARD_CONSENT',layerId};
   // Read only after explicit host/user consent. Never change or persist the previous clipboard.
   const read=readHostClipboard??(()=>page.evaluate(()=>navigator.clipboard.readText()));
   required(typeof read==='function','HOST_CLIPBOARD_READER_INVALID');
   let previous;
   try{previous=await read()}
   catch{return {status:'BLOCKED_HOST_CLIPBOARD_READ',layerId}}
   await trigger();
   let current;
   try{current=await read()}
   catch{return {status:'BLOCKED_HOST_CLIPBOARD_READ',layerId}}
   if(current===previous||!/^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(current))return {status:'COPY_UNCONFIRMED_USE_EXPORT',layerId};
   bytes=Buffer.from(current,'utf8');
  }else{
   const [download]=await Promise.all([page.waitForEvent('download',{timeout}),trigger()]);
   const failure=await download.failure();
   if(failure)return {status:'BLOCKED_HOST_DOWNLOAD',layerId};
   await fs.mkdir(outputDir,{recursive:true});
   folder=await fs.mkdtemp(path.join(outputDir,'export-'));
   const file=path.join(folder,'asset.'+ext);
   await download.saveAs(file);
   const stat=await fs.stat(file);
   if(stat.size>16*1024*1024)throw Error('ASSET_SIZE_LIMIT');
   bytes=await fs.readFile(file);
  }
  required(bytes.length>0&&bytes.length<=16*1024*1024,'ASSET_SIZE_LIMIT');
  required(await readSelectedLayer()===layerId,'LAYER_CHANGED_DURING_EXPORT');
  required(new URL(page.url()).origin===origin.origin,'PAGE_CHANGED_DURING_EXPORT');
  if(!folder){await fs.mkdir(outputDir,{recursive:true});folder=await fs.mkdtemp(path.join(outputDir,'export-'));await fs.writeFile(path.join(folder,'asset.'+ext),bytes,{flag:'wx',mode:0o600})}
  return {status:'CAPTURED_NEEDS_INTAKE',layerId,method,fixtureOnly,filePath:path.join(folder,'asset.'+ext),sha256:sha256(bytes),bytes:bytes.length};
 }catch(e){
  if(folder)await fs.rm(folder,{recursive:true,force:true});
  // Never log or return clipboard contents, authenticated URL, or sensitive download names.
  return {status:'BLOCKED_OR_FAILED_UI_ACTION',layerId,reason:e.message==='ASSET_SIZE_LIMIT'?'ASSET_SIZE_LIMIT':'UI_ACTION_OR_TRANSFER_UNCONFIRMED'};
 }
}
