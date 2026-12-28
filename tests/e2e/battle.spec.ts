import { expect, test, type Page } from '@playwright/test';

import { MAPS, findEntityById } from '../../src/game/content';
import { createInitialGameState } from '../../src/game/state';
import type { PlayerStats } from '../../src/game/types';
import { LOCALES } from '../../src/i18n/locale';
import { MESSAGES } from '../../src/i18n/messages';
import { fixRolls, savedGame } from './journey';

// Seeds a save with the hero beside an enemy, `player` over the base stats,
// and leaves them facing it.
async function standBeside(
  page: Page,
  enemyId: string,
  player: Partial<PlayerStats>,
): Promise<void> {
  const enemy = findEntityById(enemyId);
  if (enemy?.kind !== 'enemy') throw new Error(`${enemyId} missing`);
  const tile = { x: enemy.tile.x + 1, y: enemy.tile.y };
  expect(MAPS.floor1.layout[tile.y]?.[tile.x]).toBe('.');
  const initial = createInitialGameState();
  await page.goto('/');
  await page.evaluate(
    (save) => localStorage.setItem('eridanus.save', JSON.stringify(save)),
    {
      ...initial,
      mapId: 'floor1',
      tile,
      player: { ...initial.player, ...player },
    },
  );
  await page.reload();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    'floor1',
  );
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('combat-prompt')).toBeVisible();
}

// Every blow the battle card shows, in order, however briefly: who struck
// and whether it landed.
async function recordBlows(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { blows: string[] }).blows = seen;
    new MutationObserver(() => {
      const blow = document.querySelector('[data-testid="battle"] [data-blow]');
      const text =
        blow &&
        `${blow.getAttribute('data-blow')}:${blow.getAttribute('data-hit')}`;
      if (text && seen.at(-1) !== text) seen.push(text);
    }).observe(document.querySelector('#ui')!, {
      childList: true,
      subtree: true,
    });
  });
}

// A battle's HP drops when each hit lands, not when its blow starts: in a
// one-hit fight the enemy's bar must first show it unhurt while the hero
// lunges, then empty as the blow connects.
test('a battle shows each hit land before the HP drops', async ({ page }) => {
  const enemy = findEntityById('floor1-west-sentry');
  if (enemy?.kind !== 'enemy') throw new Error('floor1-west-sentry missing');
  const tile = { x: enemy.tile.x + 1, y: enemy.tile.y };
  expect(MAPS.floor1.layout[tile.y]?.[tile.x]).toBe('.');

  const initial = createInitialGameState();
  await page.goto('/');
  await page.evaluate(
    (save) => localStorage.setItem('eridanus.save', JSON.stringify(save)),
    {
      ...initial,
      mapId: 'floor1',
      tile,
      player: {
        ...initial.player,
        attack: enemy.stats.hp + enemy.stats.defense,
      },
    },
  );
  await page.reload();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    'floor1',
  );

  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('combat-prompt')).toBeVisible();
  // Every HP the battle card shows, in order, however briefly.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { battleHp: string[] }).battleHp = seen;
    new MutationObserver(() => {
      const hp = document
        .querySelector('[data-testid="battle-enemy-hp"]')
        ?.getAttribute('data-hp');
      if (hp != null && seen.at(-1) !== hp) seen.push(hp);
    }).observe(document.querySelector('#ui')!, {
      childList: true,
      subtree: true,
    });
  });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('effect')).toHaveAttribute(
    'data-effect',
    'enemyDefeated',
  );
  expect(
    await page.evaluate(
      () => (window as unknown as { battleHp: string[] }).battleHp,
    ),
  ).toEqual([String(enemy.stats.hp), '0']);
});

// The sentry (AGI 3) lands 9 blows in 10 against the hero (AGI 5), and a
// roll of .95 is the one in ten it misses; the hero never misses it. Three
// hits of 7 take it down, and it answers twice, both times in vain.
test('a missed blow shows as a miss and costs nothing', async ({ page }) => {
  await fixRolls(page, 0.95);
  await standBeside(page, 'floor1-west-sentry', { hp: 30 });
  const chances = page.getByTestId('combat-hit-chances');
  await expect(chances).toHaveAttribute('data-hero-hit', '100');
  await expect(chances).toHaveAttribute('data-enemy-hit', '90');
  await recordBlows(page);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('effect')).toHaveAttribute(
    'data-effect',
    'enemyDefeated',
  );
  expect(
    await page.evaluate(() => (window as unknown as { blows: string[] }).blows),
  ).toEqual([
    'hero:true',
    'enemy:false',
    'hero:true',
    'enemy:false',
    'hero:true',
  ]);
  await expect(page.locator('[data-stat="hp"]')).toHaveText('HP 30');
});

// The Core Guardian, who strikes first, against the plan's hero: HP 139,
// ATK 37, DEF 35, every blow landing. Its six strikes of 24 take the hero
// down, who wakes in the village a tenth of 139 poorer, at 126.
const guardian = findEntityById('floor5-core-guardian');
if (guardian?.kind !== 'enemy') throw new Error('floor5-core-guardian missing');

// The lost fight, at the narrow end of each view and in every language: the
// message names the cost inside the message box, with nothing to scroll.
for (const view of [
  { width: 1440, height: 900 },
  { width: 683, height: 325 },
  { width: 400, height: 844 },
]) {
  for (const locale of LOCALES) {
    test(`a lost fight wakes the hero in the village a tenth poorer at ${view.width}x${view.height} in ${locale}`, async ({
      page,
    }) => {
      const initial = createInitialGameState();
      await page.setViewportSize(view);
      await fixRolls(page, 0);
      await page.goto('/');
      await page.evaluate(
        ([code, save]) => {
          localStorage.setItem('eridanus.locale', code);
          localStorage.setItem('eridanus.save', save);
        },
        [
          locale,
          JSON.stringify({
            ...initial,
            mapId: 'floor5',
            tile: { x: guardian.tile.x + 1, y: guardian.tile.y },
            player: { ...initial.player, hp: 139, attack: 37, defense: 35 },
          }),
        ] as const,
      );
      await page.reload();
      await expect(page.getByTestId('map-name')).toHaveAttribute(
        'data-map-id',
        'floor5',
      );
      await page.keyboard.press('ArrowLeft');
      await expect(page.getByTestId('combat-prompt')).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('battle')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('effect')).toHaveAttribute(
        'data-effect',
        'heroDefeated',
      );
      await expect(page.getByTestId('map-name')).toHaveAttribute(
        'data-map-id',
        'village',
      );
      await expect(page.locator('[data-stat="hp"]')).toHaveText('HP 126');
      await expect
        .poll(() => savedGame(page))
        .toMatchObject({
          mapId: 'village',
          defeatedEnemyIds: [],
          player: { hp: 126 },
        });

      const line = MESSAGES[locale].effects.defeated(13);
      const log = page.getByTestId('interaction');
      await expect(log).toContainText(line);
      await expect(log.locator('.log-body')).toContainText(line);
      for (const box of [log, log.locator('.log-body')]) {
        const overflow = await box.evaluate((node) => [
          node.scrollWidth - node.clientWidth,
          node.scrollHeight - node.clientHeight,
        ]);
        expect(overflow[0], 'sideways scroll').toBeLessThanOrEqual(0);
        expect(overflow[1], 'scroll down').toBeLessThanOrEqual(0);
      }
    });
  }
}
