# Visual-first comparison (v6.4.9 C)

Use the actual host's authenticated read-only Figma viewer. No Figma API, MCP, Dev Mode or plugin. Understand the overall layout, component roles, images/icons, text and repeated patterns first; inspect essential dimensions and acquire authorized assets as needed. Implement semantic components using the coding model's own judgment. Do not enumerate every Figma layer, force a component tree, or delay implementation for a coverage report.

## Compare

Node 22+, existing app's Playwright Chromium, and Python with Pillow are needed for this optional executable helper. Use an authorized reference capture of the actual design, a real local app, and identical viewport, scale, state and content. Set FIDELITY_PYTHON if necessary. Do not resize images to make comparison pass. Default captureMode is viewport; use fullPage only when the reference covers the same full-page extent.

Prepare a small private config (illustrative geometry only; measure actual values):

```json
{
  "schemaVersion": 1,
  "appRoot": "/absolute/app",
  "url": "http://127.0.0.1:5173/",
  "reference": "/private/reference.png",
  "width": 375,
  "height": 800,
  "components": [
    {"id":"card","selector":".product-card","box":{"x":12,"y":100,"width":350,"height":150}}
  ],
  "checks": [
    {"id":"card-gap","componentId":"card","selector":":scope","property":"gap","expected":12,"source":"FIGMA_UI_MEASURED","tolerance":1}
  ]
}
```

Components are proposed by the AI from the design and existing application, not dictated by layer IDs. Use a unique actual root selector and the observed reference rectangle. Checks are optional; add a few relevant direct observations only, not an exhaustive inventory. Use :scope for the component itself, a relative CSS selector for its descendants. Unresolved or ambiguous selectors remain unknown. Supported properties include geometry, padding, gap, font size/weight/line height/letter spacing, color, radius, opacity, fit/position, clipping, alignment, text, elementPresent and imageLoaded. font-family is diagnostic only, not glyph proof; complex CSS values may be unevaluable. Host observations are not independent Gold.

```sh
node scripts/visual-first/review.mjs compare --config PRIVATE/config.json --out PRIVATE/before
```

The report localizes grouped pixel discrepancies, resolves scoped DOM candidates and shows measured check results. Inspect relevant Figma properties and actual CSS using normal tools before attributing a cause. If new observations are needed, capture a new baseline before editing. Re-run compare after edits using a new output directory and the same reference and config. Review actual glyphs, original asset application, crop, scroll, interactions and build/type checks. The helper is diagnostic only. This package contains compare only; no PM Killer inspect, CSS trace or verify verdict implementation. Use official authorized exports and never bypass restrictions or substitute the whole design screenshot for semantic implementation. No model calls, Gold or host routing.
