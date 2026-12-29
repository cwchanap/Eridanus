import { expect, test, type Page } from '@playwright/test';

import { MAPS, findEntityById } from '../../src/game/content';
import { createInitialGameState } from '../../src/game/state';
import { MESSAGES } from '../../src/i18n/messages';
import type { GameState, MapId } from '../../src/game/types';
import { fixRolls, savedGame } from './journey';

// The ten main stairs, in climb order, each named by the floor it stands
// on; the village's stair is first.
const STAIR_FACTS = [
  'village-tower-stairs-used',
  'floor1-depth-stairs-used',
  'floor2-depth-stairs-used',
  'floor3-depth-stairs-used',
  'floor4-depth-stairs-used',
  'floor5-depth-stairs-used',
  'floor6-depth-stairs-used',
  'floor7-depth-stairs-used',
  'floor8-depth-stairs-used',
  'floor9-depth-stairs-used',
] as const;

const initial = createInitialGameState();

// On Floor 3's arrival stair, floors 1-3 reached: the village, floors 1-3
// and the dimmed Floor 4 are on the list.
const seedA: GameState = {
  ...initial,
  mapId: 'floor3',
  tile: { x: 1, y: 9 },
  factIds: STAIR_FACTS.slice(0, 3),
  discoveredSectionIds: [...initial.discoveredSectionIds, 'floor3-spine'],
  player: { ...initial.player, hp: 200, gold: 77, attack: 20, defense: 9 },
  itemIds: ['iron-sword'],
  defeatedEnemyIds: ['floor1-gatekeeper'],
};

// On Floor 9's landing, floors 1-8 reached: Floor 9 is "here" but its main
// stair's fact is missing, so its row is on the list and shut.
const seedB: GameState = {
  ...initial,
  mapId: 'floor9',
  tile: { x: 1, y: 3 },
  factIds: STAIR_FACTS.slice(0, 8),
  discoveredSectionIds: [...initial.discoveredSectionIds, 'floor9-underpass'],
};

// The landing with Floor 9's stair used: its row is "here" and open.
const seedC: GameState = { ...seedB, factIds: STAIR_FACTS.slice(0, 9) };

// Every main stair used: eleven rows, none shut.
const seedAll: GameState = { ...initial, factIds: STAIR_FACTS };

// Writes the save, then waits for the banner to say the hero booted there.
async function seed(page: Page, save: GameState, mapId: MapId): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    (s) => localStorage.setItem('eridanus.save', JSON.stringify(s)),
    save,
  );
  await page.reload();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    mapId,
  );
}

async function openTravelTab(page: Page): Promise<void> {
  await page.locator('[data-action="open-menu"]').click();
  await expect(page.getByTestId('menu')).toBeVisible();
  await page.locator('[data-action="menu-tab"][data-tab="travel"]').click();
  await expect(page.locator('[data-panel="travel"]')).toBeVisible();
}

const row = (page: Page, mapId: string) =>
  page.locator(`[data-action="travel"][data-map-id="${mapId}"]`);

// The refusal's real guarantee — `toBeInViewport`, not `toBeVisible`, which
// an element scrolled 0 px into view can satisfy. The reason is
// exactly one card, the message box's own, sitting below the combat
// prompt's card and never on its cost line, as fight-costs.spec.ts pins.
async function expectReasonPinned(page: Page): Promise<void> {
  const note = page.getByTestId('blocked-reason');
  await expect(note).toHaveCount(1);
  await expect(note).toHaveAttribute('data-reason', 'interaction-pending');
  await expect(
    page.locator(
      '.message-blocked[data-testid="blocked-reason"][data-reason="interaction-pending"]',
    ),
  ).toHaveCount(1);
  await expect(
    page.locator('.encounter-cost [data-testid="blocked-reason"]'),
  ).toHaveCount(0);
  const card = await page.getByTestId('combat-prompt').boundingBox();
  const reason = await note.boundingBox();
  if (!card || !reason) throw new Error('prompt or refusal is not on screen');
  expect(reason.y, 'refusal below the card').toBeGreaterThanOrEqual(
    card.y + card.height - 0.5,
  );
  await expect(note).toBeInViewport({ ratio: 0.99 });
}

test('travel by keyboard lands the hero on the chosen floor', async ({
  page,
}) => {
  await seed(page, seedA, 'floor3');
  await openTravelTab(page);
  // Down reaches the village row first; Floor 2 is the third stop
  // (village, Floor 1, Floor 2).
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowDown');
  await expect(row(page, 'floor2')).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    'floor2',
  );
  await expect
    .poll(() => savedGame(page))
    .toMatchObject({
      mapId: 'floor2',
      tile: { x: 1, y: 15 },
    });
  await expect(page.getByTestId('menu')).toBeHidden();
  // The banner names the section the hero stands in: Floor 2's arrival
  // stair (1,15) lies in the front landing and nowhere tighter.
  const frontLanding = MESSAGES.en.sections['floor2-front-landing'];
  await expect(page.locator('.location-area')).toHaveText(frontLanding);

  await page.reload();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    'floor2',
  );
  await expect(page.locator('.location-area')).toHaveText(frontLanding);
});

test('travel by click leaves the run as it was', async ({ page }) => {
  await seed(page, seedA, 'floor3');
  // The village theme rides the banner's map name alone, never the travel
  // list's always-rendered (hidden) village row: on Floor 3 the section
  // name keeps its cool rune light.
  const area = page.locator('.location-area');
  expect(await area.evaluate((el) => getComputedStyle(el).color)).not.toBe(
    'rgb(230, 189, 106)',
  );
  await openTravelTab(page);
  await row(page, 'village').click();

  await expect(page.getByTestId('menu')).toBeHidden();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    'village',
  );
  await expect
    .poll(() => savedGame(page))
    .toMatchObject({
      mapId: 'village',
      tile: { x: 15, y: 10 },
      player: { hp: 200, gold: 77 },
      itemIds: ['iron-sword'],
      defeatedEnemyIds: ['floor1-gatekeeper'],
    });
  // Arrived, the village glows: the section name turns gold.
  expect(await area.evaluate((el) => getComputedStyle(el).color)).toBe(
    'rgb(230, 189, 106)',
  );
});

test('limits the list to the reached floors and the first gap', async ({
  page,
}) => {
  await seed(page, seedA, 'floor3');
  await openTravelTab(page);
  await expect(page.locator('[data-action="travel"]')).toHaveCount(5);
  await expect(row(page, 'floor4')).toBeDisabled();
  for (const floor of [
    'floor5',
    'floor6',
    'floor7',
    'floor8',
    'floor9',
    'floor10',
  ])
    await expect(row(page, floor)).toHaveCount(0);

  await seed(page, seedB, 'floor9');
  await openTravelTab(page);
  const floor9 = row(page, 'floor9');
  await expect(floor9).toHaveAttribute('data-here', '');
  await expect(floor9).toBeDisabled();
});

test('the current floor is here and can be chosen', async ({ page }) => {
  await seed(page, seedC, 'floor9');
  await openTravelTab(page);
  const floor9 = row(page, 'floor9');
  await expect(floor9).toHaveAttribute('data-here', '');
  await expect(floor9).toBeEnabled();
  await floor9.click();

  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    'floor9',
  );
  await expect
    .poll(() => savedGame(page))
    .toMatchObject({
      mapId: 'floor9',
      tile: { x: 1, y: 5 },
    });
  const saved = (await savedGame(page)) as GameState;
  expect(saved.discoveredSectionIds).toContain('floor9-top-band');
});

test('a held Enter cannot start the fight a refused travel left open', async ({
  page,
}) => {
  await fixRolls(page, 0);
  // Beside the gatekeeper, strong enough to win without losing a blow, so
  // the prompt opens plain.
  const gatekeeper = findEntityById('floor1-gatekeeper');
  if (gatekeeper?.kind !== 'enemy')
    throw new Error('floor1-gatekeeper missing');
  const tile = { x: gatekeeper.tile.x + 1, y: gatekeeper.tile.y };
  expect(MAPS.floor1.layout[tile.y]?.[tile.x]).toBe('.');
  await seed(
    page,
    {
      ...initial,
      mapId: 'floor1',
      tile,
      player: { ...initial.player, hp: 100, attack: 30, defense: 12 },
    },
    'floor1',
  );
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('combat-prompt')).toBeVisible();
  const saved = await page.evaluate(() =>
    localStorage.getItem('eridanus.save'),
  );

  // Escape would answer the prompt, so the menu opens by its button. The
  // Enter that chooses the village row travels through nothing: the jump is
  // refused, the menu closes on the refusal and the prompt stays.
  await page.locator('[data-action="open-menu"]').click();
  await expect(page.getByTestId('menu')).toBeVisible();
  await page.locator('[data-action="menu-tab"][data-tab="travel"]').click();
  await expect(page.locator('[data-panel="travel"]')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(row(page, 'village')).toBeFocused();
  await page.keyboard.down('Enter');
  await expect(page.getByTestId('menu')).toBeHidden();
  await expect(page.getByTestId('combat-prompt')).toBeVisible();
  await expectReasonPinned(page);
  expect(await page.evaluate(() => localStorage.getItem('eridanus.save'))).toBe(
    saved,
  );

  // The key is still held: its auto-repeats must not confirm the fight
  // either.
  await page.evaluate(() => {
    for (let i = 0; i < 5; i += 1)
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          repeat: true,
          bubbles: true,
          cancelable: true,
        }),
      );
  });
  await expect(page.getByTestId('combat-prompt')).toBeVisible();
  await expectReasonPinned(page);
  await expect(page.getByTestId('battle')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('eridanus.save'))).toBe(
    saved,
  );
  await page.keyboard.up('Enter');

  // A fresh press is the player's answer to the prompt: the fight runs.
  await page.keyboard.press('Enter');
  await expect(
    page.getByTestId('battle').or(page.getByTestId('effect')),
  ).toBeVisible();
  await expect(page.getByTestId('effect')).toHaveAttribute(
    'data-effect',
    'enemyDefeated',
  );
  await expect
    .poll(() => savedGame(page))
    .toMatchObject({
      defeatedEnemyIds: ['floor1-gatekeeper'],
    });
});

test('traveling from the menu mid-fight lands with the outcome saved', async ({
  page,
}) => {
  // A fight of one damage a blow, so its replay runs for seconds.
  const sentry = findEntityById('floor1-west-sentry');
  if (sentry?.kind !== 'enemy') throw new Error('floor1-west-sentry missing');
  await fixRolls(page, 0);
  const hp = 500;
  await seed(
    page,
    {
      ...initial,
      mapId: 'floor1',
      tile: { x: sentry.tile.x + 1, y: sentry.tile.y },
      player: { ...initial.player, hp, attack: sentry.stats.defense + 1 },
    },
    'floor1',
  );
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('combat-prompt')).toBeVisible();
  const box = await page.locator('[data-action="open-menu"]').boundingBox();
  if (!box) throw new Error('no Menu button');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('battle')).toBeVisible();

  // Every blow redraws the button, so the press goes by position, not by
  // locator; opening the menu skips the replay to the outcome.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, {
    delay: 150,
  });
  await expect(page.getByTestId('menu')).toBeVisible();
  await page.locator('[data-action="menu-tab"][data-tab="travel"]').click();
  await expect(page.locator('[data-panel="travel"]')).toBeVisible();
  await row(page, 'village').click();

  const { defense } = initial.player;
  const hpAfter = hp - (sentry.stats.hp - 1) * (sentry.stats.attack - defense);
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    'village',
  );
  await expect
    .poll(() => savedGame(page))
    .toMatchObject({
      mapId: 'village',
      tile: { x: 15, y: 10 },
      defeatedEnemyIds: ['floor1-west-sentry'],
      player: { hp: hpAfter },
    });
  expect(await page.getByTestId('battle').count()).toBe(0);
});

test("pressing Up from the tab brings Floor 10's row into view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 683, height: 325 });
  await seed(page, seedAll, 'village');
  await openTravelTab(page);
  await page.keyboard.press('ArrowUp');
  const deepest = row(page, 'floor10');
  await expect(deepest).toBeFocused();

  const rowBox = await deepest.boundingBox();
  const bodyBox = await page.locator('.menu-body').boundingBox();
  if (!rowBox || !bodyBox) throw new Error('travel list is not on screen');
  expect(rowBox.y, 'row top').toBeGreaterThanOrEqual(bodyBox.y);
  expect(rowBox.y + rowBox.height, 'row bottom').toBeLessThanOrEqual(
    bodyBox.y + bodyBox.height,
  );
  expect(rowBox.x, 'row left').toBeGreaterThanOrEqual(bodyBox.x);
  expect(rowBox.x + rowBox.width, 'row right').toBeLessThanOrEqual(
    bodyBox.x + bodyBox.width,
  );
});
