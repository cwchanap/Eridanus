# HPA-829 — Distinguish clue runes from recovery waystones

> **Status:** Proposed; documentation-only planning checkpoint.
>
> **Linear:** https://linear.app/cwchanap/issue/HPA-829/clue-rune-stones-look-like-waystone-heal-crystals
>
> **Original report:** https://github.com/cwchanap/Eridanus/issues/37 (closed on migration to Linear, not a shipped fix).
>
> **Baseline:** main at 3fea0369f9043bda94b1c61727cff81658c65449.
>
> **Delivery:** One art-focused ticket and one draft PR, extended with the final sprite and style-guide correction. No separate coding task is needed because the asset seam already exists.

## Problem and goal

A playtester detoured into Floor 1's West Passages for the blue glowing route-mark clue, expecting one-time HP recovery. Interacting opened a clue message instead. Floor 1 contains no recovery waystone to teach the difference. The correct behavior is already implemented; the object's visual affordance is wrong.

Make a clue immediately recognizable as a readable ancient inscription, not a consumable heal or a travel pad. Preserve the current visual identity and behavior of recovery waystones. This applies to all existing clue instances, not just Floor 1.

## Current implementation

The current runtime images were inspected from the baseline:

| Asset | Appearance | Meaning |
| --- | --- | --- |
| `clue-runes.png` | Low circular blue compass plate with luminous cyan radial marks | Read a clue |
| `recovery-waystone.png` | Tall faceted cyan crystal on a circular stone base | One-time HP gain |
| `sluice-pad.png` | Circular stone ring with a bright cyan vortex | Step-on portal |

The shared blue emissive treatment is the main source of confusion, despite the different height of the crystal. The round clue also risks looking like the recently shipped sluice pad. Review of all 12 interactable PNGs revealed another important collision: stairs-sealed.png is already a flat, square engraved stone slab with chamfered corners and a compass sigil. Players encounter those sealed stair slabs in the village before reaching the clues, so a flat tablet risks teaching them to ignore clues.

- `src/phaser/assets.ts`: the existing `ASSET_PATHS['clue-runes']` resolves to `assets/interactables/clue-runes.png`. Recovery and sluice paths are already independent.
- `src/phaser/WorldScene.ts`: preload uses the catalog, and static entities are drawn from the resolved asset at one 32-unit tile, bottom-center anchored. No special renderer is needed.
- `src/game/content/floor1.ts`: `floor1-route-mark` at (7, 11) uses the same key as other clues. `floor2-paired-release-ledger` at (1, 13) provides a second clue on another map.
- `src/game/actions.ts`: clues return a clue effect, record the authored fact if present, and never grant HP. A reward updates stats and openedRewardIds only once. The asset resolver hides the drained waystone; it does not hide a read clue.
- `docs/art/style-guide.md` currently explicitly assigns cyan accents to both waystones and clues. Update that rule so future assets do not reintroduce this confusion; also correct the shared generation prompt that currently requests glowing cyan rune magic.

## Design decision

Replace **only** the existing clue-runes runtime PNG, in place. Keep the key, path, footprint, input and rules unchanged.

### Art brief: short standing inscription stone

- A short freestanding weathered sandstone stele (roughly half a tile high in apparent perspective), bottom-center anchored, with a broad matte reading face, an irregular rounded/chipped top, and a small visible thickness/foot. Show the front inscription and top plane in the existing top-down three-quarter perspective. It must read as a standing inscription, not as a flat floor plate, sealed slab, chest, pillar pair, or tall crystal.
- Warm muted sandstone tones, pale ivory or ochre incised symbols, dark brown/slate outlines and shadow within the form. Use a few large high-contrast engraved glyphs or lines that read as an inscription at game scale. Glyphs are decorative, not actual player-facing text.
- Avoid every existing interactable silhouette: stairs-up/stairs-down (steps/pit), stairs-sealed (flat square compass slab), recovery-waystone (tall faceted crystal), sluice-pad and old clue-runes (circular ring/plate), shortcut-gate-closed/open (paired pillars/doorway), lever-off/on (diagonal handle and base), chest-relic-closed/open (box and lid). No cyan/blue emissive marks, bloom, crystal, luminous reward core, bright gold chest trim, lettering, arrows, UI labels, animation or external shadow. Preserve cyan crystal as the healing cue and the cyan vortex as the portal cue; color is secondary to silhouette.
- Match the existing SNES-style fantasy map art: limited palette, strong outline, crisp pixel edges, upper-left light, restrained detail and no neighboring-cell overlap. The clue must stand out from cool dungeon flooring without looking like a chest or switch.
- Ship exactly one transparent 96×96 PNG at `public/assets/interactables/clue-runes.png`, with hard 0/255 alpha, processed with the existing sprite pipeline. Keep raw candidates outside the repository.

### Alternatives rejected

- Recolor the current blue compass: cheap but preserves the circular portal-like silhouette and over-relies on hue.
- A flat rectangular tablet: rejected after inspecting stairs-sealed, whose engraved slab already communicates blocked access.
- Add interaction labels, badges, runtime tint, icons or explanatory tutorial text: unnecessary new UI and maintenance for an art identity problem.
- Redesign waystones, sluice pads, or each clue separately: widens the scope and changes an established visual language without evidence.

## Scope boundaries

- Art generation and its minimal documentation update are the entirety of HPA-829. Do not mix in gameplay coding. No extra art ticket is needed because this is already the standalone art task.
- No changes to entity definitions, catalog keys or paths, renderer, collision, interactions, localized text, HP amounts, maps, balance, saves or tests unless an existing regression is actually exposed (report such a regression separately rather than broadening this ticket).
- No new dependencies, art tools, asset framework, or persistent screenshot baselines. Existing asset validation and browser journeys already cover the wiring and rules.

## Acceptance criteria

1. The replacement is exported through the existing sprite script, which produces 96×96 hard-alpha PNGs; the existing catalog test passes. Inspect the result for transparent surrounding space, visible glyphs and no key-color fringe or tile overlap. No redundant manual dimension/alpha decoder is required.
2. Before replacing the file, generate a grayscale contact sheet of the candidate alongside **all 12 current interactable PNGs** (including old clue-runes), composited over the dungeon floor at 32×32 per tile. The short standing inscription must be distinguishable by shape from every other object, particularly stairs-sealed, chest, gates, crystal and sluice, even without hue. Attach the sheet and its ordering legend to the PR.
3. Using browser MCP with the real localStorage save boundary, capture baseline and final game screenshots at the same viewport beside Floor 1 route mark, Floor 2 ledger, unconsumed village waystone and a Floor 6 sluice. Capture the final Floor 1 clue at a smaller supported viewport as well. Verify warm matte standing inscription, glyph contrast, unchanged crystal/vortex, no clipping or neighboring-cell overlap. No Linear mockup was supplied; these actual screenshots are the visual gate, not the contact sheet alone.
4. As a short real-app MCP smoke check from those seeded scenes, bump the Floor 1 clue once and confirm clue message, journal fact and unchanged HP; bump the unconsumed village waystone once and confirm the reward, +70 HP and disappearance. No full story traversal, repeated interaction/revisit, additional manual rule replay or new test is needed. Existing unit and E2E journeys cover the broader rule regression.
5. Correct the three contradictory style-guide passages (dungeon guidance, interactables and shared map-sprite generation prompt). Healing = upright cyan crystal; travel = cyan ring/vortex; reading = non-emissive inscribed matte stone. Recovery and sluice image bytes, other art and all gameplay/runtime code remain unchanged. Existing typecheck, lint, formatting, unit, browser E2E and build gates pass.
6. Attach or link the contact sheet, MCP screenshots, brief smoke observations and CI evidence in the same PR. Keep screenshots/raw generations outside git. No human acceptance step or native-platform check is required.
