# HPA-829 — Clue rune readability implementation plan

> **Status:** Complete — implemented in PR #42; the checkpoints below record the delivered sprite and style-guide work. Acceptance evidence is recorded in the PR description.
>
> **Design:** [Clue rune readability design](../specs/2026-11-27-hpa-829-clue-rune-readability-design.md)
>
> **Linear:** https://linear.app/cwchanap/issue/HPA-829/clue-rune-stones-look-like-waystone-heal-crystals

## Approach

This is a small independent art task, not a gameplay feature. The existing asset ID and path already provide the replacement seam. Expected implementation diff: one PNG replacement and a small art-guide edit. Keep all checkpoints on this branch; one ticket = one PR. Use existing regression tests instead of manually replaying the story.

## 1. Collect references and capture the baseline

- [x] Start the baseline game (before replacing the PNG): `bun install --frozen-lockfile`, `bun run dev`. Use the Bun version in package.json.
- [x] Survey all 12 files in `public/assets/interactables/` plus the dungeon floor and art style guide. In particular, `stairs-sealed.png` already has a flat square engraved compass slab; a flat tablet would introduce another ambiguous affordance.
- [x] Capture the three baseline scenes using the seeded-save browser MCP method in §4, at the same desktop viewport used for the final shots. No Linear mockup or attachment exists.

## 2. Generate and compare the sprite (art only)

- [x] Use the established image-generation workflow in the art guide (Codex image tool or equivalent available image generation). Generate a short freestanding sandstone stele with a broad matte face, rounded or chipped top, small visible thickness/base and large incised glyphs, in the top-down three-quarter view. Favor a compact upright or near-square figure with a broad readable face; final apparent height about two-thirds of a tile after the size fix-up below. Warm muted stone, ivory/ochre accents, strong dark outline. No flat sealed-stair slab, pedestal crystal, circular plate, ring, portal glow, chest/lid, lever, paired pillars, text, UI or external shadow. Uniform #FF00FF background and no magenta on the figure. Match the established pixel-art style, not the old clue's shape.
- [x] Process the candidate to a temporary location first with the existing asset key and script (requires ffmpeg and ffprobe). No catalog change needed. The processor's figureSquare crops the opaque bounds and scales the longest axis to 96 px, so transparent margins in the raw image alone will not make a short stele. The first 96→64 nearest-neighbour shrink was rejected in review because it dropped contour pixels; it is not the `npc-child` method and must not be repeated. Finish the figure at its final small pixel size instead: use the processed sprite as source material, broaden the reading face to 52×64 within a 64×64 working square, mute the sandstone, repaint bold ivory/ochre inscription strokes, restore a continuous dark outline and hard alpha, then bottom-center pad the working square onto a transparent 96×96 canvas. This leaves 22 px of side margin and 32 px of top margin, keeps the bottom alignment, and avoids a full-tile-tall stone. Use the padded file for the contact sheet and final replacement.

```sh
bun run sprite clue-runes /tmp/raw-clue-runes.png /tmp/clue-runes-full.png
# Finish /tmp/clue-runes-working.png at 64×64 art resolution, then pad only:
ffmpeg -loglevel error -y -i /tmp/clue-runes-working.png \
  -vf 'format=rgba,pad=96:96:16:32:color=black@0,format=rgba' \
  -frames:v 1 -threads 1 /tmp/clue-runes.png
```

- [x] Inspect the padded 96×96 output for a compact approximately 64 px tall by 52 px wide reading face, bold visible glyphs, transparent top and side margins, bottom-center alignment, a continuous dark outer contour, clean edges and no magenta fringe. Transparent padding preserves binary alpha; the catalog test checks dimensions.
- [x] Before overwriting the existing file, write the following one-off script to `/tmp/clue-contact-sheet.sh` and run `bash /tmp/clue-contact-sheet.sh` from the repo root to build a grayscale contact sheet on the actual dungeon floor. Running it as a child Bash script works from fish or Bash, keeps the locale change scoped to the script, and ensures an ffmpeg failure cannot close the interactive shell. It creates 32×32 tiles for the candidate and **every** current interactable, including the old clue. No new dependencies or committed tooling. The printed row-major index is the legend.

```bash
#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

sheet_dir=$(mktemp -d)
i=0
for sprite in /tmp/clue-runes.png public/assets/interactables/*.png; do
  printf '%02d %s\n' "$i" "$sprite"
  ffmpeg -loglevel error -y \
    -i public/assets/terrain/dungeon-floor.png -i "$sprite" \
    -filter_complex '[0:v][1:v]overlay=0:0,scale=32:32:flags=neighbor,format=gray' \
    -frames:v 1 -threads 1 "$sheet_dir/$(printf '%02d' "$i").png"
  i=$((i + 1))
done
ffmpeg -loglevel error -y -framerate 1 -i "$sheet_dir/%02d.png" \
  -vf 'tile=5x3:padding=4:margin=4:color=black' \
  -frames:v 1 -threads 1 "$sheet_dir/contact-sheet.png"
printf 'Contact sheet: %s\n' "$sheet_dir/contact-sheet.png"
```

- [x] Compare candidate (first tile) against all 12 originals in grayscale at tile scale, especially sealed stairs, chest/gates, waystone and sluice. The stand-up reading face must remain distinct, with no dependence on color. Refine only if the comparison fails. Keep the final contact sheet and its legend outside git for PR evidence.
- [x] Replace `public/assets/interactables/clue-runes.png` with the final processed PNG. Do not include raw generations, alternate candidates or the contact sheet.
- [x] Update `docs/art/style-guide.md` at the affected passages:
  - Dungeon guidance: cyan magical accents belong on magical interactables such as waystones, sluice pads, gates and relic chests, not clue stones. Do not imply cyan is exclusive to recovery and travel; existing gates/chests/mechanisms retain their accents.
  - Interactables: upright cyan crystal = heal; cyan ring/vortex = travel; short non-emissive matte inscription = read. Shape and context carry the meaning, not color alone.
  - Runtime scale: stand-up props fill their cell unless a documented fix-up gives a deliberate smaller size.
  - Shared generation prompt: replace "glowing cyan rune magic" with "cyan crystal, portal and magical mechanism accents; matte inscribed clue stones with no cyan or metallic gold trim".
  - Map sprites: correct the count to the 41 `ASSET_PATHS` entries and distinguish the additional hero walk frames from catalog entries.
  - Fix-ups worth repeating: document `clue-runes` as a 52×64 final-pixel-size figure bottom-center padded onto its transparent 96×96 cell, warn against the 96→64 nearest-neighbour shrink, and do not present it as the `npc-child` resize method. Leave other guidance intact.

## 3. Validate the existing contract

- [x] Verify the only implementation files changed are the clue PNG and art guide; recovery-waystone and sluice-pad bytes, all other PNGs, catalog, renderer, maps, gameplay, UI and saves are unchanged.
- [x] Run the existing asset test through the normal unit suite and all normal gates:

```sh
bun run typecheck
bun run lint
bun run format:check
bun run test:unit
bun run test:e2e
bun run build
```

- [x] Existing `tests/e2e/cross-floor.spec.ts` explorer chapters read `floor1-route-mark`, check `floor1-route-mark-seen`, read the Floor 2 ledger, and drink the village/service waystones. `Journey.expectBump` and `expectInSync` compare the effects and saved state. `src/game/actions.test.ts` and `src/phaser/assets.test.ts` cover reward/fact and asset behavior, including consumed waystones vanishing; deep-floor journeys cover sluice travel. No extra journey, pixel snapshot or debug API is necessary.

## 4. Efficient end-to-end acceptance via browser MCP

Use one real desktop Chromium browser platform and the browser MCP's page evaluation, keyboard and screenshot capabilities. Seed each scene using the **existing save boundary** (see `src/game/save.ts` and `tests/e2e/journey.ts`); no story walk or new runtime hook. Open the local app on its own origin in an isolated browser context, set `localStorage['eridanus.save']` to the JSON snapshot, reload and confirm the correct map renders without an invalid-save screen. Use the same scene, viewport and camera for baseline and final shots. After the sprite swap reload from the new build and ensure its asset is not cached from the baseline.

Use this snapshot shape (based on `createInitialGameState`), replacing mapId/tile for each row:

```json
{
  "mapId": "floor1",
  "tile": { "x": 8, "y": 11 },
  "player": { "hp": 30, "attack": 10, "defense": 2, "agility": 5, "gold": 0 },
  "trades": 0,
  "openedRewardIds": [],
  "defeatedEnemyIds": [],
  "openedShortcutIds": [],
  "itemIds": [],
  "factIds": ["main-missing-person-lead"],
  "discoveredSectionIds": []
}
```

The fact is a valid unrelated fact that suppresses the first-run help panel without pre-reading the clue. The three starting positions below are floor cells with no blocking entity, checked against the current authored layouts. Empty reward ids keep the crystal visible. Floor 6 does not require completing the story for a seeded visual-only scene.

| Target                                                                                                               | Seed map / hero tile | Expected screenshot                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Floor 1 route mark at (7, 11)                                                                                        | floor1 / (8, 11)     | Short warm stele and engraved face read clearly in the West Passages; no circular blue compass or flat sealed-stair shape.                                                                           |
| Village waystone at (16, 8)                                                                                          | village / (15, 8)    | Unchanged tall cyan crystal, clearly different from the clue.                                                                                                                                        |
| Floor 6 inlet comparison: pad notice (7, 11), inlet waystone (3, 11), inlet pad (5, 7) and settling-west pad (9, 11) | floor6 / (5, 9)      | All four visible together on the same blue-gray dungeon terrain at 1280×720: short matte clue, tall cyan recovery crystal and circular cyan vortices, with distinct silhouettes and readable glyphs. |

- [x] Capture all three scenes on baseline and final build at 1280×720 (the Floor 6 comparison is composed for this viewport); then capture the final Floor 1 clue at a narrower supported viewport (e.g. 800×600). Keep the clue visible, without HUD or message overlays covering it. Compare actual game screenshots for readability, clipping, overlap and texture/fringe issues. The grayscale sheet is the silhouette gate; screenshots are the runtime visual gate. Floor 6 now supplies the second dungeon clue and the side-by-side comparison, so no separate Floor 2 screenshot is required.
- [x] On the final build, perform only two quick MCP smoke interactions from the seeded positions: press Left at the Floor 1 route mark, confirm `data-effect="clue"`, note `floor1-route-mark-seen` (in Notes if needed) and unchanged HP 30; press Right from the separately seeded village position, confirm `data-effect="reward"`, HP 100 (+70), and disappearance of the crystal. Record real HUD/effect observations. Do not manually replay fights, loot, re-bumps or deep-floor traversal; leave full behavior regression to existing tests.
- [x] Post the contact sheet with ordering legend, baseline/final screenshots (including narrow viewport), smoke observations and CI results in the PR description or comment. Keep evidence files out of git. No human acceptance gate. Mark this same draft PR ready only when all acceptance checks pass.

## Expected final diff

```text
MODIFY public/assets/interactables/clue-runes.png
MODIFY docs/art/style-guide.md
ADD    docs/superpowers/specs/2026-11-27-hpa-829-clue-rune-readability-design.md
ADD    docs/superpowers/plans/2026-11-27-hpa-829-clue-rune-readability.md
```

Out of scope: new mechanics, renderer effects, tutorial changes, other art, new tests or infrastructure, dependency updates, and a second PR.
