# ERIDAN-12 — Fast travel from the menu

> **Plane:** https://app.plane.so/cwchanap/browse/ERIDAN-12/ (was HPA-894 on Linear)
>
> **Mockups:** attached to the ticket. "Mockup: Travel tab" shows the desktop. "Mockup: Travel tab, small windows" shows 400×844 and 683×325. The HTML of both is in the ticket's Google Drive folder.

## Problem and goal

In a replayed full clear of floors 1-5, 77% of the 6,148 steps cross tiles the hero has already walked. Let the player jump from the menu to the village or to any floor they have reached, which removes about 35% of the steps.

Fast travel also removes the only price of a lost fight, the walk back. So a lost fight now costs a tenth of the hero's current HP.

## Design

### Where the hero can go

One new Phaser-free module in `src/game/` owns the rule. It holds one table of the ten **main stairs**: for every map but the village, in floor order, the id of the portal that first leads there. The table is keyed by `MapId`, like `MAPS`, so a new floor does not compile until it has its stair. Everything else comes from the authored content and the save:

- **Arrival tile:** the stair's own target, so reshaping a map needs no change here. The village is the exception: the hero arrives where a new game starts, near the shops.
- **Reached:** the save holds that stair's `…-stairs-used` fact. The village always counts as reached. Nothing new is saved.
- **The list on show:** the village, every reached floor, and the first floor not reached.

Travel puts the hero on the arrival tile and records the section they land in, as a stair does. HP, gold, enemies, hatches and levers stay as they are.

The current floor can be chosen too, and takes the hero back to its arrival stair. In the village that saves the 26-30 steps from the tower stair to the shops.

**Floor 9 is a special case.** An underpass on Floor 8 crosses a closed-off landing on Floor 9 before the hero has the rift key for the main stair. A flood of the authored maps, with each main stair closed in turn, shows it is the only floor that can be entered early. "Here" and "reached" are therefore separate: on that landing the Floor 9 row says "You are here" but can't be chosen, or travel would skip the rift key.

### How a jump runs

Travel is one more `InputCommand`, so it takes the same path as a step: `dispatchInput`, the rule, autosave, sound, redraw. It returns the existing `traveled` effect, which already plays the stair sound and shows no message.

- **A prompt is open:** refused with the existing `interaction-pending` reason. The menu closes, and the prompt is still there with "Finish the current interaction first." below it, as after a step.
- **Enter is still held after that refusal:** nothing more happens. Today the scene passes a held key's repeats to an open prompt, so the Enter that asked to travel would go on to start the fight or buy the ware. Enter and Escape now answer a prompt only on a fresh press, as the number keys already do.
- **A fight is playing:** already handled. Opening the menu skips the replay to its outcome (HPA-896), so the jump starts from the finished fight.
- **A floor not reached:** nothing happens. The menu never offers it, so it needs no refusal text.

The overlay sends it through one `onInput` callback, as `WorldScene` already does. That callback replaces the overlay's separate confirm, cancel and choose callbacks, which only wrap `handleInput`, so the constructor goes from seven arguments to five instead of growing to eight.

### The Travel tab

A fifth menu tab, last after Notes, rendered by its own panel file like the others. Each row is a real button with the floor's name from the `maps` table and at most one short note. The first that applies wins:

1. "You are here" on the current map, the village included.
2. "Not reached yet" on a floor not reached.
3. "Shops and trader" on the village.

A floor that can't be chosen is a disabled button.

The chosen row is simply the focused one. The browser then gives Enter, clicking and scrolling the row into view for free, and there is no selection state to keep. The overlay adds two things:

- Up/Down (or W/S) move the focus between the rows that can be chosen, and wrap around. From the tab itself, Down goes to the village and Up to the deepest floor reached.
- A redraw, such as muting with `M`, keeps the focus on the same row. It does so only while the menu is open: the rows stay in the page, hidden, after a jump closes it, and a hidden row must not take the focus back.

No row is chosen until the player presses Up or Down, so a habitual Enter on opening the tab goes nowhere.

### Five tabs on small screens

Measured in a throwaway build. With today's styles, English is the only language that breaks: at 400 px the close button lands 41 px outside the menu, and at 320 px the last tab runs 36 px under it.

- The tighter tab style that applies below 400 px now applies below 480 px. At 400 px that leaves 44 px between the last tab and the close button.
- Below 380 px the tabs lose their letter spacing and most of their side padding. In English that leaves 24 px at 380 px, 51 px at 360 px and 11 px at 320 px, so no width depends on a few pixels of font metrics.
- The rows narrow their name column on the same breakpoints, so nothing scrolls sideways.

### A lost fight costs a tenth of current HP

- The cost is a tenth of the HP the hero started the fight with, rounded down. It can never kill, and a hero on 9 HP or less loses nothing.
- The `heroDefeated` effect carries the HP lost, as `enemyDefeated` does, and the message names it: "You are beaten back and wake in the village. HP lost: 20. The enemy still stands."
- The rest of the rule stays: the hero wakes in the village, keeps their gold, and the enemy is untouched.

### Text

The tab, its hint, the three notes and the new defeat message go into all three languages. The how-to-play line about the menu gains "travel".

## Checked before writing this

A throwaway build of this design, run against today's code:

- All eleven destinations work from the keyboard, and each save loads again after a reload.
- With a fight prompt open the jump is refused and the save is unchanged. Opened mid-fight, the menu jumps from the finished fight and no replay is left running.
- With nine rows at 683×325, the chosen row scrolls into view.
- The five tabs and the close button fit at 320, 360, 379, 380, 400, 479 and 480 px in all three languages.
- Two existing unit tests need a new expectation (the lost fight's HP, and the number of tabs), and the overlay's tests need its new constructor.

The game's art was not available there, so the build says nothing about the enemy portrait beside the defeat message.

## Alternatives rejected

- Saving a list of unlocked floors: the stair facts already say it.
- Unlocking a floor as soon as the hero stands on it: Floor 9's landing would skip the rift key.
- A separate "chosen row" in the overlay's state: focus already does it.
- A new blocked reason for floors not reached: text in three languages that no player would see.

This replaces the "do not add fast travel" line in the HPA-137 spec, which was written for a three-floor tower.

## Out of scope

- Changes to the lifts, the stairs or the old shaft.
- Travel to a chosen tile, or auto-walking.
- Showing the price of losing in the fight prompt.
- New art or sound.
- Migration of old saves, and hardening against hand-edited ones. Current saves keep working, because nothing about their shape changes.

## Acceptance

1. The hero can jump between the village and every floor they have reached, on floors 1-10, and to no other.
2. A jump is refused while a prompt is open, and never leaves a fight playing. Holding Enter through the refusal doesn't answer the prompt.
3. A lost fight takes a tenth of current HP, rounded down, and the message says how much.
4. All five tabs and the close button fit in the menu from 320 px up, in all three languages.
5. The Travel tab matches the mockups at 1440×900, 683×325 and 400×844.
