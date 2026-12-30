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
import { dispatchInput } from '../../src/game/session';
import { createInitialGameState } from '../../src/game/state';
import type {
  Direction,
  EnemyEntity,
  GameState,
  MapId,
  PlayerStats,
  SessionState,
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
import {
  LABEL_FONT_FAMILY,
  LABEL_STYLE,
  fightLabel,
  fitFightLabel,
} from '../../src/phaser/labels';
import { routeMoves } from '../helpers/route';
import { fixRolls, savedGame } from './journey';

const found = findEntityById('floor1-west-sentry');
if (found?.kind !== 'enemy') throw new Error('floor1-west-sentry missing');
const sentry = found;
const guardianFound = findEntityById('floor5-core-guardian');
if (guardianFound?.kind !== 'enemy') {
  throw new Error('floor5-core-guardian missing');
}
const guardian = guardianFound;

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

const foughtMiteFound = findEntityById('floor1-den-mite-1');
if (foughtMiteFound?.kind !== 'enemy') {
  throw new Error('floor1-den-mite-1 missing');
}
const foughtMite = foughtMiteFound;
const flipMiteFound = findEntityById('floor1-den-mite-2');
if (flipMiteFound?.kind !== 'enemy') {
  throw new Error('floor1-den-mite-2 missing');
}
const flipMite = flipMiteFound;

// Standing east of floor1-den-mite-1 keeps floor1-den-mite-2 on screen.
// With every roll fixed at zero the fight costs one 10-HP answer, so HP
// drops to 1 and the survivor's label flips from 10 to refused.
const FIGHT_FLIP = {
  mapId: 'floor1' as const,
  seed: { x: foughtMite.tile.x + 1, y: foughtMite.tile.y },
  bump: 'west' as const,
  foe: foughtMite,
  flip: flipMite,
  pre: {
    hp: 11,
    attack: foughtMite.stats.defense + 10,
    defense: Math.max(0, foughtMite.stats.attack - 10),
    agility: 5,
    gold: 0,
  },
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

type IndexedEnemy = {
  id: string;
  sprite: string;
  // The pure label (`fightLabel`'s); null while a fight plays: the scene
  // draws no labels then.
  text: string | null;
  tone: string | null;
  // The box metrics `fitFightLabel` fitted (CSS px): the scene draws the
  // same box, padding, radius and font size from them.
  fontSizeCss: number | null;
  padX: number | null;
  padY: number | null;
  radius: number | null;
  tileRect: Rect;
  // The projected box from the same width that caps the font (the text's
  // measured width when `textEmOf` is given, a rough guess otherwise).
  labelRect: Rect | null;
  // Whether the label box lies wholly inside the viewport: a tile can
  // intersect the viewport while its label sits off-screen. Always false
  // while a fight plays (no label is drawn then).
  visible: boolean;
  // The box measured with the browser's own font metrics.
  measuredRect?: Rect | null;
};

// CI asserts the geometry and throws the capture files away, so the
// visual-audit PNG/JSON dumps are written only with LABEL_ARTIFACTS=1.
const CAPTURE_ARTIFACTS = process.env.LABEL_ARTIFACTS === '1';

type LabelIndexEntry = {
  screenshot?: string;
  window: string;
  mapId: MapId;
  tile: Tile;
  enemies: IndexedEnemy[];
  note?: string;
} & (
  | { hero: PlayerStats }
  // Mid-fight: no DOM read is atomic with the visual capture, so the entry
  // carries the stats the replay started from, HP at the shot unknown.
  | { heroBeforeFight: PlayerStats; hpAtShot: null }
);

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

const KEYS: Record<
  Direction,
  'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'
> = {
  north: 'ArrowUp',
  south: 'ArrowDown',
  east: 'ArrowRight',
  west: 'ArrowLeft',
};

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

// The labels WorldScene would draw for `save`, projected to CSS pixels
// with the same pure camera math display.spec.ts uses. This projection
// check pins the real browser's camera math: each box must sit inside its
// own tile (±1 px). With `noLabels` (a fight playing) every on-screen
// enemy is still listed, with no label expected. With `textEmOf` the box
// uses each text's real width, what the scene itself sizes from; without
// it, a rough guess (enough for the search-only callers, which only
// decide where to stand — the captures always measure).
const roughEm = (text: string): number => 0.62 * text.length;

function projectedLabels(
  view: Size,
  heroTile: Tile,
  save: GameState,
  opts: { noLabels?: boolean; textEmOf?: (text: string) => number } = {},
): IndexedEnemy[] {
  const strip = logStrip(view.width);
  const top = hudTop(view.width, view.height);
  const zoom = followZoom(view, top, strip);
  const centre = cameraCentre(top, strip, zoom, {
    x: (heroTile.x + 0.5) * TILE_SIZE,
    y: (heroTile.y + 0.5) * TILE_SIZE,
  } satisfies Point);
  const toCss = (world: Point) => toScreen(view, centre, zoom, world);
  const side = TILE_SIZE * zoom;
  // The tile-rect check only gates which enemies get projected; whether
  // the label itself is on screen is decided by its whole box.
  const insideViewport = (rect: Rect): boolean =>
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= view.width &&
    rect.y + rect.height <= view.height;
  const visible: IndexedEnemy[] = [];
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
    if (opts.noLabels) {
      visible.push({
        id: entity.id,
        sprite: resolveEntityAsset(entity, save) ?? '',
        text: null,
        tone: null,
        fontSizeCss: null,
        padX: null,
        padY: null,
        radius: null,
        tileRect,
        labelRect: null,
        visible: false,
      });
      continue;
    }
    const label = labelOf(save.player, entity);
    const em = opts.textEmOf ?? roughEm;
    // The scene draws `fitFightLabel`'s text at its fitted box, so the
    // projection reads the metrics back from it.
    const fitted = fitFightLabel(label, zoom, 1, em);
    const font = fitted.fontSize;
    const width = fitted.width;
    const height = font + 2 * fitted.padY;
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
      fontSizeCss: fitted.fontSize,
      padX: fitted.padX,
      padY: fitted.padY,
      radius: fitted.radius,
      tileRect,
      labelRect,
      visible: insideViewport(labelRect),
    });
  }
  return visible;
}

// Measure each label's text with the browser's own font metrics at the
// size the scene creates the Text at (device px), so the box the scene
// derives from the same reading must fit the tile. The family string is
// WorldScene's LABEL_FONT_FAMILY.
async function measureTexts(
  page: Page,
  texts: { text: string; fontPx: number }[],
): Promise<{ w: number }[]> {
  return page.evaluate(
    async ({ inputs, family }) => {
      await document.fonts.ready;
      const ctx = document.createElement('canvas').getContext('2d')!;
      return inputs.map(({ text, fontPx }) => {
        ctx.font = `bold ${fontPx}px ${family}`;
        return { w: ctx.measureText(text).width };
      });
    },
    { inputs: texts, family: LABEL_FONT_FAMILY },
  );
}

// Count pixels close to the risky label's opaque red in a screenshot crop.
// Decoding the shot in the page keeps PNG handling out of the test runner.
async function countRiskyBoxPixels(page: Page, crop: Rect): Promise<number> {
  const shot = await page.screenshot({ clip: crop });
  return page.evaluate(
    async ({ png, colour }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2d canvas for screenshot pixels');
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height,
      ).data;
      const wanted = {
        r: (colour >> 16) & 0xff,
        g: (colour >> 8) & 0xff,
        b: colour & 0xff,
      };
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (
          Math.abs(pixels[i] - wanted.r) <= 2 &&
          Math.abs(pixels[i + 1] - wanted.g) <= 2 &&
          Math.abs(pixels[i + 2] - wanted.b) <= 2
        )
          count++;
      }
      return count;
    },
    { png: shot.toString('base64'), colour: LABEL_STYLE.risky.box },
  );
}

// The width of each text in em, measured with WorldScene's bold 100 px
// LABEL_FONT_FAMILY probe.
async function textEmProbe(
  page: Page,
  texts: string[],
): Promise<(text: string) => number> {
  const pairs = await page.evaluate(
    async ({ labels, family }) => {
      await document.fonts.ready;
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = `bold 100px ${family}`;
      return labels.map((text): [string, number] => [
        text,
        ctx.measureText(text).width / 100,
      ]);
    },
    { labels: texts, family: LABEL_FONT_FAMILY },
  );
  const ems = new Map(pairs);
  return (text) => ems.get(text) ?? roughEm(text);
}

async function capture(
  page: Page,
  testInfo: TestInfo,
  entries: LabelIndexEntry[],
  opts: {
    name: string;
    hero: PlayerStats;
    mapId: MapId;
    tile: Tile;
    save: GameState;
    targetId?: string;
    note?: string;
  },
): Promise<LabelIndexEntry> {
  await page.locator('#game canvas').waitFor({ state: 'visible' });
  if (CAPTURE_ARTIFACTS) await page.waitForTimeout(300);
  const view = page.viewportSize()!;
  // The labels' real width, measured with the same canvas probe WorldScene
  // measures with, so the projection matches what is drawn.
  const textEmOf = await textEmProbe(page, [
    ...new Set(
      getActiveEntities(opts.save)
        .filter((entity): entity is EnemyEntity => entity.kind === 'enemy')
        .map((entity) => labelOf(opts.save.player, entity).text),
    ),
  ]);
  const enemies = projectedLabels(view, opts.tile, opts.save, { textEmOf });
  if (opts.targetId) {
    const target = enemies.find((enemy) => enemy.id === opts.targetId);
    expect(
      target?.visible,
      `${opts.targetId} label box inside the viewport`,
    ).toBe(true);
  }
  // The measured box sizes the text with the browser's own font metrics
  // and the box metrics the scene actually draws, so a rendered box wider
  // or taller than the projection cannot hide behind these asserts.
  const ratio = await page.evaluate(() => window.devicePixelRatio);
  // The label's text is what the box shows, so the measured box sizes it.
  const drawable = enemies.filter((enemy) => enemy.text !== null);
  const metrics = await measureTexts(
    page,
    drawable.map((enemy) => ({
      text: enemy.text!,
      fontPx: Math.max(1, Math.round(enemy.fontSizeCss! * ratio)),
    })),
  );
  drawable.forEach((enemy, i) => {
    // The text's measured width at the device-pixel size, read back at
    // the label's CSS size, inside the box paddings the scene draws (all
    // CSS px straight from `fitFightLabel`); the box's height is the
    // font size plus the paddings, and its corners round by `radius`.
    // Mirrors labels.ts's box: the mockups' 0.3125 minimum width, and an
    // edge margin of min(1, 0.04 × tile) on every side.
    const fontPx = Math.max(1, Math.round(enemy.fontSizeCss! * ratio));
    const tileCss = enemy.tileRect.width;
    const edge = Math.min(1, 0.04 * tileCss);
    const width = Math.max(
      0.3125 * tileCss,
      (metrics[i]!.w / fontPx) * enemy.fontSizeCss! + 2 * enemy.padX!,
    );
    const height = enemy.fontSizeCss! + 2 * enemy.padY!;
    const measuredRect = {
      x: enemy.tileRect.x + enemy.tileRect.width / 2 - width / 2,
      y: enemy.tileRect.y + enemy.tileRect.height - height,
      width,
      height,
    };
    const what = `${enemy.id} measured "${enemy.text}" (${width.toFixed(1)}x${height.toFixed(1)} css px in a ${enemy.tileRect.width.toFixed(0)} px tile)`;
    // The box's SIZE must sit inside the tile, clear of the scaled edge:
    // ±0.1 px, tighter than the position edges below, so a slow leak
    // cannot hide here — and it never falls under the minimum width.
    expect(
      measuredRect.width,
      `${what}: measured width inside the tile`,
    ).toBeLessThanOrEqual(tileCss - 2 * edge + 0.1);
    expect(
      measuredRect.width,
      `${what}: measured width at least the minimum`,
    ).toBeGreaterThanOrEqual(0.3125 * tileCss - 0.1);
    expect(
      measuredRect.height,
      `${what}: measured height inside the tile`,
    ).toBeLessThanOrEqual(tileCss - 2 * edge + 0.1);
    expect(
      measuredRect.x,
      `${what}: measured left edge`,
    ).toBeGreaterThanOrEqual(enemy.tileRect.x - 1);
    expect(measuredRect.y, `${what}: measured top edge`).toBeGreaterThanOrEqual(
      enemy.tileRect.y - 1,
    );
    expect(
      measuredRect.x + measuredRect.width,
      `${what}: measured right edge`,
    ).toBeLessThanOrEqual(enemy.tileRect.x + enemy.tileRect.width + 1);
    expect(
      measuredRect.y + measuredRect.height,
      `${what}: measured bottom edge`,
    ).toBeLessThanOrEqual(enemy.tileRect.y + enemy.tileRect.height + 1);
    enemy.measuredRect = measuredRect;
  });
  let screenshot: string | undefined;
  if (CAPTURE_ARTIFACTS) {
    const shot = testInfo.outputPath(opts.name);
    await page.screenshot({ path: shot });
    screenshot = path.basename(shot);
  }
  const entry: LabelIndexEntry = {
    ...(screenshot ? { screenshot } : {}),
    window: `${view.width}x${view.height}`,
    hero: opts.hero,
    mapId: opts.mapId,
    tile: opts.tile,
    enemies,
    ...(opts.note ? { note: opts.note } : {}),
  };
  entries.push(entry);
  return entry;
}

// Walks the hero along the pure BFS route, pressing the same keys, and
// leaves the page's save exactly where the rules put it: the reload-free
// walk between an action and its capture.
async function walkLive(
  page: Page,
  from: GameState,
  goal: Tile,
): Promise<GameState> {
  const route = routeMoves(from, goal);
  if (!route)
    throw new Error(
      `no walk from ${from.mapId} ${from.tile.x},${from.tile.y} to ${goal.x},${goal.y}`,
    );
  let session: SessionState = { game: from, pending: null };
  for (const direction of route) {
    const result = dispatchInput(session, { kind: 'move', direction }, () => 0);
    if (!result.ok) throw new Error(`${direction} refused (${result.reason})`);
    session = result.session;
    await press(page, KEYS[direction]);
  }
  await expect.poll(() => savedGame(page)).toEqual(session.game);
  return session.game;
}

// A Floor 3 tile the plan's hero can stand on with the East Warden's and
// a refused enemy's LABEL BOX wholly inside `view`. The camera recentres
// on the hero and the zoom differs per window, so each window searches
// for its own tile; a tile that merely intersects the viewport can leave
// a label off-screen, so the box decides, not the tile.
function findFloor3ParitySeed(view: Size): Tile {
  const state: GameState = { ...initial, mapId: 'floor3', player: PLAN_FLOOR3 };
  for (let y = 0; y < MAPS.floor3.layout.length; y++) {
    for (let x = 0; x < MAPS.floor3.layout[y]!.length; x++) {
      const tile = { x, y };
      if (!isLayoutFloor('floor3', tile)) continue;
      if (isTileBlockedByEntity(state, tile)) continue;
      const enemies = projectedLabels(view, tile, state);
      if (
        enemies.some(
          (enemy) => enemy.id === 'floor3-east-warden' && enemy.visible,
        ) &&
        enemies.some((enemy) => enemy.tone === 'refused' && enemy.visible)
      )
        return tile;
    }
  }
  throw new Error(
    `no Floor 3 tile shows the East Warden and a refused enemy at ${view.width}x${view.height}`,
  );
}

test.describe('fight labels on the map', () => {
  // The plan's headline reading, pinned once: acceptance 3 says the hero
  // (HP 139, ATK 37, DEF 35) reads `! 122` on the Core Guardian at every
  // window.
  const HEADLINE_READING = { text: '! 122', tone: 'risky' } as const;
  // The fight flip, pinned as literals: floor1-den-mite-2 reads `10`
  // (safe) before the fight on floor1-den-mite-1 and `✕` (refused)
  // after it. The pure readings and the index entries for that enemy
  // are held to these constants.
  const FLIP = {
    id: 'floor1-den-mite-2',
    before: { text: '10', tone: 'safe' },
    after: { text: '✕', tone: 'refused' },
  } as const;

  // The Core Guardian for the acceptance-3 capture, hero at its west.
  const headSave = (player: PlayerStats): GameState => ({
    ...initial,
    mapId: 'floor5',
    tile: { x: guardian.tile.x - 1, y: guardian.tile.y },
    player,
  });

  // Writes one window's index file when artifacts are enabled: every
  // screenshot with its expected labels, next to them, one file per test.
  function writeIndex(
    testInfo: TestInfo,
    name: string,
    entries: LabelIndexEntry[],
  ): void {
    if (!CAPTURE_ARTIFACTS) return;
    fs.writeFileSync(
      testInfo.outputPath(`labels-${name}.json`),
      JSON.stringify(entries, null, 2),
    );
  }

  test('the Guardian badge renders at the foot of its tile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const save = headSave(GUARDIAN_HEADLINE);
    await seedSave(page, save);
    await page.locator('#game canvas').waitFor({ state: 'visible' });
    const target = projectedLabels(
      { width: 1440, height: 900 },
      save.tile,
      save,
    ).find((enemy) => enemy.id === guardian.id);
    expect(target?.visible, 'Guardian label inside the viewport').toBe(true);
    if (!target?.labelRect) throw new Error('Guardian label not projected');
    const inset = Math.ceil(target.radius ?? 0);
    const crop = {
      x: Math.ceil(target.labelRect.x + inset),
      y: Math.ceil(target.labelRect.y + 1),
      width: Math.floor(target.labelRect.width - 2 * inset),
      height: Math.floor(target.labelRect.height - 2),
    };
    expect(crop.width).toBeGreaterThan(0);
    expect(crop.height).toBeGreaterThan(0);
    await expect
      .poll(() => countRiskyBoxPixels(page, crop), {
        message: 'red badge pixels at the foot of the Guardian tile',
      })
      .toBeGreaterThan(crop.width * crop.height * 0.3);
  });

  // The sprite sweep: every distinct enemy sprite, in all its hero
  // variants, plus the acceptance-3 headline capture, at one window —
  // one test per window, each with its own index, as the journey
  // chapters are one test each.
  async function sweep(
    page: Page,
    testInfo: TestInfo,
    view: Size,
  ): Promise<LabelIndexEntry[]> {
    const entries: LabelIndexEntry[] = [];
    expect(SPRITE_SEEDS.length, 'one seed per distinct enemy sprite').toBe(10);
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
          hero: variant.player,
          mapId: seed.mapId,
          tile: seed.tile,
          save,
          targetId: seed.enemy.id,
          note: variant.note,
        });
      }
    }
    // Acceptance 3 at this window.
    const save = headSave(GUARDIAN_HEADLINE);
    await seedSave(page, save);
    await capture(page, testInfo, entries, {
      name: `guardian-headline-122-${view.width}x${view.height}.png`,
      hero: GUARDIAN_HEADLINE,
      mapId: 'floor5',
      tile: save.tile,
      save,
      targetId: guardian.id,
      note: 'acceptance 3: the Core Guardian reads `! 122` (risky) for HP 139 / ATK 37 / DEF 35',
    });
    return entries;
  }

  test('every label stays inside its tile, at every sprite (1440x900)', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    await fixRolls(page, 0);
    writeIndex(
      testInfo,
      '1440x900',
      await sweep(page, testInfo, { width: 1440, height: 900 }),
    );
  });

  test('every label stays inside its tile, at every sprite (400x844)', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    await fixRolls(page, 0);
    writeIndex(
      testInfo,
      '400x844',
      await sweep(page, testInfo, { width: 400, height: 844 }),
    );
  });

  test('the 16 px tiles of 683x325 keep the plan’s readings', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    await fixRolls(page, 0);
    const entries: LabelIndexEntry[] = [];
    const view = { width: 683, height: 325 };
    await page.setViewportSize(view);
    expect(labelOf(GUARDIAN_HEADLINE, guardian)).toEqual(HEADLINE_READING);
    expect(
      TILE_SIZE *
        followZoom(view, hudTop(view.width, view.height), logStrip(view.width)),
      'tile width at 683x325',
    ).toBe(16);

    // The plan's wide risky label at the smallest window: the Core
    // Guardian reads `! 388` on a 16 px tile.
    const wideSave = headSave(GUARDIAN_LONG);
    await seedSave(page, wideSave);
    await capture(page, testInfo, entries, {
      name: `guardian-wide-risky-683x325.png`,
      hero: GUARDIAN_LONG,
      mapId: 'floor5',
      tile: wideSave.tile,
      save: wideSave,
      targetId: guardian.id,
    });

    // Acceptance 3 at the smallest window.
    const save = headSave(GUARDIAN_HEADLINE);
    await seedSave(page, save);
    await capture(page, testInfo, entries, {
      name: `guardian-headline-122-683x325.png`,
      hero: GUARDIAN_HEADLINE,
      mapId: 'floor5',
      tile: save.tile,
      save,
      targetId: guardian.id,
      note: 'acceptance 3: the Core Guardian reads `! 122` (risky) for HP 139 / ATK 37 / DEF 35',
    });
    writeIndex(testInfo, '683x325', entries);
  });

  test('the plan’s Floor 3 mockup parity, one seed per window', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    await fixRolls(page, 0);
    const entries: LabelIndexEntry[] = [];
    // The camera recentres on the hero and the zoom differs per window, so
    // no single tile need serve all three: each window searches its own
    // seed (the search fails loudly if a window loses every candidate) and
    // the capture asserts the East Warden's and a refused enemy's label
    // boxes sit wholly inside that window's viewport.
    for (const view of [
      { width: 1440, height: 900 },
      { width: 683, height: 325 },
      { width: 400, height: 844 },
    ]) {
      await page.setViewportSize(view);
      const parityTile = findFloor3ParitySeed(view);
      const paritySave: GameState = {
        ...initial,
        mapId: 'floor3',
        tile: parityTile,
        player: PLAN_FLOOR3,
      };
      await seedSave(page, paritySave);
      const entry = await capture(page, testInfo, entries, {
        name: `floor3-parity-${view.width}x${view.height}.png`,
        hero: PLAN_FLOOR3,
        mapId: 'floor3',
        tile: parityTile,
        save: paritySave,
        targetId: 'floor3-east-warden',
        note: 'plan Floor 3 hero: `! 56` in red on the East Warden, `✕` on the refused enemies',
      });
      expect(
        entry.enemies.some(
          (enemy) => enemy.tone === 'refused' && enemy.visible,
        ),
        'a refused enemy label on screen',
      ).toBe(true);
      expect(
        entry.enemies.some(
          (enemy) =>
            enemy.id === 'floor3-east-warden' &&
            enemy.tone === 'risky' &&
            enemy.visible,
        ),
        'the East Warden reads risky on screen',
      ).toBe(true);
    }
    writeIndex(testInfo, 'parity', entries);
  });

  test('the numbers follow the hero (Floor 1 west sentry: 7)', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    // Pinned rolls for the story's fight, installed before any load.
    await fixRolls(page, 0);
    const entries: LabelIndexEntry[] = [];
    await page.setViewportSize({ width: 1440, height: 900 });
    // (11,15) is one tile east of the sentry (10,15); (5,12) one north of
    // the west cache (5,13); (16,12) in front of the village armorer.
    const sentrySide = { x: sentry.tile.x + 1, y: sentry.tile.y };
    const cacheSide = { x: 5, y: 12 };
    const floor1ToVillage = findEntityById('floor1-to-village');
    if (floor1ToVillage?.kind !== 'portal')
      throw new Error('floor1-to-village portal missing');
    const villageToFloor1 = findEntityById('village-to-floor1');
    if (villageToFloor1?.kind !== 'portal')
      throw new Error('village-to-floor1 portal missing');

    // Purchase: the vest drops the sentry from 7 to 4. The after shot is
    // the live scene walked back through the real village stair.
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
      hero: before.player,
      mapId: 'floor1',
      tile: sentrySide,
      save: before,
      targetId: sentry.id,
    });

    const village = await walkLive(page, before, floor1ToVillage.tile);
    expect(village.mapId).toBe('village');
    await walkLive(page, village, { x: 16, y: 12 });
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
    expect(bought.itemIds).toContain('leather-vest');
    expect(labelOf(bought.player, sentry)).toEqual({ text: '4', tone: 'safe' });
    const backOnFloor1 = await walkLive(page, bought, villageToFloor1.tile);
    expect(backOnFloor1.mapId).toBe('floor1');
    const walkedBack = await walkLive(page, backOnFloor1, sentrySide);
    expect(walkedBack.player.defense).toBe(heroWithVest.defense);
    await capture(page, testInfo, entries, {
      name: 'follow-2-after-vest.png',
      hero: walkedBack.player,
      mapId: 'floor1',
      tile: sentrySide,
      save: walkedBack,
      targetId: sentry.id,
      note: 'walked back from the village purchase through the real stair; the sentry now reads 4',
    });

    // Chest: the west cache (+1 DEF) drops the sentry from 4 to 2, on the
    // live scene — the bump and its capture share one page.
    const chestSave: GameState = {
      ...bought,
      mapId: 'floor1',
      tile: cacheSide,
    };
    await seedSave(page, chestSave);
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
    await capture(page, testInfo, entries, {
      name: 'follow-3-after-chest.png',
      hero: afterChest.player,
      mapId: 'floor1',
      tile: cacheSide,
      save: afterChest,
      targetId: sentry.id,
      note: 'same page as the bump; the sentry now reads 2',
    });

    // Fight: HP only, so the surviving den mite on screen flips once the
    // pinned fight drops the hero to 1 HP.
    const fight = FIGHT_FLIP;
    const flipEnemy = fight.flip;
    const fightSave: GameState = {
      ...initial,
      mapId: fight.mapId,
      tile: fight.seed,
      player: fight.pre,
    };
    await seedSave(page, fightSave);
    expect(labelOf(fight.pre, flipEnemy)).toEqual(FLIP.before);
    const flipOnScreen = projectedLabels(
      { width: 1440, height: 900 },
      fight.seed,
      fightSave,
    ).find((enemy) => enemy.id === fight.flip.id);
    expect(
      flipOnScreen?.visible,
      'flip enemy label inside the viewport before the fight',
    ).toBe(true);
    await capture(page, testInfo, entries, {
      name: 'follow-4-before-fight.png',
      hero: fight.pre,
      mapId: fight.mapId,
      tile: fight.seed,
      save: fightSave,
      targetId: fight.flip.id,
      note: 'floor1-den-mite-2 reads 10 (safe) before the fight on floor1-den-mite-1',
    });

    await press(page, KEYS[fight.bump]);
    await expect(page.getByTestId('combat-prompt')).toBeVisible();
    await page.keyboard.press('Enter');
    const battle = page.getByTestId('battle');
    await expect(battle).toBeVisible();
    // Mid-replay the scene still shows the pre-fight map, so the same
    // projection lists every on-screen enemy — with no label expected.
    // No DOM read can be atomic with the visual capture, so the entry
    // claims no point-in-time HP: it names the stats the replay started
    // from and leaves the HP at the capture unknown.
    let midFightShot: string | undefined;
    if (CAPTURE_ARTIFACTS) {
      const midFight = testInfo.outputPath('follow-5-mid-fight.png');
      await page.screenshot({ path: midFight });
      midFightShot = path.basename(midFight);
    }
    entries.push({
      ...(midFightShot ? { screenshot: midFightShot } : {}),
      window: '1440x900',
      heroBeforeFight: fight.pre,
      hpAtShot: null,
      mapId: fight.mapId,
      tile: fight.seed,
      enemies: projectedLabels(
        { width: 1440, height: 900 },
        fight.seed,
        fightSave,
        { noLabels: true },
      ),
      note: 'replay in progress; no labels expected; HP ticking from heroBeforeFight.hp',
    });
    await expect(battle).toBeHidden();
    await expect(page.getByTestId('effect')).toHaveAttribute(
      'data-effect',
      'enemyDefeated',
    );
    // The replay has ended: the capture of the restored labels happens
    // now, before any key press can trigger another redraw, with only
    // passive reads between the battle's end and the capture.
    const afterFight = (await savedGame(page)) as GameState;
    expect(afterFight.player.hp).toBe(1);
    expect(afterFight.defeatedEnemyIds).toContain(fight.foe.id);
    expect(afterFight.tile).toEqual(fight.seed);
    expect(labelOf(afterFight.player, flipEnemy)).toEqual(FLIP.after);
    await capture(page, testInfo, entries, {
      name: 'follow-6-after-fight.png',
      hero: afterFight.player,
      mapId: fight.mapId,
      tile: fight.seed,
      save: afterFight,
      targetId: fight.flip.id,
      note: 'same page as the fight; floor1-den-mite-2 now reads ✕ (refused)',
    });

    writeIndex(testInfo, 'follow', entries);
  });
});
