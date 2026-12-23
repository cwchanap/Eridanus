// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildJournalView } from '../game/journal';
import { createInitialGameState } from '../game/state';
import { MESSAGES } from '../i18n/messages';
import {
  InteractionOverlay,
  showsMessage,
  type OverlayView,
} from './InteractionOverlay';

const m = MESSAGES.en;

describe('showsMessage', () => {
  it('is true for a message Enter/Escape can close', () => {
    expect(
      showsMessage({ kind: 'clue', clueId: 'floor1-route-mark' }, null, m),
    ).toBe(true);
    expect(showsMessage(null, 'latch-closed-front', m)).toBe(true);
  });

  it('is false while the box shows only the explore hint', () => {
    expect(showsMessage(null, null, m)).toBe(false);
    expect(showsMessage({ kind: 'moved' }, null, m)).toBe(false);
  });
});

describe('the menu', () => {
  const state = createInitialGameState();
  const idle: OverlayView = {
    state,
    locale: 'en',
    pending: null,
    effect: null,
    blocked: null,
    journal: buildJournalView(state),
    battle: null,
  };
  const fighting: OverlayView = {
    ...idle,
    battle: {
      enemyId: 'floor1-west-sentry',
      blow: { by: 'hero', hit: true, damage: 1, heroHp: 30, enemyHp: 5 },
      enemyHp: 5,
    },
  };

  // Ends the battle, as main.ts does on a cancel mid-fight.
  const onCancel = vi.fn(() => overlay.render(idle));
  const onNewGame = vi.fn(() => overlay.render(idle));
  const root = document.body.appendChild(document.createElement('div'));
  const overlay = new InteractionOverlay(
    root,
    vi.fn(),
    onCancel,
    vi.fn(),
    { muted: false, toggleMuted: vi.fn() },
    vi.fn(),
    onNewGame,
  );

  const action = (name: string): HTMLElement => {
    const button = root.querySelector<HTMLElement>(`[data-action="${name}"]`);
    if (!button) throw new Error(`no ${name} button`);
    return button;
  };
  const pointerDown = (init: PointerEventInit) =>
    new PointerEvent('pointerdown', { cancelable: true, ...init });
  const key = (name: string) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
  const isOpen = () =>
    root.querySelector<HTMLElement>('[data-testid="menu"]')?.dataset.open ===
    'true';
  const isAsking = () =>
    root.querySelector('[data-testid="new-game-prompt"]') !== null;
  const shownTab = () =>
    root.querySelector<HTMLElement>('[data-panel]:not([hidden])')?.dataset
      .panel;

  beforeEach(() => {
    overlay.render(idle);
    // Every test starts closed, on the hero tab.
    if (!isOpen()) action('open-menu').click();
    root
      .querySelector<HTMLElement>('[data-action="menu-tab"][data-tab="hero"]')
      ?.click();
    action('close-menu').click();
    vi.clearAllMocks();
  });

  it('closes on Keep playing or Escape without starting over', () => {
    for (const answer of [
      () => action('keep-playing').click(),
      () => key('Escape'),
    ]) {
      action('open-menu').click();
      action('new-game').click();
      expect(isAsking()).toBe(true);
      expect(document.activeElement).toBe(action('keep-playing'));
      answer();
      expect(isOpen()).toBe(false);
      expect(isAsking()).toBe(false);
    }
    expect(onNewGame).not.toHaveBeenCalled();
  });

  it('drops the question for the tab picked', () => {
    action('open-menu').click();
    action('new-game').click();
    expect(shownTab()).toBeUndefined();
    expect(action('new-game').hasAttribute('disabled')).toBe(true);
    key('ArrowRight');
    expect(isAsking()).toBe(false);
    expect(action('new-game').hasAttribute('disabled')).toBe(false);
    expect(shownTab()).toBe('items');
  });

  it('starts over once, closed, back on the hero tab and scrolled up', () => {
    const left = () => root.querySelector('.hud-left')!;
    left().scrollTop = 40;
    action('open-menu').click();
    key('ArrowRight');
    action('new-game').click();
    expect(left().scrollTop).toBe(40);
    action('erase-run').click();
    expect(onNewGame).toHaveBeenCalledOnce();
    expect(isOpen()).toBe(false);
    expect(isAsking()).toBe(false);
    expect(shownTab()).toBe('hero');
    expect(left().scrollTop).toBe(0);
  });

  it('skips a playing fight as it opens, on a mouse press', () => {
    overlay.render(fighting);
    const press = pointerDown({ button: 0, pointerType: 'mouse' });
    action('open-menu').dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledOnce();
    expect(root.querySelector('[data-testid="battle"]')).toBeNull();
    expect(isOpen()).toBe(true);
  });

  it('acts as a finger lands, and cancels the click that would follow', () => {
    for (const name of ['open-menu', 'skip']) {
      overlay.render(fighting);
      onCancel.mockClear();
      // The touch's own pointerdown comes first and must not act as well.
      action(name).dispatchEvent(
        pointerDown({ button: 0, pointerType: 'touch' }),
      );
      expect(onCancel).not.toHaveBeenCalled();
      const touch = new Event('touchstart', { cancelable: true });
      action(name).dispatchEvent(touch);
      expect(touch.defaultPrevented).toBe(true);
      expect(onCancel).toHaveBeenCalledOnce();
      expect(isOpen()).toBe(name === 'open-menu');
      if (isOpen()) action('close-menu').click();
    }
  });

  it('ignores other mouse buttons', () => {
    overlay.render(fighting);
    action('open-menu').dispatchEvent(
      pointerDown({ button: 2, pointerType: 'mouse' }),
    );
    expect(isOpen()).toBe(false);
  });

  it('skips a fight from its own button too', () => {
    overlay.render(fighting);
    action('skip').click();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(isOpen()).toBe(false);
  });
});
