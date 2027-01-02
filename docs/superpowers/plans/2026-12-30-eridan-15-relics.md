# ERIDAN-15 — Relics implementation plan

> **Plane:** https://app.plane.so/cwchanap/browse/ERIDAN-15/ (was HPA-897 on Linear)
>
> **Design:** [Relics design](../specs/2026-12-30-eridan-15-relics-design.md)
>
> **Delivery:** one draft PR, the one that carries this plan. The code goes on the same branch.

## Steps

- [ ] **1. Relics and their text.** Add the closed `RelicId` union, the relic module in `src/game/` (the table, the fight effects of the owned items, the choice that is owed) and the `relics` text table in all three languages. Teach the save check to accept relic ids and the content validator to reserve them.
- [ ] **2. Fight model.** Put the relics into the one description of a fight in `combat.ts`, and pass the hero's stats and items together into the forecast and the fight. Look for a fallen enemy after every blow. The played fight checks the hero's fall first and stops there. The forecast still runs past it, and keeps its round cap and tail rules. Giant's Bane applies before Striker's Band, each rounded down. Drop `hitsNeeded`. Update every caller. With no relics, every other number stays the same.
- [ ] **3. Winning a fight.** Pay Lucky Coin's gold and Healing Moss's HP. Add the recovered HP to the `enemyDefeated` effect and to the victory message, in the rules, the text and the overlay together. Keep the enemy standing in the replay when both sides fall.
- [ ] **4. The choice and its prompt.** Add the pending kind, `createSession`, the `relicChosen` effect with its message and sound, and the two cards with their inline SVG icons, in one step, because the overlay's switch over pending kinds must stay complete. Open the choice at session start and after a resolved prompt. Handle `choose`, and refuse moves, travel and `cancel`.
- [ ] **5. Around the prompt.** Add the click lock, the small-window styles and the Items tab's Relics group. Count Healing Moss in "leaves you at", and take the prompt's trait chips from the worked-out fight, so Steady Nerve removes them. Refresh the map labels when a relic is gained.
- [ ] **6. Balance.** Remove the nine waystones on floors 3-5 and choose the fight orders again:
  - `journey.ts` starts from `createSession`, expects a choice after a warden's fight, and gets a step that picks a relic.
  - `gear-up.ts` and `cross-floor.spec.ts`: the required-only journey takes Coin, Band, Feather and Giant, the explorer journey Moss, Ward, Thorn and Steady. Their bumps of the nine waystones go.
  - `full-clear.ts`: Coin, Band, Feather and Giant, with six trades, so that a further trade stays affordable. It parks on another tile than the heart waystone's, and its pinned stats and items change.
  - `deep-entry.spec.ts`: the same new pins and tile, and a relic pick after the Sigil Warden in the village market.
  - `deep-floors.spec.ts`: the twinblade's blows, which end a turn or more earlier. It must still show the double strike, and the taproot's first strike stays.
- [ ] **7. Docs.** Update `docs/balance-floors-1-5.md` (HP pool, waystones, relics, results, the deep floors' starting hero) and `CLAUDE.md` (relics, the fourth pending kind, the Items tab, and that Healing Moss is the one way to get HP back).

Steps 1-3 can be checked by unit tests alone. Steps 1-5 leave the maps alone, so the balance change lands last, on working relics. Every step type-checks on its own. Run the type check and the affected unit tests after every step. The browser journeys fail between steps 4 and 6, because they don't pick relics until then.

## Tests

- **Relic table:** every warden in it exists, has exactly two relics, and is on the list of enemies the story can't skip. Every relic has its text in all three languages.
- **Owed choice:** nothing before a warden falls, the right pair after, nothing once either is owned, and one at a time for a save past several wardens.
- **Fight model, for each relic:** a hand-worked fight. The forecast's cost matches the average of many real fights by a hero with HP to spare, and its chance to lose matches how often a hero with little HP loses. Special cases: a first swing that misses doesn't spend Striker's Band; thorns finish an enemy; thorns finish the enemy on the blow that fells the hero, which is a loss; a 0-damage hit still sets off the thorns; an enemy the hero can't hurt stays refused.
- **Relics together:** Striker's Band and Giant's Bane against the South Warden at 35 ATK pin the first hit at 40, the next at 27 and the forecast that follows. The existing case where 200 HP is refused and 201 is allowed gives the same answers with Healing Moss.
- **Winning:** Healing Moss adds 2 HP after the fight, is reported apart from the HP lost, and never turns a refused fight into an allowed one. Lucky Coin rounds down.
- **Session:** `createSession` opens an owed choice and nothing otherwise. Moves, travel and `cancel` are refused while the choice is open, and a number with no card does nothing.
- **Save and content:** relic ids load, an unknown item id is still rejected, and a ware or reward with a relic's id fails validation.
- **Overlay and scene:** the cards send the right choice, the Items tab lists relics apart from key items, and the labels refresh after a relic that changes no stat. Steady Nerve removes the first-strike and double-strike chips and keeps pierce. The click lock ends on time even when the overlay redraws during it, and a redraw after it doesn't lock the cards again. The enemy doesn't fade when both sides fall.
- **Existing tests to update:** those that name a removed waystone (`content.test.ts`, `save.test.ts`, `movement.test.ts`), the HP pool, and those that read `hitsNeeded`. The e2e files are in step 6.

Codecov wants 90% of the changed lines covered by unit tests, so check that before pushing.

## E2E acceptance

An agent runs all of these, on Chromium only. Browser steps go through the Playwright MCP, or a Playwright script where that is not connected.

- [ ] `bun run typecheck`, `lint`, `format:check`, `test:unit`, `test:e2e` and `build` all pass.
- [ ] **Release journeys:** both pass with the new fight orders, and between them pick all eight relics. The deep floors' chapters still start from the full clear's hero.
- [ ] **New e2e test, winning a relic:** seed a save beside the Heart Sentinel and win the fight. The choice opens only once the replay ends. Moving and Escape show `interaction-pending`, and Enter and `3` change nothing. Reload, and the choice is back. Press `1`: the save holds Swift Feather, AGI has gone up by 3, and a reload keeps both.
- [ ] **New e2e test, Skip:** win the same fight and double-click Skip, at 1440×900 and at 400×844. No relic is picked. Press `M` after the lock has ended and click a card at once: it is picked. The same test passes with reduced motion on.
- [ ] **New e2e test, several owed:** a save past three wardens with no relics gets three choices in a row, in floor order.
- [ ] **New e2e test, messages:** a hero with Healing Moss beats the Floor 2 Stair Warden. Once the replay ends only the choice shows, the hero card has the HP with the 2 recovered, and after the pick the message names the new relic. With two choices owed, the first pick leads straight to the second pair, and only the last pick's message shows. Nothing is clipped at 683×325.
- [ ] **New e2e test, Steady Nerve:** with it, the Floor 6 settling twinblade's prompt has no double-strike chip, and the Taproot's keeps pierce but has no first-strike chip. In the replay neither uses the trait it lost. The existing deep-floor tests still show both traits without it.
- [ ] **New e2e test, forecast:** take Thorn Mail with a living enemy in view. Its map label changes at once to the new forecast, and the fight prompt shows the same number.
- [ ] **Prompt fits:** nothing in the prompt is clipped, overlaps or scrolls at 1440×900, 683×325 and 640, 639, 400, 360 and 320 px wide, for all four pairs in all three languages.
- [ ] **Balance:** the simulator, on the finished code, plays floors 1-5 with all 16 combinations and at least 12 seeds each. A careful player clears every run and each combination's median HP left is 125-280, which is the 140-265 target with 15 HP of room for luck. The results go into `docs/balance-floors-1-5.md`. The simulator is not in this repository: like the earlier balance tools, it is in the Claude project's shared files, at `fun-update/relics/sim/`, with a README.
- [ ] **Deep floors:** `combat.test.ts` still finds the required route winnable at 4 HP with no relics, and `deep-floors.spec.ts` passes from the full clear's new hero. The simulator sends careful heroes of all 16 combinations on from floors 1-5, and every one finishes the route.
- [ ] **Mockup parity:** screenshots of the Swift Feather and Thorn Mail choice at 1440×900, 683×325 and 400×844 (English and Japanese), of a refused move at 683×325, and of the Items tab at 400×844 match "Mockup: relic choice, all sizes": the same cards, order, text, title and red warning, and the key hints only from 640 px up.
