# HPA-895 — Fight costs implementation plan

> **Linear:** https://linear.app/cwchanap/issue/HPA-895
>
> **Design:** [Fight costs design](../specs/2026-12-23-hpa-895-fight-costs-design.md)
>
> **Delivery:** one draft PR, the one that carries this plan. The code goes on the same branch.

## Steps

- [x] **1. Fight model.** Describe a fight once in `combat.ts`. Build the real fight and the forecast on it, with one stopping rule, and drop the old formula. Add `lossChance` to `WinnableCombatPreview` in `types.ts`, and the shared check for a real chance to lose. Tests that write a preview by hand need the new field: `combat`, `actions`, `session` and `cues`.
- [x] **2. Map labels.** Add the Phaser-free label module (text, tone and size), then draw its result in `WorldScene`. Leave the labels out while a fight plays.
- [x] **3. Text.** Add the chance to lose, and shorten the gold refusal, in all three `src/i18n` tables. The prompts don't type-check without it.
- [x] **4. Fight prompt.** Show the chance to lose, with the two narrower layouts scoped to the combat card. Give it `data-testid="combat-loss-chance"` and a `data-loss-chance` percentage.
- [x] **5. Gold refusal.** Move it onto the price line of the shop and trader prompts, and stop adding it below the card. Exactly one element keeps the `data-testid` and `data-reason` that the e2e tests read.
- [x] **6. Docs.** Update `CLAUDE.md`: the shared fight model, the labels, and the gold refusal's place.

Step 1 comes first, because 2 and 4 read its result. It can be checked on its own: fights must play out exactly as before for the same rolls. Run the type check and the unit tests after every step.

## Tests

- **Fight model:** the guardian example; a fight that can't be lost; each trait; refusals on both sides of the line, with the exact half pinned (`floor2-reading-wisp-1` against ATK 35, DEF 16, AGI 5: refused at 199 and 200 HP, open at 201); a hero who can miss; a fight that runs into `MAX_ROUNDS`; the 5% check where rounding decides it (the Core Guardian against HP 456, ATK 24, DEF 35 is a 4.56% chance, so it reads 5% and `! 388`, while 4.49% shows nothing); and a played-out sample of fights that agrees with the forecast.
- **Label:** safe, risky and refused; and its size at pixel ratios 1, 1.1 and 2, at 3× zoom, on a phone, and on the 16 px tile of 683×325.
- **Overlay:** the chance shows only when it is real, the gold refusal sits on the price line and appears once, and a move while the prompt is open still shows its refusal below the card. These go through the overlay in `InteractionOverlay.test.ts`, which already runs in happy-dom, so no renderer has to be exported.
- **`WorldScene`:** the happy-dom `WorldScene.test.ts` stand-ins cover the thin drawing and forecast reuse; the pure label geometry stays in `labels.test.ts`, and e2e covers browser rendering. Codecov wants 90% of changed lines from unit tests, so check that before pushing.
- **Existing journeys:** they should pass unchanged, because the order of rolls stays the same.

## E2E acceptance

An agent runs all of these, on Chromium only. Browser steps go through the Playwright MCP, or a Playwright script where that is not connected.

- [x] `bun run typecheck`, `lint`, `format:check`, `test:unit`, `test:e2e` and `build` all pass.
- [x] **New e2e test, fight prompt:** seed a save beside the Core Guardian with HP 139, ATK 37 and DEF 35. The chance to lose is 38, and it and both buttons lie inside the message box's visible area, at 1440×900, 683×325 and 400×844 and in all three languages.
- [x] **New e2e test, gold:** in the shop and trader prompts, a refused purchase shows its message inside the visible area at the same three sizes and in all three languages. No button moves, and the refusal appears once.
- [x] **Mockup parity, map:** seed Floor 3 with HP 62, ATK 16 and DEF 13. Screenshots at the three sizes match the mockups: the same numbers on the same enemies, `! 56` in red on the East Warden, and `✕` on the refused ones.
- [x] **Mockup parity, prompts:** screenshots of the fight, shop and trader prompts match the mockups at the three sizes.
- [x] **Every sprite:** a window shows only part of a floor (15 columns at 1440×900, 9 at 400×844), so seed several positions. Between them they cover all ten enemy sprites and all three label states, at 1440×900 and 400×844, plus a wide risky label (`! 388`) at 683×325. Each label is inside its tile, using the same projection as `display.spec.ts`, and readable.
- [x] **Numbers follow the hero:** compare the same surviving enemy before and after each change, with values known beforehand.
  - **Purchase:** with base stats and 30 gold, the Floor 1 west sentry reads 7. Buy the Leather Vest in the village and go back: it reads 4.
  - **ATK or DEF chest:** pick an enemy whose cost changes.
  - **Fight:** it changes only HP, so pick an enemy that turns risky or refused.
- [x] **During a fight:** a screenshot mid-replay shows no labels, and they are back once it ends.
