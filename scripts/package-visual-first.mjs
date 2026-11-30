#!/usr/bin/env node
/** Backwards-compatible full D package entry point. */
import {cliArg,required} from './fidelity/core.mjs';
import {buildVariant,loadFrozen} from './package-benchmark-variants.mjs';
const out=cliArg('out');required(out,'Usage: node scripts/package-visual-first.mjs --out NEW_DIR');
const r=await buildVariant('D',out,await loadFrozen());
console.log(JSON.stringify({status:'PACKAGED',files:r.payloadFiles,out,payloadSha256:r.payloadSha256}));
