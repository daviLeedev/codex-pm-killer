#!/usr/bin/env node
/** Compare-only CLI. Inspect, trace and verify are intentionally not distributed. */
import path from 'node:path';
import {cliArg,required} from '../fidelity/core.mjs';
import {config,newDir,compare,summary} from './compare-core.mjs';
required(process.argv[2]==='compare','COMPARE_ONLY: review.mjs compare --config FILE --out NEW_DIR');
const cfg=await config(cliArg('config')),out=await newDir(cliArg('out'),cfg);
console.log(JSON.stringify({report:path.join(out,'report.json'),...summary(await compare(cfg,out))}));
