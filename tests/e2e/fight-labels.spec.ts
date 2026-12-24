import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page, type TestInfo } from '@playwright/test';

import {
  MAPS,
  findEntityById,
  findShopWareByItemId,
  getActiveEntities,
  isLayoutFloor,
  isTileBlockedByEntity,
} from '../../src/game/content';
import { hasRealLossChance, previewCombat } from '../../src/game/combat';
import { createInitialGameState } from '../../src/game/state';
import type {
  EnemyEntity,
  GameState,
  MapId,
  PlayerStats,
  Tile,
} from '../../src/game/types';
import { TILE_SIZE, resolveEntityAsset } from '../../src/phaser/assets';
import {
  cameraCentre,
  followZoom,
  hudTop,
  logStrip,
  toScreen,
  type Point,
  type Size,
} from '../../src/phaser/camera';
import { fightLabel, labelFontSize } from '../../src/phaser/labels';
import { fixRolls, savedGame } from './journey';

const found = findEntityById('floor1-west-sentry');
if (found?.kind !== 'enemy') throw new Error('floor1-west-sentry missing');
const sentry = found;
const guardianFound = findEntityById('floor5-core-guardian');
if (guardianFound?.kind !== 'enemy') {
  throw new Error('floor5-core-guardian missing');
}
const guardian = guardianFound;
const rearLurkerFound = findEntityById('floor1-rear-lurker');
if (rearLurkerFound?.kind !== 'enemy') {
  throw new Error('floor1-rear-lurker missing');
}
const rearLurker = rearLurkerFound;

const initial = createInitialGameState();
const BASE = initial.player;
// Every fight ends in one blow at these stats, so labels read safe zeros.
const STRONG: PlayerStats = {
  hp: 5000,
  attack: 300,
  defense: 300,
  agility: 5,
  gold: 0,
};
// The plan's Floor 3 hero.
const PLAN_FLOOR3: PlayerStats = {
  hp: 62,
  attack: 16,
  defense: 13,
  agility: 5,
  gold: 0,
};
// The plan's two Core Guardian readings.
const GUARDIAN_HEADLINE: PlayerStats = {
  hp: 139,
  attack: 37,
  defense: 35,
  agility: 5,
  gold: 0,
};
const GUARDIAN_LONG: PlayerStats = {
  hp: 456,
  attack: 24,
  defense: 35,
  agility: 5,
  gold: 0,
};

const labelOf = (player: PlayerStats, enemy: EnemyEntity) =>
  fightLabel(previewCombat(player, enemy.stats));

const leatherVest = findShopWareByItemId('leather-vest');
if (!leatherVest) throw new Error('leather-vest ware missing');
if (leatherVest.stat !== 'defense') {
  throw new Error('leather-vest no longer defends');
}
const heroWithVest: PlayerStats = {
  ...BASE,
  defense: BASE.defense + leatherVest.amount,
};

// --- Pure pins: the plan's numbers against the real content ---------------

test("the plan's numbers, against the real content", () => {
  // Floor 3 has two wardens tied at x 19: the plan's East Warden is the
  // northern one, floor3-east-warden of the South Galleries.
  const wardens = MAPS.floor3.entities.filter(
    (entity): entity is EnemyEntity =>
      entity.kind === 'enemy' && entity.id.includes('warden'),
  );
  const eastWarden = [...wardens].sort(
    (a, b) => b.tile.x - a.tile.x || a.tile.y - b.tile.y,
  )[0]!;
  expect(eastWarden.id).toBe('floor3-east-warden');
  expect(labelOf(PLAN_FLOOR3, eastWarden)).toEqual({
    text: '! 56',
    tone: 'risky',
  });

  // The same numbers on every Floor 3 enemy, pinned literally so a retune
  // that moves one of them fails here.
  const floor3 = Object.fromEntries(
    MAPS.floor3.entities
      .filter((entity): entity is EnemyEntity => entity.kind === 'enemy')
      .map((enemy) => [enemy.id, labelOf(PLAN_FLOOR3, enemy)]),
  );
  expect(floor3).toEqual({
    'floor3-approach-sentry': { text: '✕', tone: 'refused' },
    'floor3-archive-crawler-1': { text: '15', tone: 'safe' },
    'floor3-archive-crawler-2': { text: '15', tone: 'safe' },
    'floor3-archive-guard': { text: '27', tone: 'safe' },
    'floor3-archive-lurker': { text: '27', tone: 'safe' },
    'floor3-archive-sentry': { text: '✕', tone: 'refused' },
    'floor3-crypt-shade-1': { text: '✕', tone: 'refused' },
    'floor3-crypt-shade-2': { text: '✕', tone: 'refused' },
    'floor3-crypt-shade-3': { text: '✕', tone: 'refused' },
    'floor3-crypt-warden': { text: '✕', tone: 'refused' },
    'floor3-east-lurker': { text: '13', tone: 'safe' },
    'floor3-east-prowler': { text: '13', tone: 'safe' },
    'floor3-east-warden': { text: '! 56', tone: 'risky' },
    'floor3-gallery-crawler-1': { text: '5', tone: 'safe' },
    'floor3-gallery-crawler-2': { text: '5', tone: 'safe' },
    'floor3-gallery-crawler-3': { text: '5', tone: 'safe' },
    'floor3-gallery-crawler-4': { text: '5', tone: 'safe' },
    'floor3-gutter-crawler-1': { text: '15', tone: 'safe' },
    'floor3-gutter-crawler-2': { text: '15', tone: 'safe' },
    'floor3-heart-sentinel': { text: '✕', tone: 'refused' },
    'floor3-spine-crawler-1': { text: '5', tone: 'safe' },
    'floor3-spine-crawler-2': { text: '5', tone: 'safe' },
    'floor3-vault-sentry': { text: '✕', tone: 'refused' },
    'floor3-walk-crawler-1': { text: '5', tone: 'safe' },
    'floor3-walk-crawler-2': { text: '5', tone: 'safe' },
    'floor3-walk-lurker': { text: '27', tone: 'safe' },
    'floor3-west-lurker': { text: '13', tone: 'safe' },
    'floor3-west-prowler': { text: '12', tone: 'safe' },
  });

  expect(labelOf(BASE, sentry)).toEqual({ text: '7', tone: 'safe' });
  expect(labelOf(heroWithVest, sentry)).toEqual({ text: '4', tone: 'safe' });

  expect(labelOf(GUARDIAN_HEADLINE, guardian)).toEqual({
    text: '! 122',
    tone: 'risky',
  });
  expect(labelOf(GUARDIAN_LONG, guardian)).toEqual({
    text: '! 388',
    tone: 'risky',
  });
});

// --- Labels on the canvas: projection + captures ---------------------------

type Rect = { x: number; y: number; width: number; height: number };

type LabelIndexEntry = {
  screenshot: string;
  window: string;
  hero: string;
  mapId: MapId;
  tile: Tile;
  enemies: {
    id: string;
    sprite: string;
    text: string;
    tone: string;
    fontSizeCss: number;
    tileRect: Rect;
    labelRect: Rect;
  }[];
  note?: string;
};

// The nearest free floor tile to `enemy` (distance 1, then 2): on the
// layout, and not held by any active entity.
function freeTileNear(mapId: MapId, enemy: Tile, state: GameState): Tile {
  for (let d = 1; d <= 2; d++) {
    for (let dy = -d; dy <= d; dy++) {
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        const tile = { x: enemy.x + dx, y: enemy.y + dy };
        if (!isLayoutFloor(mapId, tile)) continue;
        if (isTileBlockedByEntity(state, tile)) continue;
        return tile;
      }
    }
  }
  throw new Error(`no free tile near ${enemy.x},${enemy.y} on ${mapId}`);
}

// The hero a step from `enemy`, risking nothing: the fight the forecast
// shows is a real gamble only when the enemy is evasive or lands lucky.
function riskyHero(enemy: EnemyEntity): PlayerStats | null {
  const probe: PlayerStats = {
    hp: 1_000_000,
    attack: enemy.stats.defense + 10,
    defense: Math.max(0, enemy.stats.attack - 10),
    agility: 5,
    gold: 0,
  };
  const first = previewCombat(probe, enemy.stats);
  if (!first.winnable) return null;
  const player = { ...probe, hp: first.hpLoss + 1 };
  const preview = previewCombat(player, enemy.stats);
  return preview.winnable && hasRealLossChance(preview) ? player : null;
}

function mapOf(entityId: string): MapId {
  const mapId = (Object.keys(MAPS) as MapId[]).find((id) =>
    MAPS[id].entities.some((entity) => entity.id === entityId),
  );
  if (!mapId) throw new Error(`${entityId} is on no map`);
  return mapId;
}

// One enemy per distinct enemy sprite, with a seed tile beside it. Ten
// sprites are expected; a new enemy kind must join this sweep.
const SPRITE_SEEDS = (() => {
  const bySprite = new Map<string, EnemyEntity>();
  for (const map of Object.values(MAPS)) {
    for (const entity of map.entities) {
      if (entity.kind !== 'enemy') continue;
      const sprite = resolveEntityAsset(entity, initial);
      if (sprite && !bySprite.has(sprite)) bySprite.set(sprite, entity);
    }
  }
  return [...bySprite.entries()].map(([sprite, enemy]) => {
    const mapId = mapOf(enemy.id);
    const state: GameState = { ...initial, mapId };
    return {
      sprite,
      enemy,
      mapId,
      tile: freeTileNear(mapId, enemy.tile, state),
    };
  });
})();

function heroVariants(enemy: EnemyEntity): {
  hero: string;
  player: PlayerStats;
  note?: string;
}[] {
  const risky = riskyHero(enemy);
  const list = [
    {
      hero: 'base',
      player: BASE,
      ...(risky ? {} : { note: 'risky not reachable for this enemy' }),
    },
    { hero: 'strong', player: STRONG },
  ];
  if (risky) list.push({ hero: 'risky', player: risky });
  return list;
}

// Boot a page on a hand-written save through the same localStorage
// boundary a real run saves to.
async function seedSave(page: Page, save: GameState): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    (json) => localStorage.setItem('eridanus.save', json),
    JSON.stringify(save),
  );
  await page.reload();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    save.mapId,
  );
}

const press = async (
  page: Page,
  key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
): Promise<void> => page.keyboard.press(key, { delay: 50 });

// The labels WorldScene draws for `save`, projected to CSS pixels with the
// same pure camera math display.spec.ts uses. Each visible label must sit
// inside its own tile (±1 px).
function projectedLabels(
  view: Size,
  heroTile: Tile,
  save: GameState,
): LabelIndexEntry['enemies'] {
  const strip = logStrip(view.width);
  const top = hudTop(view.width, view.height);
  const zoom = followZoom(view, top, strip);
  const centre = cameraCentre(top, strip, zoom, {
    x: (heroTile.x + 0.5) * TILE_SIZE,
    y: (heroTile.y + 0.5) * TILE_SIZE,
  } satisfies Point);
  const toCss = (world: Point) => toScreen(view, centre, zoom, world);
  const side = TILE_SIZE * zoom;
  const visible: LabelIndexEntry['enemies'] = [];
  for (const entity of getActiveEntities(save)) {
    if (entity.kind !== 'enemy') continue;
    const tile = entity.tile;
    const topLeft = toCss({
      x: tile.x * TILE_SIZE,
      y: tile.y * TILE_SIZE,
    });
    const tileRect = { x: topLeft.x, y: topLeft.y, width: side, height: side };
    const onScreen =
      tileRect.x < view.width &&
      tileRect.x + side > 0 &&
      tileRect.y < view.height &&
      tileRect.y + side > 0;
    if (!onScreen) continue;
    const label = labelOf(save.player, entity);
    const font = labelFontSize(label.text, zoom, 1);
    const width = font * (0.62 * label.text.length + 0.5);
    const height = font * 1.36;
    // The text sits at the tile's foot, centred, origin (0.5, 1).
    const foot = toCss({
      x: (tile.x + 0.5) * TILE_SIZE,
      y: (tile.y + 1) * TILE_SIZE,
    });
    const labelRect = {
      x: foot.x - width / 2,
      y: foot.y - height,
      width,
      height,
    };
    expect(labelRect.x, `${entity.id} label left edge`).toBeGreaterThanOrEqual(
      tileRect.x - 1,
    );
    expect(labelRect.y, `${entity.id} label top edge`).toBeGreaterThanOrEqual(
      tileRect.y - 1,
    );
    expect(
      labelRect.x + width,
      `${entity.id} label right edge`,
    ).toBeLessThanOrEqual(tileRect.x + side + 1);
    expect(
      labelRect.y + height,
      `${entity.id} label bottom edge`,
    ).toBeLessThanOrEqual(tileRect.y + side + 1);
    visible.push({
      id: entity.id,
      sprite: resolveEntityAsset(entity, save) ?? '',
      text: label.text,
      tone: label.tone,
      fontSizeCss: font,
      tileRect,
      labelRect,
    });
  }
  return visible;
}

async function capture(
  page: Page,
  testInfo: TestInfo,
  entries: LabelIndexEntry[],
  opts: {
    name: string;
    hero: string;
    mapId: MapId;
    tile: Tile;
    save: GameState;
    targetId?: string;
    note?: string;
  },
): Promise<void> {
  await page.locator('#game canvas').waitFor({ state: 'visible' });
  await page.waitForTimeout(300);
  const view = page.viewportSize()!;
  const enemies = projectedLabels(view, opts.tile, opts.save);
  if (opts.targetId)
    expect(
      enemies.some((enemy) => enemy.id === opts.targetId),
      `${opts.targetId} on screen`,
    ).toBe(true);
  const screenshot = testInfo.outputPath(opts.name);
  await page.screenshot({ path: screenshot });
  entries.push({
    screenshot: path.basename(screenshot),
    window: `${view.width}x${view.height}`,
    hero: opts.hero,
    mapId: opts.mapId,
    tile: opts.tile,
    enemies,
    ...(opts.note ? { note: opts.note } : {}),
  });
}

test.describe('fight labels on the map', () => {
  test.describe.configure({ mode: 'serial' });

  test('every label stays inside its tile, at every sprite, and follows the hero', async ({
    page,
  }, testInfo) => {
    // ~60 page loads at three window sizes, plus the fought-over seed.
    test.setTimeout(480_000);
    const entries: LabelIndexEntry[] = [];

    // Every distinct enemy sprite, in all three label states, at both
    // windows.
    expect(SPRITE_SEEDS.length, 'one seed per distinct enemy sprite').toBe(10);
    for (const view of [
      { width: 1440, height: 900 },
      { width: 400, height: 844 },
    ]) {
      await page.setViewportSize(view);
      for (const seed of SPRITE_SEEDS) {
        for (const variant of heroVariants(seed.enemy)) {
          const save: GameState = {
            ...initial,
            mapId: seed.mapId,
            tile: seed.tile,
            player: variant.player,
          };
          await seedSave(page, save);
          await capture(page, testInfo, entries, {
            name: `${seed.enemy.id}-${variant.hero}-${view.width}x${view.height}.png`,
            hero: variant.hero,
            mapId: seed.mapId,
            tile: seed.tile,
            save,
            targetId: seed.enemy.id,
            note: variant.note,
          });
        }
      }
    }

    // The plan's wide risky label at the smallest window: the Core
    // Guardian reads `! 388` on a 16 px tile.
    await page.setViewportSize({ width: 683, height: 325 });
    const wideSave: GameState = {
      ...initial,
      mapId: 'floor5',
      tile: { x: guardian.tile.x - 1, y: guardian.tile.y },
      player: GUARDIAN_LONG,
    };
    await seedSave(page, wideSave);
    await capture(page, testInfo, entries, {
      name: `guardian-wide-risky-683x325.png`,
      hero: '456 hp / 24 atk / 35 def',
      mapId: 'floor5',
      tile: wideSave.tile,
      save: wideSave,
      targetId: guardian.id,
    });

    // --- The numbers follow the hero (Floor 1 west sentry: 7) -----------

    await page.setViewportSize({ width: 1440, height: 900 });
    // (11,15) is one tile east of the sentry (10,15); (5,12) one north of
    // the west cache (5,13); (16,12) in front of the village armorer.
    const sentrySide = { x: sentry.tile.x + 1, y: sentry.tile.y };
    const cacheSide = { x: 5, y: 12 };

    // Purchase: the vest drops the sentry from 7 to 4.
    const before: GameState = {
      ...initial,
      mapId: 'floor1',
      tile: sentrySide,
      player: { ...BASE, gold: 30 },
    };
    await seedSave(page, before);
    expect(labelOf(before.player, sentry)).toEqual({ text: '7', tone: 'safe' });
    await capture(page, testInfo, entries, {
      name: 'follow-1-before.png',
      hero: 'base + 30 gold',
      mapId: 'floor1',
      tile: sentrySide,
      save: before,
      targetId: sentry.id,
    });

    await seedSave(page, {
      ...initial,
      mapId: 'village',
      tile: { x: 16, y: 12 },
      player: { ...BASE, gold: 30 },
    });
    await press(page, 'ArrowDown');
    const prompt = page.getByTestId('purchase-prompt');
    await expect(prompt).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('effect')).toHaveAttribute(
      'data-effect',
      'purchased',
    );
    const bought = (await savedGame(page)) as GameState;
    expect(bought.player.defense).toBe(heroWithVest.defense);
    expect(labelOf(bought.player, sentry)).toEqual({ text: '4', tone: 'safe' });
    const afterVest: GameState = {
      ...bought,
      mapId: 'floor1',
      tile: sentrySide,
    };
    await seedSave(page, afterVest);
    await capture(page, testInfo, entries, {
      name: 'follow-2-after-vest.png',
      hero: 'base + Leather Vest',
      mapId: 'floor1',
      tile: sentrySide,
      save: afterVest,
      targetId: sentry.id,
    });

    // Chest: the west cache (+1 DEF) drops the sentry from 4 to 2.
    await seedSave(page, { ...afterVest, tile: cacheSide });
    await press(page, 'ArrowDown');
    await expect(page.getByTestId('effect')).toHaveAttribute(
      'data-effect',
      'reward',
    );
    const afterChest = (await savedGame(page)) as GameState;
    expect(afterChest.player.defense).toBe(heroWithVest.defense + 1);
    expect(labelOf(afterChest.player, sentry)).toEqual({
      text: '2',
      tone: 'safe',
    });
    await seedSave(page, { ...afterChest, tile: cacheSide });
    await capture(page, testInfo, entries, {
      name: 'follow-3-after-chest.png',
      hero: 'base + vest + west cache',
      mapId: 'floor1',
      tile: cacheSide,
      save: afterChest,
      targetId: sentry.id,
    });

    // Fight: HP only, so an enemy whose expected loss lands between the
    // hero's HP before and after flips. The rear lurker costs ~27: risky
    // beside the 30 hp hero, refused against the 22 left over.
    await fixRolls(page, 0);
    const fightSave: GameState = {
      ...initial,
      mapId: 'floor1',
      tile: sentrySide,
      player: { ...BASE },
    };
    await seedSave(page, fightSave);
    expect(labelOf(fightSave.player, rearLurker)).toEqual({
      text: '! 27',
      tone: 'risky',
    });
    await press(page, 'ArrowLeft');
    await expect(page.getByTestId('combat-prompt')).toBeVisible();
    await page.keyboard.press('Enter');
    const battle = page.getByTestId('battle');
    await expect(battle).toBeVisible();
    const midFight = testInfo.outputPath('follow-4-mid-fight.png');
    await page.screenshot({ path: midFight });
    entries.push({
      screenshot: path.basename(midFight),
      window: '1440x900',
      hero: 'base, fight playing',
      mapId: 'floor1',
      tile: sentrySide,
      enemies: [],
      note: 'no labels while the fight plays',
    });
    await expect(battle).toBeHidden();
    await expect(page.getByTestId('effect')).toHaveAttribute(
      'data-effect',
      'enemyDefeated',
    );
    const afterFight = (await savedGame(page)) as GameState;
    expect(afterFight.player.hp).toBeLessThan(fightSave.player.hp);
    expect(labelOf(afterFight.player, rearLurker)).toEqual({
      text: '✕',
      tone: 'refused',
    });
    await seedSave(page, afterFight);
    await capture(page, testInfo, entries, {
      name: 'follow-5-after-fight.png',
      hero: `base after the sentry (${afterFight.player.hp} hp)`,
      mapId: 'floor1',
      tile: sentrySide,
      save: afterFight,
    });

    // The index the reviewer reads: every screenshot with its expected
    // labels, written once, next to the screenshots.
    fs.writeFileSync(
      testInfo.outputPath('labels.json'),
      JSON.stringify(entries, null, 2),
    );
  });
});
