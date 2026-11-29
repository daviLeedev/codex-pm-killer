#!/usr/bin/env node
/** Opt-in Windows clipboard bridge for a native browser host, no clipboard contents in logs.
 * Invoke snapshot immediately before official Copy as SVG and capture immediately after.
 * The user/host must verify visible layer and copy authorization separately.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {cliArg,sha256,load,atomicWrite,required} from './core.mjs';
const op=process.argv[2],receipt=cliArg('snapshot'),layer=cliArg('layer-id'),out=cliArg('out');
required(process.platform==='win32','WINDOWS_REQUIRED');
required(process.argv.includes('--clipboard-consent')&&cliArg('permission')==='ALLOWED','EXPLICIT_CLIPBOARD_CONSENT_AND_EXPORT_PERMISSION_REQUIRED');
required(['snapshot','capture'].includes(op)&&receipt&&layer,'Usage: windows-clipboard.mjs snapshot|capture --snapshot PRIVATE.json --layer-id ID --permission ALLOWED --clipboard-consent [--out FILE.svg]');
const read=()=>{
 const r=spawnSync('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',"[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); [Console]::Write((Get-Clipboard -Raw -Format Text))"],{encoding:'utf8',timeout:10000,maxBuffer:16*1024*1024,windowsHide:true});
 required(r.status===0,'HOST_CLIPBOARD_READ_FAILED');return Buffer.from(r.stdout,'utf8');
};
if(op==='snapshot'){
 const data=read();await atomicWrite(receipt,{schemaVersion:1,layerId:layer,previousSha256:sha256(data),createdAt:Date.now()});console.log('CLIPBOARD_SNAPSHOT_HASH_RECORDED');
}else{
 required(out&&path.extname(out).toLowerCase()==='.svg','SVG_OUTPUT_REQUIRED');
 const s=await load(receipt);required(s.layerId===layer&&Date.now()>=s.createdAt&&Date.now()-s.createdAt<=120000,'STALE_OR_WRONG_LAYER_SNAPSHOT');
 const data=read();required(sha256(data)!==s.previousSha256,'STALE_CLIPBOARD_USE_OFFICIAL_EXPORT');
 required(/^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(data.toString('utf8')),'CLIPBOARD_NOT_SVG');
 await fs.writeFile(out,data,{flag:'wx',mode:0o600});
 console.log(JSON.stringify({status:'CAPTURED_NEEDS_INTAKE',layerId:layer,method:'COPY_AS_SVG',sha256:sha256(data),bytes:data.length}));
}
