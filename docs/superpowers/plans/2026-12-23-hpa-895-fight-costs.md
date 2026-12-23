# HPA-895 — Fight costs implementation plan

> **Linear:** https://linear.app/cwchanap/issue/HPA-895
>
> **Design:** [Fight costs design](../specs/2026-12-23-hpa-895-fight-costs-design.md)
>
> **Delivery:** one draft PR, the one that carries this plan. The code goes on the same branch.

## Steps

- [ ] **1. Fight model.** Describe a fight once in `combat.ts`. Build the real fight and the forecast on it, and drop the old formula. Add the chance to lose to `CombatPreview`, and the 5% constant beside it.
- [ ] **2. Map labels.** Add the pure function from forecast to label, then draw the labels in `WorldScene`. Leave them out while a fight plays.
- [ ] **3. Fight prompt.** Show the chance to lose, with the two narrower layouts.
- [ ] **4. Gold refusal.** Move it onto the price line of the shop and trader prompts. Keep its `data-testid` and `data-reason`, which the e2e tests read.
- [ ] **5. Text.** Add the chance to lose, and shorten the gold refusal, in all three `src/i18n` tables.
- [ ] **6. Docs.** Update `CLAUDE.md`: the shared fight model, the labels, and the gold refusal's place.

Step 1 comes first, because 2 and 3 read its result. It can be checked on its own: fights must play out exactly as before for the same rolls.

## Tests

- **Fight model:** the guardian example; a fight that can't be lost; each trait; refusals on both sides of the line; and a played-out sample of fights that agrees with the forecast.
- **Label:** safe, risky, refused, and exactly at 5%.
- **Overlay:** the chance shows only when it is real, and the gold refusal sits on the price line. Codecov counts unit tests only and wants 90% of changed lines, so `WorldScene`'s drawing needs a case in `WorldScene.test.ts` too.
- **Existing journeys:** they should pass unchanged, because the order of rolls stays the same.

## E2E acceptance

An agent runs all of these, on Chromium only. Browser steps go through the Playwright MCP, or a Playwright script where that is not connected.

- [ ] `bun run typecheck`, `lint`, `format:check`, `test:unit`, `test:e2e` and `build` all pass.
- [ ] **New e2e test, fight prompt:** seed a save beside the Core Guardian with HP 139, ATK 37 and DEF 35. The prompt's chance to lose reads 38% and lies inside the message box's visible area at 1440×900, 683×325 and 400×844.
- [ ] **New e2e test, gold:** in the shop and trader prompts, a refused purchase shows its message inside the visible area at the same three sizes and in all three languages. No button moves.
- [ ] **Mockup parity, map:** seed Floor 3 with HP 62, ATK 16 and DEF 13. Screenshots at the three sizes match the mockups: the same numbers on the same enemies, `! 56` in red on the East Warden, and `✕` on the refused ones.
- [ ] **Mockup parity, prompts:** screenshots of the fight, shop and trader prompts match the mockups at the three sizes.
- [ ] **Every sprite:** one screenshot per floor at 1440×900 and 400×844. Each enemy's label is inside its tile and readable.
- [ ] **Numbers follow the hero:** take a fight, open an ATK chest and buy a ware. The labels change after each one, compared by screenshot.
- [ ] **During a fight:** a screenshot mid-replay shows no labels, and they are back once it ends.
