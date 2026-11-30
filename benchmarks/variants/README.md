# v6.4.9 frozen benchmark distributions

These are distinct experiment treatments, not versions of the evaluator. A has no PM Killer package. The orchestrator alone may access this README, lock, repository, prior benchmarks and independent evaluator. Each development agent receives ONLY its own skill folder and the same short user prompt. No cross-group access or inherited previous conversation.

| Group | Skill folder | Payload | Capabilities |
|---|---|---|---|
| A | none | none | ordinary host tools |
| B | figma-fidelity-guide | 1 file | historical five-rule SKILL.md, exact original bytes |
| C | pmk-visual-core | 8 files | visual-first guidance, compare, scoped DOM, pixel hotspots |
| D | codex-pm-killer | 14 files | same compare core, inspect/trace, verify, optional existing authorized asset helpers |

Each distributed folder also has package-manifest.json. D includes the optional asset helpers from the original full v6.4.9, C does not; D vs C is therefore a package-level contrast, not an isolated estimate of trace/verify causality. All groups retain the same ordinary Figma browser/export and editing tool rights. The same comparison source module, pixels.py, core.mjs and VERSION are physically byte-identical in C/D. C cannot invoke D's packaged inspect/verify and contains no trace implementation. C may still self-review using its ordinary tools and run compare again. No model capabilities are artificially restricted.

The B SKILL.md is restored from the supplied v6.4.8 ablation ZIP (skill-variants/B/figma-fidelity-guide/SKILL.md), SHA-256 c782359ad8ed6667f91f926f394ad3dc63f42f5a80f18955b474b8abd4855b80. The payloads are UTF-8 LF normalized for stable Windows/Linux packaging. Source-to-payload lock: v649.lock.json. Do not regenerate the lock during a benchmark. Do not modify skills or copy files between variants.

## Reproduce and verify (orchestrator only)

From the pinned candidate repository checkout with Node 22+:

```sh
node scripts/package-benchmark-variants.mjs --out ./dist/frozen-v649
node scripts/package-benchmark-variants.mjs --verify ./dist/frozen-v649
```

The builder refuses an existing destination, source drift, unexpected/missing files and changed bytes. Each individual folder is a complete installable skill. GitHub Actions uploads the three individual packages and a combined archive with lock only after Linux/Windows tests pass. Never install the combined archive as one skill. If using the archives, unpack and verify against the lock before starting. Record each payload hash, exact source commit, actual activation, and actual delivered prompt. Do not give the lock/other groups/full repo to developers.

For explicit activation use the actual supported host mechanism for the corresponding skill name, in identical fashion for B/C/D. A receives no PM Killer-related instructions. Do not inject workflow advice to compensate for a group. Keep other host skills, model, reasoning, tooling, initial source, Figma rights, fonts, time and viewport identical. All skill files are private to their respective sessions. Native session and file isolation are host responsibilities, not guaranteed by the package lock.

## Independent regression scope

- Historical B exact hash.
- All payload and manifest hashes and exact file sets; tampering and unexpected files rejected.
- C and D shared modules match byte-for-byte.
- C rejects inspect/verify and lacks D-only code.
- Packaged C and D render and compare the same real local Vue/Chromium state and return identical report and PNG bytes.
- Packaged D traces CSS, verifies a multi-property/template fix, rejects a known outside-component regression and refuses ambiguous mapping.
- Original independent evaluators and historical Gold are unchanged. Tests use synthetic design reference, zero model calls. They do not establish real Figma model quality or isolation. Use fresh independent sessions for actual A/B/C/D, per previous experiment protocol.

No custom packaging or algorithm modification by the benchmark agent. If package verification fails, stop before model work and record the failure.
