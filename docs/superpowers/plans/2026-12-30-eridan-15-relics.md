# ERIDAN-15 — Relics implementation plan

> **Plane:** https://app.plane.so/cwchanap/browse/ERIDAN-15/ (was HPA-897 on Linear)
>
> **Design:** [Relics design](../specs/2026-12-30-eridan-15-relics-design.md)
>
> **Delivery:** one draft PR, the one that carries this plan. The code goes on the same branch.

## Steps

- [ ] **1. Relic table.** Add the relic module in `src/game/`: the table, the fight effects of the owned items, and the choice that is owed. Teach the save check to accept relic ids.
- [ ] **2. Fight model.** Put the relics into the one description of a fight in `combat.ts`, and pass the hero's stats and items together into the forecast and the fight. Update every caller. With no relics, every existing number stays the same.
- [ ] **3. Winning a fight.** Pay Lucky Coin's gold and Healing Moss's HP, and carry both real amounts in the `enemyDefeated` effect.
- [ ] **4. The choice.** Add the pending kind and open it at game start and after a resolved prompt. Handle `choose`, and refuse moves, travel and `cancel`.
- [ ] **5. Text.** Add the relics' names and effects, the prompt and the Items group to all three `src/i18n` tables.
- [ ] **6. Prompt and menu.** Draw the two cards, the placeholder icons and the Items tab's Relics group. Count Healing Moss in "leaves you at" and in the victory message. Add the small-window styles and the short click lock. Refresh the map labels when a relic is gained.
- [ ] **7. Balance.** Remove the nine waystones on floors 3-5. Choose the fight orders in `full-clear.ts` and `gear-up.ts` again, and give `journey.ts` a step that picks a relic. The required-only journey takes Coin, Band, Feather and Giant. The explorer journey and the full clear take Moss, Ward, Thorn and Steady.
- [ ] **8. Docs.** Update `docs/balance-floors-1-5.md` (HP pool, waystones, relics, results) and `CLAUDE.md` (relics, the third pending kind, the Items tab, and that Healing Moss is the one way to get HP back).

Steps 1-3 have no UI and can be checked by unit tests alone. Steps 1-6 leave the maps alone, so the balance change lands last, on working relics. Run the type check and the affected unit tests after every step.

## Tests

- **Relic table:** every warden in it exists, has exactly two relics, and is on the list of enemies the story can't skip. Every relic has its text in all three languages.
- **Owed choice:** nothing before a warden falls, the right pair after, nothing once either is owned, and one at a time for a save past several wardens.
- **Fight model, for each relic:** a hand-worked fight, with the forecast matching the average of many real fights. Special cases: a first swing that misses doesn't spend Striker's Band; thorns finish an enemy; thorns and the hero fall together, which is a loss; an enemy the hero can't hurt stays refused.
- **Winning:** Healing Moss adds 2 HP after the fight and never turns a refused fight into an allowed one. Lucky Coin rounds down.
- **Session:** moves, travel and `cancel` are refused while the choice is open, and a number with no card does nothing.
- **Save:** relic ids load, and an unknown item id is still rejected.
- **Overlay and scene:** the cards send the right choice, the Items tab lists relics apart from key items, and the labels refresh after a relic that changes no stat.
- **Existing tests to update:** those that name a removed waystone (`content.test.ts`, `save.test.ts`, `movement.test.ts`, `deep-entry.spec.ts`), and the HP pool.

Codecov wants 90% of the changed lines covered by unit tests, so check that before pushing.

## E2E acceptance

An agent runs all of these, on Chromium only. Browser steps go through the Playwright MCP, or a Playwright script where that is not connected.

- [ ] `bun run typecheck`, `lint`, `format:check`, `test:unit`, `test:e2e` and `build` all pass.
- [ ] **Release journeys:** both pass with the new fight orders, and between them pick all eight relics. The deep floors' chapters still start from the full clear's hero.
- [ ] **New e2e test, winning a relic:** seed a save beside the Heart Sentinel and win the fight. The choice opens only once the replay ends. Moving and Escape show `interaction-pending`, and Enter and `3` change nothing. Reload, and the choice is back. Press `1`: the save holds Swift Feather, AGI has gone up by 3, and a reload keeps both.
- [ ] **New e2e test, Skip:** win the same fight and double-click Skip, at 1440×900 and at 400×844. No relic is picked. A click after the lock ends picks one.
- [ ] **New e2e test, several owed:** a save past three wardens with no relics gets three choices in a row, in floor order.
- [ ] **New e2e test, forecast:** take Thorn Mail with a living enemy in view. Its map label changes at once to the new forecast, and the fight prompt shows the same number.
- [ ] **Prompt fits:** nothing in the prompt is clipped, overlaps or scrolls at 1440×900, 683×325 and 640, 639, 400, 360 and 320 px wide, for all four pairs in all three languages.
- [ ] **Balance:** the simulator (`fun-update/relics/sim/` in the project's shared files), on the finished code, plays floors 1-5 with all 16 combinations and at least 12 seeds each. A careful player clears every run and each combination's median HP left is 125-280, which is the 140-265 target with 15 HP of room for luck. The results go into `docs/balance-floors-1-5.md`.
- [ ] **Deep floors:** with each of the 16 combinations and every blow landing, the required route through floors 6-10 is winnable from the 4 HP that `combat.test.ts` already pins.
- [ ] **Mockup parity:** screenshots of the Swift Feather and Thorn Mail choice at 1440×900, 683×325 and 400×844 (English and Japanese), of a refused move at 683×325, and of the Items tab at 400×844 match "Mockup: relic choice, all sizes": the same cards, order, text, title and red warning, and the key hints only from 640 px up.
