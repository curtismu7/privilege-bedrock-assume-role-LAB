# Final UI conversion — privilege-bedrock-assume-role-LAB

**Date:** 2026-12-01

**Tier:** 2 — colleagues use this standalone lab.
**Scope:** convergence with `AI-DEMO-Standalone/docs/CONVERT-A-LAB-TO-FINAL-UI.md` at `d88beadf`, and `HANDOFF-2026-12-01-kimi-convert-5-privilege-labs.md`. One lab only, one draft PR, no merge.

## Audience and outcome

A solutions engineer must be able to demonstrate the same Mock Bedrock and Vertex flows in the shared final-UI shell, without changing engine or Real-mode behavior. The default story remains AirGuard Airlines.

## Acceptance criteria

- Shared packages are copied byte for byte and their pins/tests validate.
- The shared TopMenu is the only theme/text-size control; desktop, 900px, tablet, and phone layouts keep lab navigation and tools reachable. The closed phone copy is not exposed as duplicate navigation.
- The mode modal and Mock-only 409 behavior remain honest; no Real path or tenant is touched.
- Assumed role keeps exactly one primary call action; selection is neutral and lab-owned small type, caps, and side stripes are removed.
- Existing page, diagram, story, reset, and workspace behavior remains tested. The previously failing two script tests pass without test deletion or weakening.
- AirGuard Airlines remains the default; lab-owned Ping labels use the official names. Shared lane labels that require an owner decision are parked.
- All server/web/script tests, build, CSS, pin, and UI-standard checks run; screenshots at 1600/375 in both themes, and header checks at 900/1280, are read.
- Independent review is `PENDING` for the owner.

## Unhappy paths

- Real remains unavailable (`aria-disabled`, explanatory modal, existing 409).
- No navigation template is rendered solely for tests, and no assertion is removed to accommodate duplicated DOM.
- A vendored difference is compared against shared history; no vendored file is hand-edited to silence drift.
- Missing agent-run, live Story, video, and e2e packages are recorded N/A, not added speculatively.
- Shared-owned T5/S1 patterns and the §9.4 lane-label decision are reported as parked, never patched locally.
- Test and visual failures stop publication of a passing result; main's two pre-existing script reds are named separately.

## Out of scope

The other four labs; any engine, server API, Real behavior, credential, tenant, or Privilege-object change; shared-component development; shared lane-label overrides; videos, deploys, submodule pins, and merges. No credential is created or rotated.
