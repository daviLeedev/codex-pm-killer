#!/usr/bin/env node
/** Allowlisted lean deployment. Never copy benchmark cases, history, or old mandatory runtime. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {cliArg,required,fileHash,atomicWrite} from './fidelity/core.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),arg=cliArg('out');
required(arg,'Usage: node scripts/package-visual-first.mjs --out NEW_DIR');
const out=path.resolve(arg);await fs.mkdir(path.dirname(out),{recursive:true});await fs.mkdir(out);
const files=['SKILL.md','VERSION','agents/openai.yaml','references/v6.4.9-visual-first.md','scripts/visual-first/review.mjs','scripts/visual-first/pixels.py','scripts/fidelity/core.mjs','scripts/fidelity/trace-css.mjs','scripts/fidelity/asset-export-ui.mjs','scripts/fidelity/asset-intake.mjs','scripts/fidelity/inventory.mjs','scripts/fidelity/extract-svg-raster.py','scripts/fidelity/windows-clipboard.mjs'];
const hashes={};
for(const f of files){const dest=path.join(out,f);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(path.join(root,f),dest);hashes[f]=await fileHash(dest)}
await atomicWrite(path.join(out,'package-manifest.json'),{version:(await fs.readFile(path.join(root,'VERSION'),'utf8')).trim(),files:hashes});
console.log(JSON.stringify({status:'PACKAGED',files:files.length,out}));
