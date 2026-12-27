# HPA-895 — Show fight costs on the map

> **Linear:** https://linear.app/cwchanap/issue/HPA-895
>
> **Mockups:** attached to the ticket. "Fight costs on the map" and "chance to lose in the fight prompt" show the desktop. "Small windows and refusals" shows 400×844, 683×325 and the not-enough-gold message.

## Problem and goal

The player has to bump an enemy to learn its price, and the prompt hides the risk. It says the Core Guardian leaves a hero with HP 139, ATK 37 and DEF 35 on about 17 HP, when 38 fights in 100 are lost. Show the price of every fight on the map, and the chance of losing where there is one.

## Design

### One fight model

Today `previewCombat` is a formula beside the blow-by-blow `simulateFight`, so a rule has to be written twice. Replace both with one description of a fight in `combat.ts`: a chain of yes/no rolls (does this blow land, does the enemy strike again) that says what follows each answer.

- **The real fight** follows one branch, asking the `Rng` at each roll. The order of rolls does not change.
- **The forecast** follows both branches, adding up the chances of equal positions, and ends with the exact spread of damage the enemy deals before it falls.

Both forecast numbers come from that spread:

- **Expected loss** is its average, taken as if the hero could not fall. This is the average that today's formula gives.
- **Chance to lose** is the share of it that reaches the hero's HP.

Both stop by the same rule. When the hero can miss, a fight has no fixed length, so the real one already gives up after `MAX_ROUNDS` (200) and counts as lost. The forecast follows the same number of rounds and counts whatever is still unfinished as lost. It may stop earlier, once the chance of still fighting is negligible (about one in a trillion).

The refusal rule stays: a fight is refused when the hero can't hurt the enemy or when the expected loss is all their HP. `CombatPreview` gains the chance to lose, and nothing else about its shape changes. The number on show and the number the rule reads are the same one.

There is one narrow exception. The cost is rounded, and an exact half is meant to round up, as it does in 6,768 of the 7,193 hero and enemy pairings that average one. In the other 425, floating-point error in today's formula rounds it down. The new forecast rounds every half up, so those fights show 1 HP more, and are refused at exactly that HP. For example, `floor2-reading-wisp-1` averages 199.5 against ATK 35 and DEF 16: a hero on 200 HP can start that fight today, and will be refused. On 199 HP it is refused either way, and on 201 it opens either way. Keeping those cases exactly would mean keeping the old formula beside the new model.

A chance to lose counts as real when it rounds to 5% or more, so what the prompt prints and what turns the label red always agree. A plain `>= 0.05` would miss an exact 5% that floating-point error leaves just below it. The game layer exports one check for this, and the map and the prompt both call it.

Relics (HPA-897) will add their effects to this one description, and the forecast will follow. This ticket adds no hook for them.

### Labels on the map

`WorldScene` draws a label at the foot of each enemy's tile, over its sprite:

| Fight               | Label                                   |
| ------------------- | --------------------------------------- |
| Safe                | the expected loss, white on dark        |
| Real chance to lose | `!` and the expected loss, white on red |
| Refused             | `✕`, red on dark                        |

- A small Phaser-free module, like `camera.ts`, holds everything that can go wrong: the label's text and tone from the forecast, and its size from the zoom and the device pixel ratio. `WorldScene` only draws the result.
- The label never leaves its tile. It scales with the map, but its text stays at least 11 CSS px while the tile has room. At 683×325 a tile is only 16 px wide, so there it shrinks to fit.
- Labels are not drawn while a fight plays.
- `refresh()` already redraws the map after every input, so the numbers follow every fight, chest and purchase. The scene keeps each enemy stat block's label until the hero's stats change, so a step forecasts nothing. Nothing is saved.

### The fight prompt

- With a real chance to lose, the prompt adds a red "38% chance to lose" beside the HP loss, in place of "leaves you at ~17". There is no room for both: on desktop the line wraps with wide system fonts, and an enemy's trait then pushes the hit chances out of the box. A fight with no real chance to lose keeps that text.
- Below 640 px the cost line moves above the enemy's stats. Below them, the chance falls out of the box's visible part. An enemy's trait can still need a scroll there, as it can today. The shop and trader cards share these styles and keep their own order.

### Not enough gold

In the shop and trader prompts the refusal takes the place of "you have 12" on the price line. The HUD still shows the gold. The box keeps its size and no button moves. It is not repeated below the card.

The text becomes shorter in all three languages ("Not enough gold."), because the current sentence wraps on a phone and pushes the trader's Leave button out of view. Other refusals, such as moving while the prompt is open, still show below the card.

## Checked before writing this

A throwaway build of this design, run against today's code:

- The guardian example gives an expected loss of 122 and a 37.7% chance to lose. 40,000 played fights gave 37.6%.
- Refusals match today's over 332,000 hero and enemy pairings across all ten floors, except in the exact-half cases described above.
- A whole floor's forecast took 2 ms or less in 95% of cases and 18 ms at worst. (Review later measured a 44 ms median on Floor 6 for a hero with ATK 37 and DEF 35, which is why labels are kept between steps.)
- The game, UI and audio unit tests passed, apart from five that list the forecast's fields and need the new one.
- The prompts fit at 1440×900, 683×325 and 400×844 in all three languages.

## Alternatives rejected

- Keeping the formula and adding a second one for the chance to lose: a third copy of the rules, and per-hit relics don't fit a formula.
- Sampling fights: the numbers would flicker between redraws.
- DOM labels over the canvas: they would have to follow the camera every frame.

## Out of scope

- A monster book, or a setting to turn the labels off.
- Any change to enemy stats, to how fights resolve, or to which fights are refused, apart from the exact halves above.
- Windows narrower than 400 px, where the prompts already overflow today.
- Security hardening and save changes: nothing here is saved.

## Acceptance

1. Every living enemy on the current map shows its label, and the labels change after a fight, a chest and a purchase.
2. The label stays inside its tile and reads clearly over every enemy sprite.
3. HP 139, ATK 37, DEF 35 against the Core Guardian reads `! 122` on the map and "38% chance to lose" in the prompt.
4. No labels show while a fight plays.
5. The chance to lose and the not-enough-gold message show without scrolling at 1440×900, 683×325 and 400×844, in all three languages.
