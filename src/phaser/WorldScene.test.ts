// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { previewCombat } from '../game/combat';
import { getActiveEntities } from '../game/content';
import { createInitialGameState } from '../game/state';
import type { EnemyEntity, SessionState } from '../game/types';
import { TILE_SIZE, resolvePlayerAsset } from './assets';
import { LABEL_FONT_FAMILY, fightLabel } from './labels';
import { WorldScene, type Strike } from './WorldScene';

// Phaser needs a real canvas, so the scene draws on stand-ins that only
// remember what each image shows and where.
vi.mock('phaser', () => ({
  default: { Scene: class {}, Scale: { Events: { RESIZE: 'resize' } } },
}));

// The real forecast, with its calls counted.
vi.mock('../game/combat', { spy: true });

class FakeImage {
  constructor(
    public x: number,
    public y: number,
    public key: string,
  ) {}
  setTexture(key: string): this {
    this.key = key;
    return this;
  }
  setPosition(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }
  setOrigin = () => this;
  setScale = () => this;
  setDisplaySize = () => this;
  setTint = () => this;
  setTintMode = () => this;
  clearTint = () => this;
  setAlpha = () => this;
}

class FakeText {
  readonly createdY: number;
  height = 20;
  constructor(
    public x: number,
    public y: number,
    public text: string,
    public style: { fontFamily?: string },
  ) {
    this.createdY = y;
  }
  setOrigin = () => this;
  setScale = () => this;
  setPosition = () => this;
  setAlpha = () => this;
}

class FakeGraphics {
  readonly roundedRects: number[][] = [];
  fillStyle(): this {
    return this;
  }
  fillRect(): this {
    return this;
  }
  fillRoundedRect(...args: number[]): this {
    this.roundedRects.push(args);
    return this;
  }
}

const stubScene = (scene: WorldScene) => {
  const images: FakeImage[] = [];
  const texts: FakeText[] = [];
  const graphics: FakeGraphics[] = [];
  Object.assign(scene, {
    time: { now: 0 },
    scale: { on: vi.fn() },
    children: { removeAll: vi.fn(), bringToTop: vi.fn() },
    cameras: {
      main: { width: 800, height: 600, setZoom: vi.fn(), centerOn: vi.fn() },
    },
    add: {
      graphics: () => {
        const box = new FakeGraphics();
        graphics.push(box);
        return box;
      },
      image: (x: number, y: number, key: string) => {
        const image = new FakeImage(x, y, key);
        images.push(image);
        return image;
      },
      rectangle: () => ({ setStrokeStyle: vi.fn() }),
      text: (
        x: number,
        y: number,
        value: string,
        style: { fontFamily?: string },
      ) => {
        const text = new FakeText(x, y, value, style);
        texts.push(text);
        return text;
      },
    },
  });
  return { images, texts, graphics };
};

it('starts a new run standing south at the start, one step from the old hero', () => {
  const start = createInitialGameState();
  const west = { ...start.tile, x: start.tile.x - 1 };
  let session: SessionState = { game: start, pending: null };
  const scene = new WorldScene({
    getSession: () => session,
    hasMessage: () => false,
    onInput: () => {
      session = { game: { ...start, tile: west }, pending: null };
      scene.refresh();
    },
    onMenu: vi.fn(),
    getStrike: () => null,
  });
  const { images } = stubScene(scene);
  // The hero is drawn last. Sprites may be mid-hop, so only x tells a slide.
  const hero = () => {
    const { x, key } = images.at(-1)!;
    return { x: x / TILE_SIZE - 0.5, key };
  };
  const fresh = { x: start.tile.x, key: resolvePlayerAsset('south') };

  scene.create();
  expect(hero()).toEqual(fresh);

  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
  scene.update(1000);
  expect(hero()).toEqual({ x: west.x, key: resolvePlayerAsset('west') });

  session = { game: start, pending: null };
  scene.startOver();
  expect(hero()).toEqual(fresh);
});

it('draws a fight-cost label at every living enemy’s tile', () => {
  const state = {
    ...createInitialGameState(),
    mapId: 'floor1' as const,
    tile: { x: 12, y: 15 },
  };
  const scene = new WorldScene({
    getSession: () => ({ game: state, pending: null }),
    hasMessage: () => false,
    onInput: vi.fn(),
    onMenu: vi.fn(),
    getStrike: () => null,
  });
  const { texts, graphics } = stubScene(scene);

  scene.create();

  const enemies = getActiveEntities(state).filter(
    (entity): entity is EnemyEntity => entity.kind === 'enemy',
  );
  const labels = texts.filter(
    (text) => text.style.fontFamily === LABEL_FONT_FAMILY,
  );
  expect(labels).toHaveLength(enemies.length);
  expect(graphics.flatMap((box) => box.roundedRects)).toHaveLength(
    enemies.length,
  );
  for (const enemy of enemies) {
    const centre = (enemy.tile.x + 0.5) * TILE_SIZE;
    const bottom = (enemy.tile.y + 1) * TILE_SIZE;
    const label = labels.find(
      (text) => text.x === centre && text.createdY === bottom,
    );
    expect(label?.text, enemy.id).toBe(
      fightLabel(previewCombat(state.player, enemy.stats)).text,
    );
    expect(label?.y ?? bottom, enemy.id).toBeLessThan(bottom);
  }
});

it('forecasts each kind of enemy once, until the hero changes', () => {
  const start = {
    ...createInitialGameState(),
    mapId: 'floor1' as const,
    tile: { x: 12, y: 15 },
  };
  let state = start;
  const scene = new WorldScene({
    getSession: () => ({ game: state, pending: null }),
    hasMessage: () => false,
    onInput: vi.fn(),
    onMenu: vi.fn(),
    getStrike: () => null,
  });
  const { texts } = stubScene(scene);
  const labels = () =>
    texts
      .splice(0)
      .filter((text) => text.style.fontFamily === LABEL_FONT_FAMILY)
      .map((text) => text.text);
  const enemies = getActiveEntities(start).filter(
    (entity): entity is EnemyEntity => entity.kind === 'enemy',
  );
  const kinds = new Set(enemies.map((enemy) => JSON.stringify(enemy.stats)));
  expect(kinds.size).toBeLessThan(enemies.length);

  vi.mocked(previewCombat).mockClear();
  scene.create();
  const before = labels();
  expect(previewCombat).toHaveBeenCalledTimes(kinds.size);

  state = { ...start, tile: { x: 13, y: 15 } };
  scene.refresh();
  expect(previewCombat).toHaveBeenCalledTimes(kinds.size);
  expect(labels()).toEqual(before);

  const player = { ...start.player, attack: start.player.attack + 5 };
  state = { ...state, player };
  scene.refresh();
  expect(previewCombat).toHaveBeenCalledTimes(2 * kinds.size);
  const after = labels();
  expect(after).not.toEqual(before);
  expect(after).toEqual(
    enemies.map((enemy) => fightLabel(previewCombat(player, enemy.stats)).text),
  );
});

it('hides fight-cost labels while a fight plays', () => {
  const state = {
    ...createInitialGameState(),
    mapId: 'floor1' as const,
    tile: { x: 12, y: 15 },
  };
  const strike: Strike = {
    enemyId: 'floor1-west-sentry',
    blow: { by: 'hero', hit: true, damage: 8, heroHp: 30, enemyHp: 14 },
    index: 0,
    ms: 600,
    last: false,
    miss: 'Miss',
  };
  const scene = new WorldScene({
    getSession: () => ({ game: state, pending: null }),
    hasMessage: () => false,
    onInput: vi.fn(),
    onMenu: vi.fn(),
    getStrike: () => strike,
  });
  const { texts, graphics } = stubScene(scene);

  scene.create();

  expect(
    texts.filter((text) => text.style.fontFamily === LABEL_FONT_FAMILY),
  ).toHaveLength(0);
  expect(graphics.some((box) => box.roundedRects.length > 0)).toBe(false);
  expect(texts.some((text) => text.text === '-8')).toBe(true);
});

it('answers an open prompt only on a fresh press', () => {
  const state = createInitialGameState();
  const pending = {
    kind: 'purchase',
    shopId: 'village-weapon-shop',
    ware: {
      itemId: 'iron-sword',
      price: 30,
      slot: 'weapon',
      stat: 'attack',
      amount: 2,
    },
  } as const;
  const onInput = vi.fn();
  const scene = new WorldScene({
    getSession: () => ({ game: state, pending }),
    hasMessage: () => false,
    onInput,
    onMenu: vi.fn(),
    getStrike: () => null,
  });
  stubScene(scene);

  scene.create();

  // A held key's repeats must not answer the prompt: the Enter that chose
  // a travel row is still held when the menu closes on its refusal. They
  // stay default-prevented all the same, so a focused button cannot fire
  // its own click.
  const press = (key: string, repeat: boolean) => {
    const event = new KeyboardEvent('keydown', {
      key,
      repeat,
      cancelable: true,
    });
    window.dispatchEvent(event);
    return event;
  };
  expect(press('Enter', true).defaultPrevented).toBe(true);
  expect(press('Escape', true).defaultPrevented).toBe(true);
  expect(onInput).not.toHaveBeenCalled();
  const fresh = press('Enter', false);
  expect(onInput).toHaveBeenCalledWith({ kind: 'confirm' });
  expect(fresh.defaultPrevented).toBe(true);
});
