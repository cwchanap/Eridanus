# HPA-896 — New game button in the menu

> **Linear:** https://linear.app/cwchanap/issue/HPA-896

## Problem and goal

HP never refills, so a run can get stuck, and the only way to start over is to clear the browser's data. Let the player start again from the menu.

## Design

- The menu's footer gets a **New game** button on its left. The language and sound buttons stay on the right.
- It replaces the menu's body with one question: a title, a line naming the floor and HP that would be lost, **Keep playing** and **Erase and restart**.
- **Keep playing** and Escape close the menu and change nothing. **Keep playing** has the focus, so a habitual Enter is safe. Picking a tab leaves the question too.
- **Erase and restart** closes the menu and starts a fresh hero in the village. It reuses `resetGame` and `startRuntime`, the path the broken-save screen already takes, which also clears any open prompt or message.
- The language and sound choices live under their own storage keys, so they stay.
- Opening the menu during a fight skips the fight's replay to its outcome, as Escape does. The fight is already resolved and saved by then, so nothing is lost, and no replay can run on under the menu or into a new run.

The question is overlay-only view state, like the menu's open flag and tab. It never reaches the session or the save.

## Alternatives rejected

- Letting the replay run under the open menu and cancelling it on restart: two paths to keep right, and each blow redraws the menu, which can swallow a click.
- The browser's own confirm box: it can't be styled, and it blocks the page.

## Out of scope

Several save slots, a title screen.

## Acceptance

1. A player on any floor can restart, and a reload keeps the new run.
2. **Keep playing** and Escape leave the save untouched.
3. Opening the menu mid-fight shows the fight's outcome, and restarting from there leaves nothing of it behind.
4. Language and sound survive a restart.
5. The question and the footer fit at 1440×900, 683×325, 400×844 and 320 px wide, in all three languages.
