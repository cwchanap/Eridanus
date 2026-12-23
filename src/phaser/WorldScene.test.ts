// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { createInitialGameState } from '../game/state';
import type { SessionState } from '../game/types';
import { TILE_SIZE, resolvePlayerAsset } from './assets';
import { WorldScene } from './WorldScene';

// Phaser needs a real canvas, so the scene draws on stand-ins that only
// remember what each image shows and where.
vi.mock('phaser', () => ({
  default: { Scene: class {}, Scale: { Events: { RESIZE: 'resize' } } },
}));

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
}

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
  const images: FakeImage[] = [];
  Object.assign(scene, {
    time: { now: 0 },
    scale: { on: vi.fn() },
    children: { removeAll: vi.fn(), bringToTop: vi.fn() },
    cameras: {
      main: { width: 800, height: 600, setZoom: vi.fn(), centerOn: vi.fn() },
    },
    add: {
      graphics: () => ({ fillStyle: vi.fn(), fillRect: vi.fn() }),
      image: (x: number, y: number, key: string) => {
        const image = new FakeImage(x, y, key);
        images.push(image);
        return image;
      },
    },
  });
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
