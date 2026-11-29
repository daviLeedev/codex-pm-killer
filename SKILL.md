---
name: codex-pm-killer
description: Inspect view-only Figma designs using a host-provided authenticated browser (Codex, Claude Code, Gemini CLI, or another capable coding agent) without Figma MCP/API, extract observable layout/typography/spacing values and layer hierarchy, implement them in the existing web app, and iteratively verify rendered UI with Playwright and documented evidence. Use for Figma-to-code, pixel-accuracy audits, UI reconstruction, and especially strict detail-fix after an initial rough UI has been implemented, when the user provides a Figma link or an already-open Figma browser tab.
---

# Codex PM Killer — Evidence-Driven Fidelity (v6.4.7)

**Purpose:** reproduce an observed Figma view-only design in a real Vue app using measured UI differences, CSS root-cause candidates, scoped code changes and independent browser re-verification. The skill must execute tools, not just promise pixel-perfect results.

## Required environment
- Authenticated Figma browser with visible read-only Layers/Properties; **no Figma MCP, REST/GraphQL/private API, plugin, or Dev Mode**.
- Actual app files, Node 22+, local Vue server and Playwright Chromium. If unavailable, report PARTIAL/BLOCKED; do not fabricate access.
- Private `.design-qa/` proof and an independent second Figma reviewer. Use `references/provider-neutral-execution.md` and `scripts/host-preflight.mjs`.

## Mandatory B single-agent workflow
1. Inspect the entire requested Figma frame and repeating elements via the visible UI. Save paths/parent/order and measured Properties with source evidence SHA. Run `scripts/fidelity/inventory.mjs` (no invented values). Independently enumerate the visible Layers tree in two top-to-bottom sweeps; include stable path/parent/order, expanded state, child count and hashed panel evidence. Run `coverage-census.mjs` to reconcile the census and measured regions; unresolved coverage blocks the repair runner.
2. Obtain authorized SVG/PNG/JPG assets through visible Figma UI; run `asset-intake.mjs`. Follow `references/v6.4.5-asset-acquisition.md` for export receipts, `extract-svg-raster.py`, and consented Windows clipboard support. Never bypass restrictions or treat substitutes as originals. Verify crop and scroll.
3. Follow `references/v6.4.7-region-planning.md` and `references/v6.4.6-native-qa.md`: run `region-planner.mjs` before coding, then `section-progress.mjs init/next/record/final` with fresh full-screen evidence. Follow ordered tasks; check reuse candidates and regressions, record partial checkpoints, and perform final integration plus independent review. Use `visual-worklist.py` for same-size pixel diagnostics.
4. Initialize `scripts/fidelity/run.mjs init` and enter `observe` with the verified design inventory. Read `references/fidelity-execution.md`. Skipping controller states or claiming DONE after build only is forbidden.
5. Run the real Vue app and call `scripts/fidelity/discover-dom.mjs --url http://localhost:PORT`. Use `match-regions.mjs`, `detect.mjs` and controller `capture/map/detect` stages. Missing, extra or ambiguous regions cannot silently disappear. Optional unmeasured grouping-only nodes are explicitly NON_RENDERING_WRAPPER, never MATCH; audit their descendants.
6. For every P0/P1 defect, collect applied CSS rule candidates via `trace-css.mjs`; use `plan-fix.mjs` to prioritize parent offset causes. Source-path hints are hypotheses, not established causes. See `references/css-root-cause.md`.
7. Use `context-pack.mjs` to pass only 1–3 priority issues, evidence/delta and pertinent Vue source snippets to the coding model. Do not send the full historic skill or benchmark hidden Gold.
8. Prefer native-repair.mjs init/next/submit when the native agent has no JS model adapter. An explicitly scoped incomplete census may allow observed-region repair, never full PASS. Prefer repair-loop.mjs only with a trusted host proposal adapter; run `patch-transaction.mjs apply` for a single scoped CSS property, RECAPTURE the identical browser state/viewport, rerun full-scope detection, then `patch-transaction.mjs finalize --verification ...`. It reruns `verify-patch.mjs`; any target unresolved or new/worsened P0/P1 regression triggers automatic rollback. Read `references/verified-fix-loop.md`.
9. Record `run.mjs diagnose/patch/verify/next`. Continue until errors are resolved or the authorized iteration/budget is reached. The runner supports opt-in insertion of one missing static text region only. Interactive, dynamic or multi-node template edits require separate reviewed implementation and functional regression. A vanished issue is not resolution: the runner requires explicit matching property evidence.
10. Require a DIFFERENT actor with real Figma access to inspect the final screen, plus new app browser capture, full-page and affected-neighbor regression and build/typecheck. Use `run.mjs review/done`. Unresolved required regions => PARTIAL, never false PASS.

## Evidence, assets, privacy
- Distinguish directly measured Figma properties, rendered DOM/CDP CSS and unverified estimates. CSS `font-family` declaration alone does not attest actual used glyph font.
- Check spacing/geometry/text/child order/icons/image loading/scroll separately. `visual-diff.mjs` provides diagnostic overlays, not proof by itself.
- Substitute assets can prove placement, size/cropping and loading but NEVER original-photo pixel equivalence.
- Store raw client Figma screenshots, code, tokens and browser sessions privately; only sanitized summaries belong in public Git.
- `implement` mode builds then validates; `detail-fix` mode must preserve current architecture and reproduce the reported problem before editing.

## Benchmark and multi-agent boundaries
- A Plain Prompt cannot read this skill, pre-extracted B/C Figma properties or hidden Gold. B uses this single-agent loop. C requires actually overlapping native subagents, not sequential role labels.
- The official independent v6.3.3 End-to-End + QA evaluator and Gold are **unchanged** and never exposed to development agents. Start with B improvements before optimizing C.
- For role locks/capabilities read `references/v6-multi-agent.md`. The repair runner retrieves relevant historical risk checks by issue category/property; VERIFIED and HEURISTIC remain distinct. Cross-project lessons are advisory only (`references/knowledge-loop.md`).

## Compatibility
Historical procedures are preserved in `references/legacy-skill-v6.4.2.md`. The host must supply and attest real browser/model access.
