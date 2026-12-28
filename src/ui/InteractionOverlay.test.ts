// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findEntityById } from '../game/content';
import { buildJournalView } from '../game/journal';
import { createInitialGameState } from '../game/state';
import { MAIN_STAIRS } from '../game/travel';
import type {
  GameState,
  InputCommand,
  MapId,
  WinnableCombatPreview,
} from '../game/types';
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

  // Routes like main.ts: a cancel mid-fight ends the battle.
  const onInput = vi.fn((input: InputCommand) => {
    if (input.kind === 'cancel') overlay.render(idle);
  });
  const onNewGame = vi.fn(() => overlay.render(idle));
  const root = document.body.appendChild(document.createElement('div'));
  const overlay = new InteractionOverlay(
    root,
    onInput,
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
    expect(onInput).toHaveBeenCalledExactlyOnceWith({ kind: 'cancel' });
    expect(root.querySelector('[data-testid="battle"]')).toBeNull();
    expect(isOpen()).toBe(true);
  });

  it('acts as a finger lands, and cancels the click that would follow', () => {
    for (const name of ['open-menu', 'skip']) {
      overlay.render(fighting);
      onInput.mockClear();
      // The touch's own pointerdown comes first and must not act as well.
      action(name).dispatchEvent(
        pointerDown({ button: 0, pointerType: 'touch' }),
      );
      expect(onInput).not.toHaveBeenCalled();
      const touch = new Event('touchstart', { cancelable: true });
      action(name).dispatchEvent(touch);
      expect(touch.defaultPrevented).toBe(true);
      expect(onInput).toHaveBeenCalledExactlyOnceWith({ kind: 'cancel' });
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
    expect(onInput).toHaveBeenCalledExactlyOnceWith({ kind: 'cancel' });
    expect(isOpen()).toBe(false);
  });
});

describe('the fight prompt', () => {
  const base = createInitialGameState();
  // The spec's example: HP 139 facing a fight that costs ~122.
  const state = { ...base, player: { ...base.player, hp: 139 } };
  const preview = (lossChance: number): WinnableCombatPreview => ({
    winnable: true,
    hitsNeeded: 5,
    hpLoss: 122,
    heroHit: 1,
    enemyHit: 1,
    lossChance,
  });
  const root = document.body.appendChild(document.createElement('div'));
  const overlay = new InteractionOverlay(
    root,
    vi.fn(),
    { muted: false, toggleMuted: vi.fn() },
    vi.fn(),
    vi.fn(),
  );
  const render = (pending: OverlayView['pending']) => {
    overlay.render({
      state,
      locale: 'en',
      pending,
      effect: null,
      blocked: null,
      journal: buildJournalView(state),
      battle: null,
    });
  };
  const fight = (lossChance: number) =>
    ({
      kind: 'combat',
      enemyId: 'floor1-west-sentry',
      preview: preview(lossChance),
    }) as const;

  it('shows the chance to lose at the end of the cost line when it is real', () => {
    render(fight(0.377));
    const chance = root.querySelector('[data-testid="combat-loss-chance"]');
    expect(chance).not.toBeNull();
    expect(chance?.getAttribute('data-loss-chance')).toBe('38');
    expect(chance?.textContent).toBe('38% chance to lose');
    // It sits in the cost line, in place of the "leaves you at ~n" span.
    expect(chance?.closest('.encounter-cost')).not.toBeNull();
    expect(
      chance?.closest('.encounter-cost')?.querySelector('.encounter-after'),
    ).toBeNull();
  });

  it('keeps the "leaves you at" text when the chance is below the line', () => {
    render(fight(0.044));
    expect(root.querySelector('[data-testid="combat-loss-chance"]')).toBeNull();
    expect(
      root.querySelector('[data-testid="combat-prompt"]')?.textContent,
    ).toContain('leaves you at ~17');
  });

  it('shows a chance that rounds up to exactly five percent', () => {
    render(fight(0.045));
    const chance = root.querySelector('[data-testid="combat-loss-chance"]');
    expect(chance?.getAttribute('data-loss-chance')).toBe('5');
    expect(chance?.textContent).toBe('5% chance to lose');
  });

  it('marks the combat card and leaves the shop and trader cards alone', () => {
    render(fight(0.377));
    expect(
      root.querySelector('section.encounter')?.getAttribute('data-kind'),
    ).toBe('combat');
    render({
      kind: 'purchase',
      shopId: 'village-weapon-shop',
      ware: {
        itemId: 'iron-sword',
        price: 30,
        slot: 'weapon',
        stat: 'attack',
        amount: 2,
      },
    });
    expect(
      root
        .querySelector('[data-testid="purchase-prompt"]')
        ?.getAttribute('data-kind'),
    ).toBe('shop');
    render({ kind: 'trade', traderId: 'village-status-trader' });
    expect(
      root
        .querySelector('[data-testid="trade-prompt"]')
        ?.getAttribute('data-kind'),
    ).toBe('shop');
  });
});

describe('the gold refusal', () => {
  // Gold 0 is short of every price, so a refusal is the starting state.
  const state = createInitialGameState();
  const root = document.body.appendChild(document.createElement('div'));
  const overlay = new InteractionOverlay(
    root,
    vi.fn(),
    { muted: false, toggleMuted: vi.fn() },
    vi.fn(),
    vi.fn(),
  );
  const purchase = {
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
  const render = (
    pending: OverlayView['pending'],
    blocked: OverlayView['blocked'],
    viewState = state,
  ) => {
    overlay.render({
      state: viewState,
      locale: 'en',
      pending,
      effect: null,
      blocked,
      journal: buildJournalView(viewState),
      battle: null,
    });
  };

  it('sits on the purchase price line once, not below the card', () => {
    render(purchase, 'not-enough-gold');
    const refused = root.querySelectorAll('[data-testid="blocked-reason"]');
    expect(refused.length).toBe(1);
    expect(refused[0].getAttribute('data-reason')).toBe('not-enough-gold');
    expect(refused[0].textContent).toBe('Not enough gold.');
    expect(refused[0].closest('.encounter-cost')).not.toBeNull();
    expect(
      refused[0].closest('[data-testid="purchase-prompt"]'),
    ).not.toBeNull();
    expect(root.querySelector('.message-blocked')).toBeNull();
  });

  it('sits on the trade price line once, not below the card', () => {
    render(
      { kind: 'trade', traderId: 'village-status-trader' },
      'not-enough-gold',
    );
    const refused = root.querySelectorAll('[data-testid="blocked-reason"]');
    expect(refused.length).toBe(1);
    expect(refused[0].getAttribute('data-reason')).toBe('not-enough-gold');
    expect(refused[0].textContent).toBe('Not enough gold.');
    expect(refused[0].closest('.encounter-cost')).not.toBeNull();
    expect(refused[0].closest('[data-testid="trade-prompt"]')).not.toBeNull();
    expect(root.querySelector('.message-blocked')).toBeNull();
  });

  it('lets a move while the purchase prompt is open show below the card', () => {
    render(purchase, 'interaction-pending');
    const refused = root.querySelector('[data-testid="blocked-reason"]');
    expect(refused?.getAttribute('data-reason')).toBe('interaction-pending');
    expect(refused?.closest('.message-blocked')).not.toBeNull();
    expect(refused?.closest('.encounter-cost')).toBeNull();
    expect(
      root.querySelector('[data-testid="purchase-prompt"]')?.textContent,
    ).toContain('you have 0');
  });

  it('leaves the purchase price line plain while no refusal is set', () => {
    render(purchase, null);
    expect(root.querySelector('[data-testid="blocked-reason"]')).toBeNull();
    expect(
      root.querySelector('[data-testid="purchase-prompt"]')?.textContent,
    ).toContain('you have 0');
  });

  it('shows what a purchase leaves when the hero can afford it', () => {
    const rich = { ...state, player: { ...state.player, gold: 60 } };
    render(purchase, null, rich);
    const line = root.querySelector(
      '[data-testid="purchase-prompt"] .encounter-cost',
    );
    expect(line?.textContent).toContain('leaves you 30');
    expect(line?.textContent).not.toContain('you have 60');
  });

  it('shows what a trade leaves when the hero can afford it', () => {
    const rich = { ...state, player: { ...state.player, gold: 60 } };
    render({ kind: 'trade', traderId: 'village-status-trader' }, null, rich);
    const line = root.querySelector(
      '[data-testid="trade-prompt"] .encounter-cost',
    );
    expect(line?.textContent).toContain('leaves you 10');
    expect(line?.textContent).not.toContain('you have 60');
  });

  it('keeps a move while the combat prompt is open below the card', () => {
    render(
      {
        kind: 'combat',
        enemyId: 'floor1-west-sentry',
        preview: {
          winnable: true,
          hitsNeeded: 5,
          hpLoss: 2,
          heroHit: 1,
          enemyHit: 1,
          lossChance: 0,
        },
      },
      'interaction-pending',
    );
    const refused = root.querySelector('[data-testid="blocked-reason"]');
    expect(refused?.getAttribute('data-reason')).toBe('interaction-pending');
    expect(refused?.closest('.message-blocked')).not.toBeNull();
    expect(refused?.closest('.encounter-cost')).toBeNull();
  });
});

describe('the defeat message', () => {
  const state = createInitialGameState();
  const root = document.body.appendChild(document.createElement('div'));
  const overlay = new InteractionOverlay(
    root,
    vi.fn(),
    { muted: false, toggleMuted: vi.fn() },
    vi.fn(),
    vi.fn(),
  );

  it('renders the HP the fight cost', () => {
    overlay.render({
      state,
      locale: 'en',
      pending: null,
      effect: {
        kind: 'heroDefeated',
        enemyId: 'floor1-gatekeeper',
        hpLost: 20,
        blows: [],
      },
      blocked: null,
      journal: buildJournalView(state),
      battle: null,
    });
    expect(root.querySelector('[data-testid="effect"]')?.textContent).toContain(
      'HP lost: 20',
    );
  });
});

describe('the travel tab', () => {
  const fresh = createInitialGameState();
  const FLOOR_IDS = Object.keys(MAIN_STAIRS) as Exclude<MapId, 'village'>[];

  // The stair facts and arrival tiles, read from the authored portals.
  const stair = (mapId: Exclude<MapId, 'village'>) => {
    const portal = findEntityById(MAIN_STAIRS[mapId]);
    if (portal?.kind !== 'portal' || portal.factId === undefined)
      throw new Error(`${MAIN_STAIRS[mapId]} is not a portal with a factId`);
    return portal;
  };

  // Floor 3 with the first three stair facts: the rows are the village,
  // 1, 2, 3 (here) and a disabled 4.
  const floor3: GameState = {
    ...fresh,
    mapId: 'floor3',
    tile: stair('floor3').target.tile,
    factIds: FLOOR_IDS.slice(0, 3).map((mapId) => stair(mapId).factId!),
  };
  const idle: OverlayView = {
    state: floor3,
    locale: 'en',
    pending: null,
    effect: null,
    blocked: null,
    journal: buildJournalView(floor3),
    battle: null,
  };

  const root = document.body.appendChild(document.createElement('div'));
  const onInput = vi.fn();
  const toggleMuted = vi.fn();
  const overlay = new InteractionOverlay(
    root,
    onInput,
    { muted: false, toggleMuted },
    vi.fn(),
    vi.fn(),
  );

  const key = (name: string) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
  // A cancelable keydown whose defaultPrevented the test can read back.
  const press = (name: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key: name,
      ...init,
      cancelable: true,
    });
    window.dispatchEvent(event);
    return event;
  };
  const row = (mapId: string) =>
    root.querySelector<HTMLElement>(
      `[data-action="travel"][data-map-id="${mapId}"]`,
    )!;
  const travelTab = () =>
    root.querySelector<HTMLElement>(
      '[data-action="menu-tab"][data-tab="travel"]',
    )!;
  const isOpen = () =>
    root.querySelector<HTMLElement>('[data-testid="menu"]')?.dataset.open ===
    'true';

  beforeEach(() => {
    overlay.render(idle);
    root.querySelector<HTMLElement>('[data-action="open-menu"]')!.click();
    travelTab().click();
    onInput.mockReset();
    toggleMuted.mockReset();
  });

  it('moves from the tab: Down to the village, Up to the deepest that can be chosen', () => {
    key('ArrowDown');
    expect(document.activeElement).toBe(row('village'));
    travelTab().focus();
    key('ArrowUp');
    expect(document.activeElement).toBe(row('floor3'));
  });

  it('Down past Floor 3 skips the disabled Floor 4 and wraps to the village', () => {
    row('floor3').focus();
    key('ArrowDown');
    expect(document.activeElement).toBe(row('village'));
  });

  it('Up from the village wraps to Floor 3', () => {
    row('village').focus();
    key('ArrowUp');
    expect(document.activeElement).toBe(row('floor3'));
  });

  it('a click on a row closes the menu and sends travel exactly once', () => {
    row('village').click();
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveBeenCalledWith({ kind: 'travel', mapId: 'village' });
    expect(isOpen()).toBe(false);
  });

  it('a redraw with M keeps the focused row', () => {
    const before = row('floor2');
    before.focus();
    key('m');
    expect(toggleMuted).toHaveBeenCalledTimes(1);
    // The redraw replaced the row's node; its replacement has the focus.
    expect(before.isConnected).toBe(false);
    const after = document.activeElement;
    expect(after).not.toBe(before);
    expect(after?.getAttribute('data-action')).toBe('travel');
    expect(after?.getAttribute('data-map-id')).toBe('floor2');
  });

  it('a held arrow neither scrolls the body nor moves the focus', () => {
    const village = row('village');
    village.focus();
    for (const name of ['ArrowDown', 'ArrowUp'] as const) {
      const held = press(name, { repeat: true });
      expect(held.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(village);
    }
  });

  it('a held arrow on another tab is left to the browser, and moves nothing', () => {
    root
      .querySelector<HTMLElement>('[data-action="menu-tab"][data-tab="hero"]')!
      .click();
    const tab = document.activeElement;
    const held = press('ArrowDown', { repeat: true });
    expect(held.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(tab);
  });

  it('a held key acts on nothing, M included', () => {
    press('m', { repeat: true });
    expect(toggleMuted).not.toHaveBeenCalled();
  });

  it('after a jump, the closed menu keeps no focus', () => {
    const landed: GameState = { ...floor3, mapId: 'village', tile: fresh.tile };
    onInput.mockImplementationOnce(() =>
      overlay.render({
        ...idle,
        state: landed,
        journal: buildJournalView(landed),
      }),
    );
    row('village').focus();
    row('village').click();
    expect(isOpen()).toBe(false);
    expect(document.activeElement?.closest('.menu')).toBeNull();
  });

  it('Up/Down on another tab leave the focus on the tab', () => {
    root
      .querySelector<HTMLElement>('[data-action="menu-tab"][data-tab="hero"]')!
      .click();
    const tab = root.querySelector<HTMLElement>(
      '[data-action="menu-tab"][data-tab="hero"]',
    )!;
    key('ArrowDown');
    key('ArrowUp');
    expect(document.activeElement).toBe(tab);
  });

  it('Up/Down over the new-game question leave Keep playing focused', () => {
    root.querySelector<HTMLElement>('[data-action="new-game"]')!.click();
    const keep = root.querySelector<HTMLElement>(
      '[data-action="keep-playing"]',
    )!;
    expect(document.activeElement).toBe(keep);
    key('ArrowDown');
    key('ArrowUp');
    expect(document.activeElement).toBe(keep);
  });
});
