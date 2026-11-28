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

The shared blue emissive treatment is the main source of confusion, despite the different height of the crystal. The round clue also risks looking like the recently shipped sluice pad.

- `src/phaser/assets.ts`: the existing `ASSET_PATHS['clue-runes']` resolves to `assets/interactables/clue-runes.png`. Recovery and sluice paths are already independent.
- `src/phaser/WorldScene.ts`: preload uses the catalog, and static entities are drawn from the resolved asset at one 32-unit tile, bottom-center anchored. No special renderer is needed.
- `src/game/content/floor1.ts`: `floor1-route-mark` at (7, 11) uses the same key as other clues. `floor2-paired-release-ledger` at (1, 13) provides a second clue on another map.
- `src/game/actions.ts`: clues return a clue effect, record the authored fact if present, and never grant HP. A reward updates stats and openedRewardIds only once. The asset resolver hides the drained waystone; it does not hide a read clue.
- `docs/art/style-guide.md` currently explicitly assigns cyan accents to both waystones and clues. Update that rule so future assets do not reintroduce this confusion.

## Design decision

Replace **only** the existing clue-runes runtime PNG, in place. Keep the key, path, footprint, input and rules unchanged.

### Art brief: engraved rune tablet

- A low rectangular weathered stone tablet, inset in or resting on the floor, seen from above in the existing top-down three-quarter perspective. Chamfered or chipped corners and a narrow carved border communicate ancient ruins; avoid the circular compass plate, pedestal, gem, and vortex.
- Warm muted sandstone/aged parchment tones, pale ivory or ochre incised symbols, dark brown/slate outlines and shadow within the form. Use a few large high-contrast engraved glyphs or lines that read as an inscription at game scale. Glyphs are decorative, not actual player-facing text.
- No cyan/blue emissive marks, bloom, crystal, luminous reward core, bright gold chest trim, circular portal geometry, lettering, arrows, UI labels, animation or external shadow. Preserve cyan crystal as the healing cue and the cyan ring/vortex as the portal cue; color is a secondary cue alongside a different silhouette.
- Match the existing SNES-style fantasy map art: limited palette, strong outline, crisp pixel edges, upper-left light, restrained detail and no neighboring-cell overlap. The clue must stand out from cool dungeon flooring without looking like a chest or switch.
- Ship exactly one transparent 96×96 PNG at `public/assets/interactables/clue-runes.png`, with hard 0/255 alpha, processed with the existing sprite pipeline. Keep raw candidates outside the repository.

### Alternatives rejected

- Recolor the current blue compass: cheap but preserves the circular portal-like silhouette and over-relies on hue.
- Add interaction labels, badges, runtime tint, icons or explanatory tutorial text: unnecessary new UI and maintenance for an art identity problem.
- Redesign waystones, sluice pads, or each clue separately: widens the scope and changes an established visual language without evidence.

## Scope boundaries

- Art generation and its minimal documentation update are the entirety of HPA-829. Do not mix in gameplay coding. No extra art ticket is needed because this is already the standalone art task.
- No changes to entity definitions, catalog keys or paths, renderer, collision, interactions, localized text, HP amounts, maps, balance, saves or tests unless an existing regression is actually exposed (report such a regression separately rather than broadening this ticket).
- No new dependencies, art tools, asset framework, or persistent screenshot baselines. Existing asset validation and browser journeys already cover the wiring and rules.

## Acceptance criteria

1. The final clue PNG is 96×96, contains transparent background and opaque glyph/stone pixels with only 0/255 alpha, has no key-color fringe, and stays inside one tile. Existing catalog/asset tests pass.
2. At real desktop game zoom the Floor 1 route mark is a visibly rectangular, low, warm engraved tablet; the village/Floor 2 waystone remains an upright blue crystal and the Floor 6 sluice remains a circular cyan vortex. The shapes still differ without color. No text/hover is required to tell clue from heal. Verify against actual in-game screenshots (no Linear mockup was supplied), including the pre-change Floor 1 screenshot and the post-change comparison at the same viewport. Check one narrower browser viewport for legibility and no overlap.
3. Using a browser MCP tool (real web app and keyboard input), approach the Floor 1 route mark in West Passages, capture it before interaction, bump it, and verify the clue message and journal fact appear while HP stays unchanged. Dismiss and bump again: clue remains visible, no recovery is granted and the fact is not duplicated.
4. In the same browser platform, approach a still-unconsumed recovery waystone, capture it before interaction, bump it, verify the authored HP delta (+70 village or +150 Floor 2), the reward message and disappearance, then revisit its tile and verify no second HP gain. Capture the Floor 2 paired-release ledger as another instance of the shared clue asset; compare the unchanged sluice-pad PNG at tile scale or its in-game appearance if already reachable via the existing journey.
5. The style guide records the distinct visual grammar for clues, recovery and travel. Recovery and sluice image bytes and all gameplay/runtime code remain unchanged. Existing typecheck, lint, formatting, unit, browser E2E and build gates pass.
6. Attach or link MCP screenshot evidence and observed before/after HP/fact results in the same PR. Do not commit verification screenshots. No human acceptance step or native-platform check is required.
