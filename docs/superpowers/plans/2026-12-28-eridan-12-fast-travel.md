# ERIDAN-12 — Fast travel implementation plan

> **Plane:** https://app.plane.so/cwchanap/browse/ERIDAN-12/ (was HPA-894 on Linear)
>
> **Design:** [Fast travel design](../specs/2026-12-28-eridan-12-fast-travel-design.md)
>
> **Delivery:** one draft PR, the one that carries this plan. The code goes on the same branch.

## Steps

- [ ] **1. Travel rule.** Add the travel module in `src/game/`: the table of main stairs keyed by map, the list of destinations (each with its arrival tile, whether it is reached and whether the hero is there), and the jump itself.
- [ ] **2. Travel input.** Add the `travel` command to `InputCommand` and handle it in `dispatchInput`: refused while a prompt is open, nothing for a floor not reached, otherwise the existing `traveled` effect.
- [ ] **3. Lost fight.** Take a tenth of current HP, rounded down, in `resolveCombat`, and carry the amount in the `heroDefeated` effect.
- [ ] **4. Text.** Add the Travel tab's words, the new defeat message and the how-to-play change to all three `src/i18n` tables. The defeat message now takes a number, so the overlay's one use of it changes in this step too.
- [ ] **5. Travel tab.** Replace the overlay's confirm, cancel and choose callbacks with one `onInput`, wired to `handleInput` in `main.ts`. Then add the tab, last after Notes, and its panel, Up/Down between rows, and keeping a row's focus through a redraw while the menu is open. In `WorldScene`, make Enter and Escape answer an open prompt only on a fresh press.
- [ ] **6. Styles.** Style the rows as in the mockups. Tighten the tabs below 480 px, and again below 380 px.
- [ ] **7. Docs.** Update `CLAUDE.md`: the Travel tab and its keys, the travel rule and the Floor 9 landing, and the price of a lost fight.

Steps 1-3 have no UI and can be checked by unit tests alone. Every step type-checks on its own. Run the type check and the affected unit tests after every step.

## Tests

- **Travel rule:**
  - A fresh game lists the village and a dimmed Floor 1.
  - Each stair fact adds one floor, up to all ten.
  - Every destination's tile is a legal place to load a save from.
  - A floor not reached can't be entered.
  - On the Floor 9 landing without the main stair's fact, Floor 9 is "here" but not reached.
  - A jump changes only the place and the section found.
- **Main stairs stay in step with the maps:** each entry is a portal with a fact, stands on the map before it, and leads to the map it is listed under.
- **Session:** travel with a fight, shop or trade prompt open is refused and keeps the prompt.
- **Lost fight:** 200 HP loses 20, 19 loses 1, and 9 and 1 lose nothing. Gold and the enemy are untouched.
- **Travel tab:** the notes follow their order. The village reads "You are here" when the hero is in it, and so does Floor 9 on its landing.
- **Overlay** (`InteractionOverlay.test.ts`, happy-dom): Up/Down skip the disabled row and wrap, a click travels and closes the menu, a redraw keeps the focused row, nothing in the closed menu has the focus after a jump, and Up/Down do nothing on other tabs or over the new-game question.
- **Scene** (`WorldScene.test.ts`): with a prompt open, a repeated Enter or Escape sends nothing, and a fresh one still answers it.
- **Existing tests to update:** the lost fight in `combat.test.ts` and `battle.spec.ts`, the tab count in `MenuPanel.test.ts`, and the overlay's constructor calls.

Codecov wants 90% of the changed lines covered by unit tests, so check that before pushing.

## E2E acceptance

An agent runs all of these, on Chromium only. Browser steps go through the Playwright MCP, or a Playwright script where that is not connected.

- [ ] `bun run typecheck`, `lint`, `format:check`, `test:unit`, `test:e2e` and `build` all pass. The two release journeys pass unchanged.
- [ ] **New e2e test, travel by keyboard:** seed a save on Floor 3 with the first three stair facts. Open the menu, choose Floor 2 with the arrow keys and press Enter. The banner and the save both show Floor 2 at its arrival stair, the menu is closed, and a reload keeps the hero there.
- [ ] **New e2e test, travel by click:** from the same save, click the village. The hero stands where a new game starts, with HP, gold, items and defeated enemies unchanged.
- [ ] **New e2e test, limits:** from the same save, Floor 4 is on the list but disabled, and no later floor is listed. On the Floor 9 landing at (1,3) without the main stair's fact, the Floor 9 row says "You are here" and is disabled.
- [ ] **New e2e test, the current floor:** from the same landing, with `floor8-depth-stairs-used` in the save, the Floor 9 row still says "You are here" but can be chosen. Choosing it moves the hero to the main stair's arrival at (1,5), and the save records `floor9-top-band` as found.
- [ ] **New e2e test, prompt and fight:** with a fight prompt open, a jump leaves the save unchanged and shows `interaction-pending` beside the prompt. Enter is pressed and then repeated before it is released, and the prompt, the refusal and the save all stay as they were. A fresh Enter then starts the fight. With a fight playing, opening the menu and jumping lands on the chosen floor with the fight's outcome saved and no replay running.
- [ ] **Lost fight, updated e2e test:** the hero wakes in the village with a tenth less HP, in the HUD and in the save. The case: HP 139, ATK 37 and DEF 35 against the Core Guardian with every blow landing, which leaves 126. The message shows the amount inside the message box, with nothing to scroll, at 1440×900, 683×325 and 400×844 in all three languages.
- [ ] **Tabs fit:** the existing 320 px test passes with five tabs, and the same check runs at 360, 380, 400 and 480 px, in all three languages. The last four include the narrow end of each tab style. The close button is inside the menu, the last tab does not touch it, and the Travel tab has nothing to scroll sideways.
- [ ] **Long list:** with all ten floors reached at 683×325, pressing Up from the tab brings Floor 10's row fully into view.
- [ ] **Mockup parity:** screenshots of the Travel tab at 1440×900, 683×325 and 400×844, with Floor 2 chosen from Floor 3, match the mockups: the same rows and notes, gold on the chosen row and on the current floor's marker, a dimmed Floor 4, and "Enter" only on the chosen row. The place names come from the `maps` table ("Starting Village", "Tower Floor 4"), where the desktop mockup shortens them.
