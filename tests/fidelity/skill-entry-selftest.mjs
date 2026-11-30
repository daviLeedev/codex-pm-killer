#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const entry=fs.readFileSync(path.join(root,'SKILL.md'),'utf8');
const legacy=fs.readFileSync(path.join(root,'references/legacy-skill-v6.4.2.md'),'utf8');
assert(Buffer.byteLength(entry)>500&&Buffer.byteLength(entry)<3500);
for(const name of ['review.mjs','compare','inspect','verify','Visual First','v6.4.9-visual-first.md'])
 assert(entry.includes(name),'missing mandatory executable reference '+name);
assert(entry.includes('no Figma MCP')||entry.includes('No Figma MCP')||entry.includes('no Figma MCP,'));
assert(!/coverage-census\.mjs|region-planner\.mjs|runtime\/pmk\.mjs/.test(entry),'legacy runtime must not be a mandatory entry path');
assert(legacy.length>20000,'legacy procedures must be preserved');
console.log('PASS compact skill entry and preserved detail protocol ('+Buffer.byteLength(entry)+' bytes)');
