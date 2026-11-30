---
name: codex-pm-killer
description: Implement or refine Figma screens using visual-first component understanding, authorized assets, real-browser comparison and focused, verified corrections. No Figma MCP/API, plugins or Dev Mode.
---

# PM Killer — Visual First (v6.4.9)

1. **See.** Look at the whole design first. Recognize meaningful components and the images, icons, text, controls and relationships within them. Let the model choose semantic HTML, layout and reusable components. Inspect the visible Figma properties needed for the overall structure and obtain original assets through authorized Copy as SVG / Export.
2. **Build.** Implement a complete working screen with the project's normal tools. Use Flex/Grid and semantic structure where appropriate. Do not reproduce every Figma layer as a DOM element or use a full-screen design image as the implementation.
3. **Compare.** Render the real app and compare with the same Figma state. Use the executable comparison in `references/v6.4.9-visual-first.md` when available: `node scripts/visual-first/review.mjs compare --config PRIVATE/config.json --out PRIVATE/before`. A few meaningful component bounds/selectors suffice; no exhaustive inventory, graph or property queue.
4. **Refine.** Inspect the meaningful discrepancies first. Use the component-scoped `inspect` command; optionally trace actual CSS mismatches. Measure the relevant detail in Figma (spacing, typography, geometry, crop, etc.), then fix the underlying cause with normal editing tools. Related CSS and Vue changes may be made together. Preserve unrelated user changes.
5. **Verify.** Use `review.mjs verify` with explicit measured targets or visual regions and a fresh same-state browser capture. Revert only your own rejected edits, recheck the screen and affected behavior, run appropriate build/type checks. Check actual text, assets, scrolling and interactions; report anything unverified rather than claiming pixel-perfect completion.

Use the existing authenticated read-only Figma browser; no Figma MCP, private APIs or permission bypass. If the helper, Figma access or matching reference is unavailable, continue with available legitimate inspection and report the limitation. Keep screenshots and evidence private. The model decides how to implement; the helper diagnoses and measures rather than orchestrating every action. No benchmark Gold or historical task data in development context.
