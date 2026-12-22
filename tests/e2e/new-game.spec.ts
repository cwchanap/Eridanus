import { expect, test, type Page } from '@playwright/test';

import { findEntityById } from '../../src/game/content';
import { createInitialGameState } from '../../src/game/state';
import type { PlayerStats } from '../../src/game/types';
import { LOCALES, type Locale } from '../../src/i18n/locale';
import { MESSAGES } from '../../src/i18n/messages';
import { fixRolls, savedGame } from './journey';

const found = findEntityById('floor1-west-sentry');
if (found?.kind !== 'enemy') throw new Error('floor1-west-sentry missing');
const sentry = found;
const lift = findEntityById('floor10-lift-to-village');
if (!lift) throw new Error('floor10-lift-to-village missing');

// Seeds a run under way: the hero on Floor 1, one step east of the west
// sentry, with `player` over the base stats.
async function seedRun(
  page: Page,
  player: Partial<PlayerStats>,
): Promise<void> {
  const initial = createInitialGameState();
  await page.goto('/');
  await page.evaluate(
    (save) => localStorage.setItem('eridanus.save', JSON.stringify(save)),
    {
      ...initial,
      mapId: 'floor1',
      tile: { x: sentry.tile.x + 1, y: sentry.tile.y },
      player: { ...initial.player, ...player },
    },
  );
  await page.reload();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    'floor1',
  );
}

const storedSave = (page: Page): Promise<string | null> =>
  page.evaluate(() => localStorage.getItem('eridanus.save'));

async function askForNewGame(page: Page): Promise<void> {
  await page.locator('[data-action="open-menu"]').click();
  await page.locator('[data-action="new-game"]').click();
}

async function expectFreshRun(page: Page, locale: Locale): Promise<void> {
  const { statLabels } = MESSAGES[locale];
  const { player } = createInitialGameState();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    'village',
  );
  for (const stat of ['hp', 'attack', 'defense', 'gold'] as const)
    await expect(page.locator(`[data-stat="${stat}"]`)).toHaveText(
      `${statLabels[stat]} ${player[stat]}`,
    );
}

test('keeping on playing leaves the save untouched', async ({ page }) => {
  await seedRun(page, { hp: 200, gold: 26 });
  const saved = await storedSave(page);
  const menu = page.getByTestId('menu');
  const prompt = page.getByTestId('new-game-prompt');
  const keep = page.locator('[data-action="keep-playing"]');

  // The button, a habitual Enter on it, and Escape.
  for (const answer of [
    () => keep.click(),
    () => page.keyboard.press('Enter'),
    () => page.keyboard.press('Escape'),
  ]) {
    await askForNewGame(page);
    await expect(prompt).toContainText(
      MESSAGES.en.ui.newGameBody(MESSAGES.en.maps.floor1, 200),
    );
    await expect(keep).toBeFocused();
    await answer();
    await expect(menu).toBeHidden();
    await expect(prompt).toHaveCount(0);
    expect(await storedSave(page)).toBe(saved);
  }

  // The menu comes back on its tab, not on the question.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-panel="hero"]')).toBeVisible();
  await expect(prompt).toHaveCount(0);
});

test('the question keeps focus through a redraw, and a tab leaves it', async ({
  page,
}) => {
  await seedRun(page, {});
  await askForNewGame(page);
  const prompt = page.getByTestId('new-game-prompt');
  await expect(page.locator('[data-panel="hero"]')).toBeHidden();

  // M redraws the menu without moving the focus itself.
  for (const action of ['keep-playing', 'erase-run']) {
    const button = page.locator(`[data-action="${action}"]`);
    await button.focus();
    await page.keyboard.press('m');
    await expect(button).toBeFocused();
  }

  // The tab already chosen counts, and so do the arrow keys.
  await page.locator('[data-action="menu-tab"][data-tab="hero"]').click();
  await expect(prompt).toHaveCount(0);
  await expect(page.locator('[data-panel="hero"]')).toBeVisible();
  await page.locator('[data-action="new-game"]').click();
  await page.keyboard.press('ArrowRight');
  await expect(prompt).toHaveCount(0);
  await expect(page.locator('[data-panel="items"]')).toBeVisible();
});

test('erasing starts a fresh run and keeps language and sound', async ({
  page,
}) => {
  await seedRun(page, { hp: 200, attack: 21, defense: 17, gold: 26 });
  await page.locator('[data-action="open-menu"]').click();
  const language = page.locator('[data-action="next-locale"]');
  const sound = page.locator('[data-action="toggle-sound"]');
  await language.click();
  await language.click();
  await expect(language).toHaveAttribute('data-locale', 'ja');
  await page.keyboard.press('m');
  await page.locator('[data-action="menu-tab"][data-tab="items"]').click();
  await page.locator('[data-action="new-game"]').click();
  await page.locator('[data-action="erase-run"]').click();

  const kept = async () => {
    await expectFreshRun(page, 'ja');
    await expect(page.getByTestId('menu')).toBeHidden();
    await expect(page.getByTestId('menu')).toHaveAttribute('data-tab', 'hero');
    await expect(language).toHaveAttribute('data-locale', 'ja');
    await expect(sound).toHaveAttribute('data-muted', 'true');
  };
  await kept();
  await page.reload();
  await kept();

  // The new run is the one that saves from here.
  await page.keyboard.press('ArrowLeft');
  const initial = createInitialGameState();
  await expect
    .poll(() => savedGame(page))
    .toMatchObject({
      mapId: 'village',
      tile: { x: initial.tile.x - 1, y: initial.tile.y },
      player: initial.player,
    });
});

// A fight of one damage a blow, so its replay runs for seconds. Returns the
// HP it ends on and the middle of the Menu button. The tests below press
// there by position: every blow replaces the button, so a locator click would
// only wait the replay out.
async function startLongFight(
  page: Page,
): Promise<{ hpAfter: number; x: number; y: number }> {
  await fixRolls(page, 0);
  const hp = 500;
  await seedRun(page, { hp, attack: sentry.stats.defense + 1 });
  const { defense } = createInitialGameState().player;
  const lost = (sentry.stats.hp - 1) * (sentry.stats.attack - defense);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('combat-prompt')).toBeVisible();
  const box = await page.locator('[data-action="open-menu"]').boundingBox();
  if (!box) throw new Error('no Menu button');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('battle')).toBeVisible();
  return {
    hpAfter: hp - lost,
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  };
}

// The menu is open over the fight's outcome. The battle is read once, without
// waiting: the replay must be over as the menu opens.
async function expectMenuOverOutcome(
  page: Page,
  hpAfter: number,
): Promise<void> {
  await expect(page.getByTestId('menu')).toBeVisible();
  expect(await page.getByTestId('battle').count()).toBe(0);
  await expect(page.getByTestId('effect')).toHaveAttribute(
    'data-effect',
    'enemyDefeated',
  );
  await expect(page.locator('[data-stat="hp"]')).toHaveText(`HP ${hpAfter}`);
}

test('opening the menu mid-fight shows the outcome, and a restart leaves it behind', async ({
  page,
}) => {
  const { hpAfter, x, y } = await startLongFight(page);
  // A press of human length.
  await page.mouse.click(x, y, { delay: 150 });
  await expectMenuOverOutcome(page, hpAfter);
  await expect(page.getByRole('tab', { selected: true })).toBeFocused();

  await page.locator('[data-action="new-game"]').click();
  await page.locator('[data-action="erase-run"]').click();
  await expectFreshRun(page, 'en');
  await expect(page.getByTestId('interaction')).toBeHidden();
  expect(await savedGame(page)).toBeNull();
});

test.describe('on a touchscreen', () => {
  test.use({ hasTouch: true });

  // A tap's click lands on whatever is under the finger by then, which must
  // not be the open menu's backdrop.
  test('a tap on Menu mid-fight opens it and leaves it open', async ({
    page,
  }) => {
    const { hpAfter, x, y } = await startLongFight(page);
    await page.touchscreen.tap(x, y);
    await expectMenuOverOutcome(page, hpAfter);
  });
});

for (const view of [
  { width: 320, height: 640 },
  { width: 683, height: 325 },
]) {
  for (const locale of LOCALES) {
    test(`fits the question and the footer in the menu at ${view.width}x${view.height} in ${locale}`, async ({
      page,
    }) => {
      await page.setViewportSize(view);
      await page.goto('/');
      // A deep floor and more HP than Floors 1-5 hand out, so the question
      // is about as long as it gets.
      const initial = createInitialGameState();
      await page.evaluate(
        ([code, save]) => {
          localStorage.setItem('eridanus.locale', code);
          localStorage.setItem('eridanus.save', save);
        },
        [
          locale,
          JSON.stringify({
            ...initial,
            mapId: 'floor10',
            tile: lift.tile,
            player: { ...initial.player, hp: 1999 },
          }),
        ] as const,
      );
      await page.reload();
      await askForNewGame(page);
      await expect(page.getByTestId('new-game-prompt')).toContainText(
        MESSAGES[locale].ui.newGameBody(MESSAGES[locale].maps.floor10, 1999),
      );

      const menu = await page.getByRole('dialog').boundingBox();
      if (!menu) throw new Error('menu is not on screen');
      for (const action of [
        'keep-playing',
        'erase-run',
        'new-game',
        'next-locale',
        'toggle-sound',
      ]) {
        const box = await page
          .locator(`[data-action="${action}"]`)
          .boundingBox();
        if (!box) throw new Error(`${action} is not on screen`);
        expect(box.x, action).toBeGreaterThanOrEqual(menu.x);
        expect(box.y, action).toBeGreaterThanOrEqual(menu.y);
        expect(box.x + box.width, action).toBeLessThanOrEqual(
          menu.x + menu.width,
        );
        expect(box.y + box.height, action).toBeLessThanOrEqual(
          menu.y + menu.height,
        );
      }
      // The whole question is in view: nothing to scroll either way.
      expect(
        await page
          .locator('.menu-body')
          .evaluate((body) => [
            body.scrollWidth - body.clientWidth,
            body.scrollHeight - body.clientHeight,
          ]),
      ).toEqual([0, 0]);
    });
  }
}
