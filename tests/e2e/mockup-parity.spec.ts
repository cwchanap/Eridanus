import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page, type TestInfo } from '@playwright/test';

import {
  MAPS,
  findEntityById,
  getActiveEntities,
  isLayoutFloor,
  isTileBlockedByEntity,
} from '../../src/game/content';
import { previewCombat } from '../../src/game/combat';
import { createInitialGameState } from '../../src/game/state';
import type {
  EnemyEntity,
  GameState,
  MapId,
  PlayerStats,
  Tile,
} from '../../src/game/types';
import { TILE_SIZE } from '../../src/phaser/assets';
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
  fightLabel,
  fitFightLabel,
  type FightLabel,
} from '../../src/phaser/labels';

const found = findEntityById('floor5-core-guardian');
if (found?.kind !== 'enemy') throw new Error('floor5-core-guardian missing');
const guardian = found;
const wardenFound = findEntityById('floor3-east-warden');
if (wardenFound?.kind !== 'enemy') {
  throw new Error('floor3-east-warden missing');
}
const warden = wardenFound;

const initial = createInitialGameState();
// The plan's Floor 3 hero, as the desktop mockup's HUD reads it.
const PLAN_FLOOR3: PlayerStats = {
  hp: 62,
  attack: 16,
  defense: 13,
  agility: 5,
  gold: 49,
};
// The plan's Core Guardian reading, as the risk mockup's HUD reads it.
const GUARDIAN_HEADLINE: PlayerStats = {
  hp: 139,
  attack: 37,
  defense: 35,
  agility: 5,
  gold: 153,
};
// The refusal mockups' purse ("you have 12"): too poor for the smith's 30
// and the trader's 50.
const POOR: PlayerStats = { ...initial.player, gold: 12 };

// One tile west of the Core Guardian, as the mockup stands the hero.
const guardianWest: Tile = { x: guardian.tile.x - 1, y: guardian.tile.y };

// --- Pure projection: which labels the scene would draw inside a window --

type Rect = { x: number; y: number; width: number; height: number };
type ProjectedEnemy = {
  id: string;
  label: FightLabel;
  rect: Rect;
  visible: boolean;
};

// Whether two rectangles overlap at all. A hidden panel reads as a 0x0
// rect, which nothing overlaps.
const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width &&
  a.x + a.width > b.x &&
  a.y < b.y + b.height &&
  a.y + a.height > b.y;

// A rough width in em, enough to choose where to stand; the captures
// re-project with the browser's own measurements before they assert.
const roughEm = (text: string): number => 0.62 * text.length;

function projectLabels(
  view: Size,
  heroTile: Tile,
  save: GameState,
  emOf: (text: string) => number,
  panels: Rect[],
): ProjectedEnemy[] {
  const strip = logStrip(view.width);
  const top = hudTop(view.width, view.height);
  const zoom = followZoom(view, top, strip);
  const centre = cameraCentre(top, strip, zoom, {
    x: (heroTile.x + 0.5) * TILE_SIZE,
    y: (heroTile.y + 0.5) * TILE_SIZE,
  } satisfies Point);
  const toCss = (world: Point) => toScreen(view, centre, zoom, world);
  const side = TILE_SIZE * zoom;
  const insideViewport = (rect: Rect): boolean =>
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.width <= view.width &&
    rect.y + rect.height <= view.height;
  const projected: ProjectedEnemy[] = [];
  for (const entity of getActiveEntities(save)) {
    if (entity.kind !== 'enemy') continue;
    const tile = entity.tile;
    const topLeft = toCss({ x: tile.x * TILE_SIZE, y: tile.y * TILE_SIZE });
    const tileRect = { x: topLeft.x, y: topLeft.y, width: side, height: side };
    const onScreen =
      tileRect.x < view.width &&
      tileRect.x + side > 0 &&
      tileRect.y < view.height &&
      tileRect.y + side > 0;
    if (!onScreen) continue;
    const label = fightLabel(previewCombat(save.player, entity.stats));
    const fitted = fitFightLabel(label, zoom, 1, emOf);
    // The box the scene draws: fitFightLabel's own width, the mockups'
    // minimum included, so the visibility test matches what is drawn.
    const width = fitted.width;
    const height = fitted.fontSize + 2 * fitted.padY;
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
    projected.push({
      id: entity.id,
      label,
      rect: labelRect,
      visible:
        insideViewport(labelRect) &&
        !panels.some((panel) => overlaps(labelRect, panel)),
    });
  }
  return projected;
}

// The HUD panels that can cover a label: hero card, location banner,
// quest tracker, message log and the how-to-play panel. Read live from
// the page, so the seed search excludes exactly what is really drawn
// over the map (a hidden panel reads as a 0x0 rect, which nothing
// overlaps).
function panelRects(page: Page): Promise<Rect[]> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.hud-left, .location, .quest, .log, .how-to-play',
      ),
    ].map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }),
  );
}

// A free Floor 3 tile whose East Warden label sits wholly inside `view`
// and clear of every HUD panel, with at least two other labelled enemies
// clear beside it — among those, the tile that exposes the most labelled
// enemies. The camera recentres on the hero and the zoom differs per
// window, so each window searches its own tile.
async function findFloor3ParitySeed(page: Page, view: Size): Promise<Tile> {
  await page.goto('/');
  await page.locator('.hud-left').waitFor({ state: 'visible' });
  const panels = await panelRects(page);
  const state: GameState = { ...initial, mapId: 'floor3', player: PLAN_FLOOR3 };
  let best: { tile: Tile; count: number } | null = null;
  for (let y = 0; y < MAPS.floor3.layout.length; y++) {
    for (let x = 0; x < MAPS.floor3.layout[y]!.length; x++) {
      const tile = { x, y };
      if (!isLayoutFloor('floor3', tile)) continue;
      if (isTileBlockedByEntity(state, tile)) continue;
      const clear = projectLabels(view, tile, state, roughEm, panels).filter(
        (enemy) => enemy.visible,
      );
      if (!clear.some((enemy) => enemy.id === warden.id)) continue;
      if (clear.length < 3) continue;
      if (!best || clear.length > best.count) {
        best = { tile, count: clear.length };
      }
    }
  }
  if (!best) {
    throw new Error(
      `no Floor 3 tile shows the East Warden clear of the panels at ${view.width}x${view.height}`,
    );
  }
  return best.tile;
}

// --- Page helpers ---------------------------------------------------------

// Measure each text's width in em with the same canvas probe WorldScene
// sizes labels from, so the projection matches what is really drawn.
async function textEmProbe(
  page: Page,
  texts: string[],
): Promise<(text: string) => number> {
  const pairs = await page.evaluate(async (labels) => {
    await document.fonts.ready;
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = 'bold 100px system-ui, -apple-system, "Segoe UI", sans-serif';
    return labels.map((text): [string, number] => [
      text,
      ctx.measureText(text).width / 100,
    ]);
  }, texts);
  const ems = new Map(pairs);
  return (text) => ems.get(text) ?? roughEm(text);
}

// Boot with a hand-written save and the mockups' locale through the same
// localStorage keys a real run uses.
async function seed(page: Page, save: GameState): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ([json]) => {
      localStorage.setItem('eridanus.locale', 'en');
      localStorage.setItem('eridanus.save', json);
    },
    [JSON.stringify(save)] as const,
  );
  await page.reload();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    save.mapId,
  );
}

const press = async (
  page: Page,
  key: 'ArrowDown' | 'ArrowRight',
): Promise<void> => page.keyboard.press(key, { delay: 50 });

// Wait for the scene to settle after a seed or a bump.
async function settle(page: Page): Promise<void> {
  await page.locator('#game canvas').waitFor({ state: 'visible' });
  await page.waitForTimeout(300);
}

// Shoot only what has settled: 250 ms past the prompt cards' 180 ms
// entrance animation, and `animations: 'disabled'` so no card is caught
// mid-step in any capture.
async function snap(page: Page, path: string): Promise<void> {
  await page.waitForTimeout(250);
  await page.screenshot({ path, animations: 'disabled' });
}

// --- The index ------------------------------------------------------------

type ParityEntry = {
  screenshot: string;
  mockup: string;
  window: string;
  deviceScaleFactor: number;
  mapId: MapId;
  tile: Tile;
  hero: { hp: number; attack: number; defense: number; agility: number };
  gold: number;
  state:
    | 'map-labels'
    | 'combat-prompt'
    | 'purchase-prompt-refused'
    | 'trade-prompt-refused';
  locale: 'en';
};

// One manifest per capture, named after it: every test's output dir is
// packaged together, so a shared name would overwrite its siblings.
function writeIndex(testInfo: TestInfo, entries: ParityEntry[]): void {
  fs.writeFileSync(
    testInfo.outputPath(entries[0]!.screenshot.replace(/\.png$/, '.json')),
    JSON.stringify(entries, null, 2),
  );
}

function entryOf(
  testInfo: TestInfo,
  name: string,
  mockup: string,
  view: Size,
  deviceScaleFactor: number,
  save: GameState,
  state: ParityEntry['state'],
): ParityEntry {
  return {
    screenshot: path.basename(testInfo.outputPath(name)),
    mockup,
    window: `${view.width}x${view.height}`,
    deviceScaleFactor,
    mapId: save.mapId,
    tile: save.tile,
    hero: {
      hp: save.player.hp,
      attack: save.player.attack,
      defense: save.player.defense,
      agility: save.player.agility,
    },
    gold: save.player.gold,
    state,
    locale: 'en',
  };
}

// --- The captures ---------------------------------------------------------

// One map capture: seed, wait for the scene, confirm the East Warden's
// label really sits inside the viewport and clear of the HUD panels
// (projected with the browser's own text widths and the panels' own
// rectangles), then screenshot and index. Returns the projection so a
// test can pin more geometry.
async function captureMap(
  page: Page,
  testInfo: TestInfo,
  entries: ParityEntry[],
  opts: {
    name: string;
    mockup: string;
    save: GameState;
    view: Size;
    deviceScaleFactor: number;
  },
): Promise<ProjectedEnemy[]> {
  await seed(page, opts.save);
  await settle(page);
  const panels = await panelRects(page);
  const texts = [
    ...new Set(
      getActiveEntities(opts.save)
        .filter((entity): entity is EnemyEntity => entity.kind === 'enemy')
        .map(
          (entity) =>
            fightLabel(previewCombat(opts.save.player, entity.stats)).text,
        ),
    ),
  ];
  const enemies = projectLabels(
    opts.view,
    opts.save.tile,
    opts.save,
    await textEmProbe(page, texts),
    panels,
  );
  expect(
    enemies.find((enemy) => enemy.id === warden.id)?.visible,
    `${warden.id} label inside the viewport, clear of the panels`,
  ).toBe(true);
  await snap(page, testInfo.outputPath(opts.name));
  entries.push(
    entryOf(
      testInfo,
      opts.name,
      opts.mockup,
      opts.view,
      opts.deviceScaleFactor,
      opts.save,
      'map-labels',
    ),
  );
  return enemies;
}

// One combat-prompt capture: bump the Core Guardian from its west.
async function captureFight(
  page: Page,
  testInfo: TestInfo,
  entries: ParityEntry[],
  opts: { name: string; mockup: string; view: Size; deviceScaleFactor: number },
): Promise<void> {
  const save: GameState = {
    ...initial,
    mapId: 'floor5',
    tile: guardianWest,
    player: GUARDIAN_HEADLINE,
  };
  await seed(page, save);
  await settle(page);
  await press(page, 'ArrowRight');
  await expect(page.getByTestId('combat-prompt')).toBeVisible();
  await expect(page.getByTestId('combat-loss-chance')).toHaveAttribute(
    'data-loss-chance',
    '38',
  );
  await snap(page, testInfo.outputPath(opts.name));
  entries.push(
    entryOf(
      testInfo,
      opts.name,
      opts.mockup,
      opts.view,
      opts.deviceScaleFactor,
      save,
      'combat-prompt',
    ),
  );
}

// The smith's refusal: open the prompt for the first ware, refuse the buy.
async function captureShop(
  page: Page,
  testInfo: TestInfo,
  entries: ParityEntry[],
  opts: { name: string; mockup: string; view: Size },
): Promise<void> {
  const save: GameState = {
    ...initial,
    tile: { x: 11, y: 12 },
    player: POOR,
  };
  await seed(page, save);
  await settle(page);
  await press(page, 'ArrowDown');
  await expect(page.getByTestId('purchase-prompt')).toBeVisible();
  await expect(page.getByTestId('purchase-price')).toBeVisible();
  await page
    .locator('[data-testid="purchase-prompt"] [data-action="confirm"]')
    .click();
  const refusal = page.getByTestId('blocked-reason');
  await expect(refusal).toHaveAttribute('data-reason', 'not-enough-gold');
  await snap(page, testInfo.outputPath(opts.name));
  entries.push(
    entryOf(
      testInfo,
      opts.name,
      opts.mockup,
      opts.view,
      1,
      save,
      'purchase-prompt-refused',
    ),
  );
}

// The trader's refusal: open the stall at its opening price, refuse the
// first offer.
async function captureTrader(
  page: Page,
  testInfo: TestInfo,
  entries: ParityEntry[],
  opts: { name: string; mockup: string; view: Size; deviceScaleFactor: number },
): Promise<void> {
  const save: GameState = {
    ...initial,
    tile: { x: 9, y: 12 },
    player: POOR,
  };
  await seed(page, save);
  await settle(page);
  await press(page, 'ArrowDown');
  await expect(page.getByTestId('trade-prompt')).toBeVisible();
  await expect(page.getByTestId('trade-price')).toHaveAttribute(
    'data-price',
    '50',
  );
  await page.keyboard.press('1');
  const refusal = page.getByTestId('blocked-reason');
  await expect(refusal).toHaveAttribute('data-reason', 'not-enough-gold');
  await snap(page, testInfo.outputPath(opts.name));
  entries.push(
    entryOf(
      testInfo,
      opts.name,
      opts.mockup,
      opts.view,
      opts.deviceScaleFactor,
      save,
      'trade-prompt-refused',
    ),
  );
}

// The desktop mockups are 1440x901 CSS at DPR 2 (2880x1802 PNGs).
test.describe('counterparts at 1440x901, deviceScaleFactor 2', () => {
  test.use({ viewport: { width: 1440, height: 901 }, deviceScaleFactor: 2 });

  test('map labels: counterpart of 2-costs.png', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const entries: ParityEntry[] = [];
    // (13,9) is the mockup's own tile — the hero stands on the prowler's
    // row, one above the gallery row — and it puts the mockup's enemy set
    // on screen: `! 56` on the East Warden, `13 5 5` right of the hero,
    // `13 12 5 5 13` on the row below, two refused ✕ at the top left.
    const tile = { x: 13, y: 9 };
    const enemies = await captureMap(page, testInfo, entries, {
      name: 'parity-map-1440x901@2x.png',
      mockup: '2-costs.png',
      save: { ...initial, mapId: 'floor3', tile, player: PLAN_FLOOR3 },
      view: { width: 1440, height: 901 },
      deviceScaleFactor: 2,
    });
    // The mockup's two cost-label rows end at CSS y 465.5 and 657.5; the
    // capture's must land within a couple of pixels of both (the labels'
    // bottoms sit on their tiles' bottom edges, so the projection is
    // exact and carries no text measurement). The refused ✕ marks stand
    // apart from those rows, so they don't count here.
    const rows = [
      ...new Set(
        enemies
          .filter((enemy) => enemy.visible && enemy.label.tone !== 'refused')
          .map((enemy) => enemy.rect.y + enemy.rect.height),
      ),
    ].sort((a, b) => a - b);
    expect(rows).toHaveLength(2);
    expect(Math.abs(rows[0]! - 465.5)).toBeLessThanOrEqual(3);
    expect(Math.abs(rows[1]! - 657.5)).toBeLessThanOrEqual(3);
    writeIndex(testInfo, entries);
  });

  test('combat prompt: counterpart of 3-risk.png', async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000);
    const entries: ParityEntry[] = [];
    await captureFight(page, testInfo, entries, {
      name: 'parity-fight-1440x901@2x.png',
      mockup: '3-risk.png',
      view: { width: 1440, height: 901 },
      deviceScaleFactor: 2,
    });
    writeIndex(testInfo, entries);
  });
});

test.describe('counterparts at 400x844', () => {
  test.use({ viewport: { width: 400, height: 844 } });

  test('map labels: counterpart of frame 0', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const entries: ParityEntry[] = [];
    const tile = await findFloor3ParitySeed(page, { width: 400, height: 844 });
    await captureMap(page, testInfo, entries, {
      name: 'parity-map-400x844.png',
      mockup: 'hpa-895-small-windows-and-refusals.png frame 0',
      save: { ...initial, mapId: 'floor3', tile, player: PLAN_FLOOR3 },
      view: { width: 400, height: 844 },
      deviceScaleFactor: 1,
    });
    writeIndex(testInfo, entries);
  });

  test('combat prompt: counterpart of frame 2', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const entries: ParityEntry[] = [];
    await captureFight(page, testInfo, entries, {
      name: 'parity-fight-400x844.png',
      mockup: 'hpa-895-small-windows-and-refusals.png frame 2',
      view: { width: 400, height: 844 },
      deviceScaleFactor: 1,
    });
    writeIndex(testInfo, entries);
  });

  test('shop refusal: counterpart of frame 4', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const entries: ParityEntry[] = [];
    await captureShop(page, testInfo, entries, {
      name: 'parity-shop-400x844.png',
      mockup: 'hpa-895-small-windows-and-refusals.png frame 4',
      view: { width: 400, height: 844 },
    });
    writeIndex(testInfo, entries);
  });

  test('trader refusal: counterpart of frame 5', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const entries: ParityEntry[] = [];
    await captureTrader(page, testInfo, entries, {
      name: 'parity-trader-400x844.png',
      mockup: 'hpa-895-small-windows-and-refusals.png frame 5',
      view: { width: 400, height: 844 },
      deviceScaleFactor: 1,
    });
    writeIndex(testInfo, entries);
  });
});

test.describe('counterparts at 683x325', () => {
  test.use({ viewport: { width: 683, height: 325 } });

  test('map labels: counterpart of frame 1', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const entries: ParityEntry[] = [];
    const tile = await findFloor3ParitySeed(page, { width: 683, height: 325 });
    await captureMap(page, testInfo, entries, {
      name: 'parity-map-683x325.png',
      mockup: 'hpa-895-small-windows-and-refusals.png frame 1',
      save: { ...initial, mapId: 'floor3', tile, player: PLAN_FLOOR3 },
      view: { width: 683, height: 325 },
      deviceScaleFactor: 1,
    });
    writeIndex(testInfo, entries);
  });

  test('combat prompt: counterpart of frame 3', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const entries: ParityEntry[] = [];
    await captureFight(page, testInfo, entries, {
      name: 'parity-fight-683x325.png',
      mockup: 'hpa-895-small-windows-and-refusals.png frame 3',
      view: { width: 683, height: 325 },
      deviceScaleFactor: 1,
    });
    writeIndex(testInfo, entries);
  });

  test('trader refusal: counterpart of frame 6', async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const entries: ParityEntry[] = [];
    await captureTrader(page, testInfo, entries, {
      name: 'parity-trader-683x325.png',
      mockup: 'hpa-895-small-windows-and-refusals.png frame 6',
      view: { width: 683, height: 325 },
      deviceScaleFactor: 1,
    });
    writeIndex(testInfo, entries);
  });
});
