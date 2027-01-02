# ERIDAN-15 — Relics, a choice after each big fight

> **Plane:** https://app.plane.so/cwchanap/browse/ERIDAN-15/ (was HPA-897 on Linear)
>
> **Mockups:** attached to the ticket. "Mockup: relic choice, all sizes" is the one to match: it shows 1440×900, 400×844 and 683×325 with the numbers below. The older "Mockup: relic choice" still shows the first numbers. The HTML is in the ticket's Google Drive folder.

## Problem and goal

Almost every chest and waystone on floors 1-5 only adds a number, so every run ends in nearly the same place. Beating the warden that every run must beat on each of floors 1-4 now offers two relics. The player keeps one, and the other is gone for that run.

## The relics

| Won from                | Choice A                                                  | Choice B                                                                      |
| ----------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Floor 1, Sigil Warden   | **Healing Moss:** recover 2 HP after every win            | **Lucky Coin:** enemies drop 25% more gold                                    |
| Floor 2, Stair Warden   | **Striker's Band:** first hit of each fight does 50% more | **Ward Stone:** first hit taken in each fight does 30% less                   |
| Floor 3, Heart Sentinel | **Swift Feather:** +3 AGI (ticket: +2)                    | **Thorn Mail:** each hit an enemy lands costs it 3 HP (ticket: 4)             |
| Floor 4, Stair Warden   | **Steady Nerve:** enemies can't strike first or twice     | **Giant's Bane:** 25% more damage to enemies with 50 HP or more (ticket: 50%) |

**Three numbers differ from the ticket.** The ticket asked for Giant's Bane and Steady Nerve to be compared on the deep floors before changing either. They were, and two pairs were lopsided there as well as on floors 1-5. This is the average HP each relic saves on the required route through floors 6-10, which costs 1,019 HP without relics:

| Pair                        | At the ticket's numbers | At the numbers above |
| --------------------------- | ----------------------- | -------------------- |
| Swift Feather / Thorn Mail  | 119 / 315               | 173 / 243            |
| Steady Nerve / Giant's Bane | 29 / 173                | 29 / 81              |

Steady Nerve looks weak on that route, but it saves more than Giant's Bane (174 against 95) when the player also fights the optional enemies there. Swift Feather likewise leads on floors 1-5 and Thorn Mail on the deep ones.

## Design

### One table, one place for the effects

A new Phaser-free module in `src/game/` holds one table: each relic's id, the warden it comes from and what it does. The same module answers two questions:

- **Which fight effects does this hero have?** Worked out from the owned items.
- **Which choice is owed?** The first pair whose warden is beaten and neither of whose relics is owned.

The eight ids are a closed `RelicId` union in `types.ts`, so a relic without its text or icon doesn't compile. An owned relic is an item id in `itemIds`, like shop gear, so the content validator also rejects a ware or reward that takes a relic's id. The open choice is never saved, because it follows from the save. Closing the browser mid-choice therefore loses nothing, and a save already past several wardens gets its choices one at a time. One `createSession` function in `session.ts` starts a session from a save, with the owed choice open. `main.ts` and the e2e journeys both use it, so the rule lives in the game layer only.

Swift Feather adds to the hero's AGI when it is chosen, so the hero sheet, the hit chances and the save all follow with no further code.

### Fights

`combat.ts` already describes a fight once, and both the real fight and the forecast walk that description. The relics go into that description, so the map labels, the prompt and the fight cannot disagree.

- **The hero's stats and items travel together** into the forecast and the fight, as the two fields of `GameState` that hold them. Every caller already has the state, and one that forgot the relics would show a wrong number.
- **"First hit" means the first blow that lands**, not the first swing. A position in the fight therefore also records whether each side's first hit is spent, and the forecast only merges positions that agree on both.
- **Thorn Mail can finish an enemy on its own blow.** Today both the fight and the forecast only look for a fallen enemy after the hero's blow, so both now look after every blow. If the same blow takes the hero to 0 HP, the fight is lost, and the replay must not fade the enemy out: it still stands. A hit that does 0 damage still costs the enemy its 3 HP. An enemy the hero can't hurt stays unwinnable, thorns or not.
- **Only the real fight stops when the hero falls.** The forecast keeps going past that point, as today, because it prices the whole fight: stopping early would make deadly fights look cheaper and allow some that are refused now. It ends a branch only when the enemy falls, to either side's blow, and counts it as lost if the hero's HP ran out on the way.
- **Giant's Bane goes by the enemy's full HP**, not what is left.
- **Percentages apply one after the other, each rounded down.** The hero's damage (ATK less DEF) takes Giant's Bane first, and the first hit then takes Striker's Band. Against the Floor 5 South Warden, 35 ATK deals 22, or 27 with Giant's Bane, or 40 on a first hit with both, so it falls in two hits. The balance runs used this rule.
- **Steady Nerve also changes the prompt.** The chips that say "Strikes first" or "May strike twice" come from the same worked-out fight as the rolls, not from the enemy's authored stats, so a chip never promises a blow that can't come. Pierce stays.
- **The preview's `hitsNeeded` goes.** Only tests read it, and its formula would be wrong with relics.

**Healing Moss is the one thing that gives HP back.** The forecast and the refusal rule still count only the damage the enemy deals, because the hero has to survive the fight first. The `enemyDefeated` effect carries the HP recovered in its own field, apart from the HP lost. The victory message names it, and the prompt's "leaves you at" includes it. The map label and the red cost beside the hero's HP don't.

`WorldScene` keeps each enemy's label until the hero's stats change. Most relics change no stat, so it must also refresh when a relic is gained.

### The choice

It is a fourth kind of pending interaction, beside the fight, purchase and trade prompts, and is answered by the same numbered `choose` command. It opens when the game starts or a prompt resolves with a choice owed, so it appears only after the fight's replay has ended.

- Moves, travel and Escape are refused with the existing `interaction-pending` reason. Enter and other number keys do nothing.
- The menu's button still works, so the player can check their gear before choosing.
- Choosing returns a new `relicChosen` effect, which names the relic in the message box and plays the existing pickup sound.
- **An open choice takes the place of the message before it.** After a warden's fight the cards stand where the victory message would be, and with several choices owed the next cards replace the last pick's message. This is on purpose, and needs no queue or extra line: the replay has just shown the fight, the hero card shows the new HP and gold, and the Items tab lists the relic.

**The cards ignore clicks and taps for their first 0.6 seconds.** The second card appears exactly where the replay's Skip button was. In the throwaway build a double click on Skip picked Thorn Mail for good in every one of three tries, by mouse and by touch. The overlay keeps the time the lock ends, set once when the choice opens, next to its other view-only state. A CSS animation won't do: every redraw, such as a refused move or `M`, rebuilds the cards and would lock them again. The number keys are not affected.

### What the player sees

- **Prompt:** two cards side by side in the message box, each with icon, name, effect and key. "Choose one relic" sits on the top border, with a red "The other is gone for this run". That is shorter than the first mockup's text, so that it fits phones.
- **Small windows:** below 640 px the icon moves beside the name and the key hints go. Below 380 px the title goes too, and the red warning stays.
- **Items tab:** a "Relics" group, first, with each relic's name and effect. Today that tab treats anything that isn't shop gear as a key item, so relics must be left out of that group.
- **Icons:** placeholders are inline SVGs in `icons.ts`, one map keyed by relic id, so this PR doesn't touch the DVC-tracked assets. The art ticket (ERIDAN-16) adds the PNGs and points that map at them.
- **Text:** a `relics` table with each relic's name and effect, in English, Traditional Chinese and Japanese.

### Paying for it

The nine HP waystones on floors 3-5 go, 600 HP in all, and the pool on floors 1-5 falls from 1,577 to 977. Enemy stats, chests, gold drops and maps stay as they are.

A save that drank one of those nine waystones no longer loads and gets the existing reset panel, as with every breaking change so far. Other saves load and get the choices they are owed.

## Checked before writing this

A throwaway build of this design, run against today's code. All results use the numbers above and no waystones on floors 3-5.

| Player, floors 1-5                           | Result                                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Careful, random rolls, 16 combinations × 12  | clears all 192 runs, with median HP left of 141-243 by combination (single runs 44-344) |
| Careful, every blow landing, 16 combinations | clears 11 of 16                                                                         |
| Careless, random rolls, 16 combinations × 8  | clears 85 of 128, against 5 of 24 in the ticket's run of today's game                   |

- **The target holds:** about 140-265 HP for a careful player with any combination. Between the two relics of a pair the average gap is 6-24 HP.
- **The weakest combination** is Lucky Coin, Ward Stone, Thorn Mail and Giant's Bane, right at the low end. In 36 more careful runs it cleared every time, with medians of 126-145 per 12 runs. The careless player cleared none of 8 runs with it. New Game covers a stuck run.
- **Floors 6-10 stay winnable.** Four careful heroes per combination went on from floors 1-5 with the stats and HP they had left, 20 times each: all 1,280 runs finished the required route.
- **The two release journeys** can cover all eight relics with every blow landing: Coin, Band, Feather, Giant and Moss, Ward, Thorn, Steady both restore the village.
- **The full clear takes Coin, Band, Feather and Giant.** It ends on 68 HP, 44 / 44, 166 gold and six trades, and its hero can finish the deep route with every blow landing. The other set can't be used there: Steady Nerve switches off the first and double strikes that the deep-floor tests check, and its hero ends on 40 / 41, too weak for that route when nothing misses.
- **The prompt fits** at 1440×900, 683×325 and at 640, 639, 400, 360 and 320 px wide, for all four pairs in all three languages.

The full unit and browser suites were not run on that build, and the game's art was not available there.

## Alternatives rejected

- Saving the open choice, or the relic left behind: both follow from the save.
- A general effect or buff system: eight relics need one small table.
- Keeping the ticket's three numbers: Thorn Mail and Giant's Bane would be the only sensible picks.
- Cutting the waystones by three quarters: the careful player ended on 315-411 HP.

## Out of scope

- Relics on floors 6-10, swapping relics, a skill tree.
- Changes to enemy stats, gold drops or maps, apart from the nine waystones.
- Final icons (ERIDAN-16) and new sounds.
- Migration of old saves, and hardening against hand-edited ones.

## Acceptance

1. Each of the four wardens offers its pair once, after the fight's replay, and nothing else can happen until one is picked.
2. All eight relics work, and the map labels and the prompt include them.
3. A reload before choosing brings the choice back. A reload after it keeps the relic.
4. A careful player clears floors 1-5 with every combination, and each combination's median HP left is about 140-265, give or take 15.
5. The prompt and the Items tab match the mockups at 1440×900, 683×325 and 400×844.
