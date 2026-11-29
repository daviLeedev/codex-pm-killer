# 2×2 prompt × skill benchmark (exploratory v1)

This protocol supplements the frozen v6.3.3 evaluator and historical Gold; it does not replace or edit them. The prior v6.4.5 authenticated experiment used an 80-item exploratory Gold (79 evaluable), not the original 150. If authorized private Gold v2 and evidence can be restored, pin its existing hash before running; otherwise freeze a separately named independent Gold before any output is viewed. Never publish private Figma assets or hidden answers.

## Four independent native coding sessions
- A0 = no PM Killer, minimal prompt.
- A1 = no PM Killer, detailed prompt.
- B0 = PM Killer pinned candidate commit (v6.4.7 for the next experiment), same minimal prompt as A0.
- B1 = same pinned skill, same detailed prompt as A1.

Minimal prompt, verbatim (replace only FIGMA_URL with the same actual frame URL for all):
"아래 Figma의 Mobile Home 화면을 Vue 3, TypeScript, SCSS로 원본과 최대한 동일하게 구현해줘. FIGMA_URL"

Detailed prompt, verbatim:
"아래 Figma의 Mobile Home 화면을 Vue 3, TypeScript, SCSS로 원본과 최대한 동일하게 구현해줘. FIGMA_URL 실제 Figma 브라우저에서 레이어와 Properties를 조사하고, 공식 SVG/PNG/JPG 내보내기로 가능한 원본 에셋을 확보해. 실제 웹 브라우저에서 Figma와 비교하여 불일치를 찾아 수정하고, 작업 한도 안에서 검수와 수정을 반복해. 실행 가능한 결과물을 제출해."

For v6.4.7, B uses region planning through its skill entrypoint. Do not add region-planning instructions to the user prompt. No other workflow suggestions to A0/B0; installing and invoking B's skill is the treatment. Common neutral host policy and technical environment must be byte-equivalent: no private APIs, identical tool rights, same model/reasoning, seed, fonts, viewport and GO wall limit. A may voluntarily investigate, export and self-review; do not disable normal capabilities. Record exact actual inbound inputs and tool transcripts privately, not merely intended prompts. Do not preload prior implementation, evaluator observations, measured dimensions or B's reports. Same user-visible Figma and permissions. Each group uses independent context, fresh source, distinct tabs/download folders and exclusive clipboard lease. Actual parallel agents within a group are not allowed in this experiment. If filesystem read isolation is unavailable, mark exploratory/unverified contamination risk. Counterbalance order across independent repeats; do not use earlier group output as context. Native Codex subscription only unless new paid budget explicitly authorized; unavailable tokens/cost remain UNAVAILABLE.

## Track I
Four implementations from scratch. Each has independent initial and final captures. Use identical evaluator, capture states and precommitted tolerance; independent evaluator receives blinded group labels. Same Figma reference and screenshot size. Score MATCH/MISMATCH/NOT_EVALUABLE; retain 80 or 150 denominator as actually frozen. Separate full and regional RGB MAE (not a perceptual metric), structural missing, asset coverage and scroll/crop, time. Do not expose score results during execution.

## Track II
Separate four fresh sessions from the same independently proven faulty Vue source, >=20 defects and >=20 healthy controls, hidden mutation list. Identical authorized asset pack. Minimal prompt: "이 화면을 Figma 원본과 최대한 동일하게 수정해줘. FIGMA_URL". Detailed variant adds layer/Properties investigation, browser review, official assets and iterative fixes. Track II starts only after fixture proof; it does not block Track I. Report recall, precision, verified fixes, regressions, missed defects separately.

## Interpretation
- A1−A0 = detailed-prompt effect without skill.
- B0−A0 = skill effect in ordinary usage.
- B1−A1 = incremental skill effect given detailed prompting.
- B1−B0 = detailed-prompt effect with skill.
- (B1−A1)−(B0−A0) = interaction.
- B0 vs A1 = product goal: short prompt with skill should beat strong detailed baseline.
For error/time metrics lower is better; no fabricated aggregate or causal claims from n=1. At least 3 fresh repetitions per cell for descriptive paired variation, across unfamiliar screens before generalizing. Keep model/seed/skill/evaluator hashes fixed within a comparison. No benchmark-driven evaluator changes. B's 90% confirmed recall, 90% precision, 95% evaluable coverage, zero P0 omissions/regressions and >=50% fewer residual major errors remain goals, not forced pass scores.

## Required preflight and evidence
Check authenticated read-only Figma access, actual frame, SVG/PNG file transfer, same viewport, actual app build/capture, exact prompt delivery, native independent contexts, time limit, skill access boundaries, hidden evaluator and asset licenses. Prepare separate private run IDs. No paid requests without explicit approval. If independent execution or real Figma is unavailable, report BLOCKED; if isolation cannot be proven, classify exploratory. If old Gold is missing, new Gold is separately frozen before candidate work, not reconstructed from past scores. Publish only redacted summary, no private evidence.

Run summary validation:
```sh
node benchmarks/factorial/summarize.mjs --input PRIVATE/factorial-results.json --out PRIVATE/factorial-summary.json
```
See fixture in tests/fidelity/v646-factorial-selftest.mjs for schema. This validates recorded parity and calculates contrasts; does not prove actual native session isolation, authenticity or metering.
