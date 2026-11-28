# HPA-829 — Clue rune readability implementation plan

> **Status:** Proposed; documentation-only initial commit(s). Finish the work in this same draft PR.
>
> **Design:** [Clue rune readability design](../specs/2026-11-27-hpa-829-clue-rune-readability-design.md)
>
> **Linear:** https://linear.app/cwchanap/issue/HPA-829/clue-rune-stones-look-like-waystone-heal-crystals

## Approach

This is a small independent art task, not a gameplay feature. The existing asset ID and path already provide the replacement seam. Expected implementation diff: one PNG replacement and a small art-guide edit. Keep all checkpoints on this branch; one ticket = one PR.

## 1. Capture baseline and collect references

- [ ] Start the game from the planning branch before replacing the PNG: `bun install --frozen-lockfile`, `bun run dev`. Use the existing Bun version (packageManager in package.json).
- [ ] Use a browser MCP to capture the current route mark in Floor 1 West Passages, preferably with the clue visible before bumping it. Save the baseline outside the repository. Record viewport and zoom context for the after capture.
- [ ] Reference the existing `public/assets/interactables/clue-runes.png`, `recovery-waystone.png`, `sluice-pad.png`, `chest-relic-closed.png`, `lever-off.png`, and Floor 1/2 terrain plus `docs/art/style-guide.md`. Current clue and waystone both use strong cyan accents. The sluice already has a circular cyan vortex.
- [ ] Use the current art as style reference, not as an instruction to preserve the circular shape. No Linear mockup or attachment exists.

## 2. Produce the replacement sprite (art only)

- [ ] Use the established image-generation workflow described in the art guide (Codex image tool or equivalent available image generation). Generate a single low rectangular chipped sandstone rune tablet on uniform #FF00FF, using the existing art style. Large incised glyphs, warm muted stone and ivory/ochre accents, dark edges, restrained shading; no blue glow, crystal, ring, text, UI, external shadow or animation.
- [ ] Process a candidate to a temporary location first, using the registered asset key and the existing script; no catalog change required. Ensure ffmpeg and ffprobe are installed.

```sh
bun run sprite clue-runes /tmp/raw-clue-runes.png /tmp/clue-runes.png
```

- [ ] Inspect the 96×96 output at native size and a scaled one-cell comparison with the current crystal and sluice; check in grayscale for silhouette differences. Revise the candidate if the inscription is too small, the tablet blends into floor, the silhouette looks circular, or the key-color fringe is visible.
- [ ] Check the PNG dimensions and alpha with the existing tools (ffprobe and an RGBA decode via ffmpeg or equivalent); ensure transparent and opaque pixels exist and no intermediate alpha remains.
- [ ] Once the candidate meets the design constraints, replace `public/assets/interactables/clue-runes.png` with the exported PNG. Do not include raw generations or alternate candidates.
- [ ] Update only the relevant dungeon/interactable wording in `docs/art/style-guide.md`: upright cyan crystal for recovery; low warm non-emissive engraved tablet for clues; circular cyan vortex for sluice travel. Keep the rest of the guide intact.

## 3. Validate the existing contract

- [ ] No `ASSET_PATHS` edit, new key or change to `WorldScene`, maps, gameplay, UI or saves. Check the diff for this; confirm recovery-waystone and sluice-pad binaries are unchanged.
- [ ] Run the existing catalog asset test, then the normal gates:

```sh
bunx vitest run src/phaser/assets.test.ts
bun run typecheck
bun run lint
bun run format:check
bun run test:unit
bun run test:e2e
bun run build
```

- [ ] Reuse the existing browser regression in `tests/e2e/cross-floor.spec.ts`: the explorer chapter reads `floor1-route-mark` and checks `floor1-route-mark-seen`; the later chapter reads `floor2-paired-release-ledger` and drinks `floor2-service-waystone` via `clearServiceWing`. `Journey.expectBump` and the save/HUD sync checks already exercise the rule path. The deep-floor journey exercises sluice travel. Do not add a redundant full journey, brittle pixel snapshot, or test-only game API for one PNG.

## 4. End-to-end acceptance via browser MCP

Use desktop Chromium (the existing Playwright project), a real running game and browser MCP keyboard/input/screenshot capabilities. One web platform is sufficient. Follow the existing explorer route or start from a valid save prepared with the existing journey approach (no new debug hook). Keep baseline and final screenshots at the same viewport; take a second final screenshot at a smaller supported browser viewport.

| Scenario | Actions and expected result |
| --- | --- |
| Floor 1 West Passages | Navigate to `floor1-route-mark` (7, 11). Screenshot the warm rectangular inscribed tablet before bumping. Compare to baseline: no blue glow or circular compass silhouette; strong contrast with ruin floor. Record HP, bump into clue, verify clue message and note `floor1-route-mark-seen`, and unchanged HP. Dismiss, bump again and confirm no HP change, no duplicate note and sprite still visible. |
| Recovery | Before drinking `village-waystone` (16, 8) or `floor2-service-waystone` (19, 15), capture the unchanged upright cyan crystal. Read HP, bump and verify reward message and exact +70 or +150 HP respectively. Verify crystal disappears, then re-enter tile without a second heal. |
| Shared clue | Inspect `floor2-paired-release-ledger` (1, 13); the same replacement tablet appears, and bumping still opens the clue. At a narrower viewport verify glyph/silhouette legibility and no neighboring-cell overlap or clipping. |
| Other interactables | Compare with the unchanged `sluice-pad.png` at native/tile scale (or capture in-game Floor 6 if reachable from the existing deep-floor journey). The circular vortex, standing crystal and rectangular inscription remain visibly different, including without hue. |

- [ ] Use the real HUD `[data-stat="hp"]`, effect display (`data-testid="effect"`, `data-effect`) and journal note identifiers (open the Notes tab if needed) to record observed outcomes. Browser screenshots, not asset previews alone, are the visual gate; no human acceptance.
- [ ] Post the before/after Floor 1 images, crystal and second clue screenshots, and the MCP observations/HP values in the PR description or comment; keep screenshot files and raw generations out of git. Record CI results and any limitation rather than claiming a pass without evidence.
- [ ] Mark the same draft PR ready only after the design acceptance criteria and normal gates are satisfied.

## Expected final diff

```text
MODIFY public/assets/interactables/clue-runes.png
MODIFY docs/art/style-guide.md
ADD    docs/superpowers/specs/2026-11-27-hpa-829-clue-rune-readability-design.md
ADD    docs/superpowers/plans/2026-11-27-hpa-829-clue-rune-readability.md
```

Out of scope: new mechanics, renderer effects, tutorial changes, other art, new tests or infrastructure, dependency updates, and a second PR.
