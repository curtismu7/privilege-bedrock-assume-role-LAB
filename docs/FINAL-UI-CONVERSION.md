# Final UI conversion: privilege-bedrock-assume-role-LAB

Date: 2026-12-01

Standard: `AI-DEMO-Standalone/docs/specs/2026-11-29-final-ui-standard.md` @ `e56fcf3566897587b5dcff7bff3ca7154fd6e8c5`

PR: draft PR to be linked from the sweep report

Classification: agent run **none** · business story **yes** · Story **no** · take/e2e **no**
State at the end: **CONVERTED — original conversion and owner-requested full-name header amendment independently approved, draft PR; not merged; shared parked items and owner visual acceptance remain below.**

- [x] **2 Palette and shared packages** — 30 shared-file comparisons against canonical `origin/main` are recorded in `shared-bytes-final.txt` beside the external browser evidence. All production files match. One declared exception is `web/src/diagram-kit/diagramKit.test.js`: it intentionally retains its pinned pre-agent-run revision because this lab does not vendor `agent-run`, while canonical imports it. This is not production drift and its pin passes. All pins regenerate from the copied sources, and the lab's 32 script tests include every vendored pin. No DIVERGED lab-owned production file.
- [x] **3 Header** — shared `TopMenu`; lab navigation in the nav slot and five direct phone-sheet links; one View menu for theme/text size; `mode-seg` / `mode-mock` / `mode-real`; neutral selected tabs; no second lab `ModeToggle`. Compact desktop labels are Stories/Limits with full accessible names; phone sheet shows the full labels. **Owner amendment 2026-12-01:** the PBA monogram and `| Assumed role` compact substitute are removed. The complete visible `<h1>` is retained at every width, including long customer branding. The lab-owned grid puts the brand on its own row at narrower desktop and tablet widths, with tabs and tools below; wider widths remain one row where they fit. This deliberately exceeds the generic 64px header limit to honor the no-abbreviation instruction without clipping the name. No canonical shared file changed.
- [x] **4 Mode modal with honest lines** — shared `ModeModal` says everything is simulated, the release-note claim is limited, and the rest is UNVERIFIED. After dismissal no persistent badge is added; the mode selector still identifies Mock. The page no longer draws the old banner. Real stays unavailable and Mock-only: browser check confirmed `aria-disabled="true"` and unchanged `POST /api/mode {source:"real"}` → 409.
- [x] **5 Agent run** — N/A: no agent-run tab or `EvidenceColumn` in this lab, therefore no `agent-run` package added.
- [x] **6 Story** — N/A: no `web/src/story/` or Story mode. The thirteen business stories and talk track remain the existing page, not a Story overlay.
- [x] **7 Ping names** — lab-owned diagram, trace and observability wording uses AI Gateway and the other official product names. Tests pin the rendered trace titles without broad substring rejection of the valid new title. `server/diagrams/bedrock-assumed-role.json` is now explicitly lab-owned edited data rather than a byte-identical current studio export; README records the need to reconcile later exports before re-pinning. Shared lane-label rows remain parked below.
- [x] **8 Airline default** — `airlines` remains default and a fresh story is AirGuard Airlines. All thirteen scenarios, story tokens and vertical packs pass; no retired brand appears in the default run.
- [x] **9 Take and e2e** — N/A: this lab has no `video/take.py` or e2e suite. No recording, rehearsal or release attempted.
- [x] **10 README, CLAUDE.md, content pack and shelf entry** — run instructions, modal-only honesty and diagram provenance match the page. `npm run content-pack` regenerated and validated the committed pack. Shelf metadata remains explicitly provisional (port 7838 / D000), as before; no integration step claimed.
- [x] **11 Automated verification** — local fallback because `air-test` cannot resolve `curtiss-macbook-air.local`:
  - `npm test`: **228 server + 244 web + 32 scripts = 504 tests, 0 failed** (11/11 web files).
  - `npm run build`: Vite production build succeeded, 101 modules.
  - `npm run content-pack`: valid; `npm run doctor`: every check passed, including all 13 HTTP scenarios and netguard zero outbound.
  - `bash scripts/check-pins.sh <worktree>`: all seven package pins OK; lab vendored-pin tests pass. `ReleaseNotes.jsx` is included in the top-menu comparison and its required-file coverage via the existing `extra` mechanism; the shared pin itself covers only `TopMenu.jsx` and `top-menu.css`.
  - `STANDALONE_UI_CANONICAL=<canonical-css> bash scripts/check-ui-standard.sh`: canonical copy and pinned hash OK, canonical SHA-256 `726e22dd272f34dfcc47cadbafc5a2a00cc832132d52068baee9fe6f68708797`.
  - `node scripts/check-ui-patterns.mjs --root <worktree-parent> --app privilege-bedrock-assume-role-LAB`: **0 clean pages / 0 enforced failures**; all five carry advisory T5/B1, Assumed role and Vertex also S1, Stories and Limits P9 instead of S1. Shared typography/pin styling and the hand-rolled shared release-notes dialog remain parked; no new lab dialog was added.
  - `bash scripts/check-no-ai-attribution.sh`: 0 tracked-file and 0 recent-commit credits. `git diff --check`: clean.
  - React `act(...)` warnings already present in the web output are non-fatal and unchanged in scope.
- [x] **Browser evidence** — isolated server health identity asserted as `privilege-bedrock-assume-role-lab`, not another app; Mock only at `127.0.0.1:7845`. Four 5-page walks (1600×950 / 375×812 × light/dark) report zero console errors, zero serious/critical axe findings and zero selected-accent findings; Assumed role has one primary. Flow checks cover empty and populated results, 14 desktop/tablet widths (696–2200px) at Medium and Large text, five visible labeled tabs, readable Vertical text, and no page/item/control overflow; phone navigation/targets ≥44px, themes, text-size and vertical controls, long app/cast names and unchanged Real 409. Accessible and geometrically visible `getByRole` checks confirm the full h1 at every tested width, including wrapping long customer branding on phone. The full-name header is 55px where it fits, 95px with a deliberate second line, and 124/125.625px when a narrow tablet needs a full brand row. Screenshots and JSON results are external to the repository under `/private/var/folders/mr/z8wwjmr13c30csw2p9btb1q00000gp/T/opencode/new-ui-sweep/bedrock/`. Post-modal screenshots are the visual evidence, rather than the mode-modal captures alone.
- [x] **Independent review** — **APPROVED** on the regenerated full 51-file diff against unchanged `origin/main` `f034b22cb787b37fc2d981b895b3e3b38aca1aab`. Review caught a phone h1 hidden from assistive technology and a 900px Large-text toolbar overflow; both were corrected in lab-owned CSS and verified by fresh role-based and geometry browser checks. The reviewer directly ran the corrected flow and found no actionable in-scope blockers. Initial workspace-timing test failure passed on isolated and complete unchanged-code reruns; it is not represented as a code fix. Detection advisories are listed below.
- [x] **Full-name amendment independent review** — **APPROVED** on the focused `68f1189`-to-worktree header diff, plus the final unchanged conversion record. The separate reviewer inspected the lab-only source/test deltas, replayed the 14-width and phone flows, ran additional Medium/Large 320px and container-boundary checks, and confirmed the shell suite at 34/34. No actionable blocker, hidden/clipped branding, inaccessible navigation, vendored/shared change, or Real-mode change was found.

## Parked

1. **Step 2f / shared T5 and S1:** the canonical `web/src/run-observability/run-observability.css` keeps its own shared styling. It was not hand-edited in this lab.
2. **Step 7 / owner decision §9.4-2:** labels supplied by shared evidence/lane components stay unchanged. No per-lab override was invented.
3. **Merge, integration and visual acceptance:** owner reviews the draft PR, decides the parked shared items, then merges if accepted. Submodule pin, proxy/shelf integration, Docker/container work and deployment are not part of this conversion.

## Blocked

No new lab-owned blocker. The owner decisions above are parked, not silently resolved. No tenant, credential, Privilege object or Real behavior was changed.

## Expected red

`bash AI-DEMO-Standalone/scripts/check-css.sh <worktree>` exits 1 solely for canonical shared `web/src/run-observability/run-observability.css:86` (`font-style: italic`). The file is byte-identical to canonical and must not be hand-edited. `check-ui-patterns` remains advisory for this app; its two P9 notices are not enforced failures. The Impeccable detector reports five warnings for accent top borders on existing rounded `card`, `reset-note`, `run__step`, `audit-summary` and `trace` blocks; these are conversion styling, not the two repaired responsive rules, and are retained for owner visual acceptance rather than broadening this PR.
