---
name: codex-pm-killer
description: Use for Figma-to-code, reconstructing a supplied Figma design, implementing a screen from a Figma link, and visual fidelity QA/detail repair. Execute the PM Killer runtime with the host's authenticated view-only Figma browser, real web app and Chromium; inspect layers and properties, obtain authorized assets, plan render units, implement, measure and repair. No Figma MCP/API, Dev Mode or plugin.
---

# Codex PM Killer — Rendering Runtime (v6.4.8)

For a Figma implementation request, use the unified runtime, not only these written instructions. Preserve actual app architecture; do not fabricate measurements, access, assets or completion. Do not inject benchmark Gold into development context.

## Start
Use Node 22+, a real local app, Playwright Chromium, authenticated visible Figma Layers/Properties and private evidence. Read `references/v6.4.8-runtime.md` for the small config and commands. Run `node scripts/runtime/pmk.mjs init --workspace PRIVATE/run --config PRIVATE/config.json`, then `next` and `submit` until the current task is complete or genuinely blocked. The runtime uses actual subprocesses; the host agent supplies browser observations and edits, not a separate paid model. No Figma MCP, REST/private API, plugins or Dev Mode. Only authorized copy/export.

## Workflow
1. Inspect the actual frame and visible hierarchy, measure required regions and preserve evidence hashes. Submit inventory and census through the runtime; it calls inventory.mjs and coverage-census.mjs. Inspect the generated render graph and property queue before coding. Reinspect meaningful missing observations, don't individually reproduce internal vector paths as DOM. Unresolved source nodes remain unresolved.
2. Use the adaptive region plan generated before source changes. Submit plan, explicitly record genuine scope limitations. Obtain official SVG/PNG/JPG exports as needed and submit asset receipts through asset-intake.mjs. Read `references/v6.4.5-asset-acquisition.md` and `references/v6.4.6-native-qa.md` for authorized raster extraction and consented Windows clipboard. Never treat substitutes as original photo bytes.
3. Implement the returned task. Use next and submit checkpoint; runtime executes discover-dom.mjs, match-regions.mjs and detect.mjs against actual Chromium. Keep verified properties of prior sections. Scope limitations remain PARTIAL. Use batch capture only for already-implemented work; no fake incremental checkpoints.
4. After integrated implementation use repair-start and native repair next/submit. It calls trace-css.mjs, cause-clusters.mjs, patch-transaction.mjs and verify-patch.mjs for actual supported CSS proposals. Use plan-fix.mjs and context-pack.mjs for bounded relevant source/evidence when useful. A missing/ambiguous issue is not a successful repair. Recover interrupted transactions. Unsupported dynamic structure or visual-only fixes require actual before/after verification, not invented transaction outcomes.
5. Finish with a fresh complete capture, record missing properties and source layers, check typography (actual glyphs), images/asset hashes and scrolled states, real build/typecheck and independent reviewer with Figma access. Runtime finish is never final DONE; if using legacy strict controller see run.mjs and `references/fidelity-execution.md`. Independent review and full evidence are required. No screenshot substitution for semantic implementation.

## Execution and comparison
- Host provides actual browser and skill loading capability; explicit project instruction may activate it, but automatic routing cannot be guaranteed. Do not claim a hook exists. Follow `assets/pmk-project-agents.example.md` only if explicit activation is intended; preserve existing instructions.
- Runtime records commands, exit codes, input/plan commitments and capture hashes. No model API calls or hard wall-time/token guard; host owns limits. Use `references/verified-fix-loop.md` for strict repair contracts.
- Preserve historical Gold/evaluator. A gets identical normal tools, no PM Killer or hidden data. Test automatic activation separately from explicit use. Never count a partial observation as full fidelity.
- Keep raw Figma evidence, code, assets and credentials private; only sanitized aggregates in public Git. Legacy detail procedures remain in `references/legacy-skill-v6.4.2.md`.
