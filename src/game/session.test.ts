import { describe, expect, it } from 'vitest';
import { findShopWareByItemId } from './content';
import { dispatchInput } from './session';
import { createInitialGameState } from './state';
import type { Rng, SessionState, ShopWare } from './types';

// Every roll lands, so a fight plays out as its forecast says.
const hits: Rng = () => 0;

const pending: SessionState = {
  game: {
    mapId: 'floor1',
    tile: { x: 12, y: 5 },
    player: { hp: 30, attack: 12, defense: 2, agility: 5, gold: 0 },
    openedRewardIds: ['floor1-power-core'],
    defeatedEnemyIds: [],
    openedShortcutIds: [],
    itemIds: [],
    factIds: [],
    discoveredSectionIds: ['floor1-lower-loop'],
    trades: 0,
  },
  pending: {
    kind: 'combat',
    enemyId: 'floor1-gatekeeper',
    preview: {
      winnable: true,
      hitsNeeded: 3,
      hpLoss: 9,
      heroHit: 1,
      enemyHit: 0.9,
      lossChance: 0,
    },
  },
};

// A ware for a purchase prompt, taken from the authored shops.
function ware(itemId: string): ShopWare {
  const found = findShopWareByItemId(itemId);
  if (!found) throw new Error(`${itemId} is not a ware`);
  return found;
}

const buying: SessionState = {
  ...pending,
  pending: {
    kind: 'purchase',
    shopId: 'village-weapon-shop',
    ware: ware('iron-sword'),
  },
};

const trading: SessionState = {
  ...pending,
  pending: { kind: 'trade', traderId: 'village-status-trader' },
};

describe('dispatchInput', () => {
  it('blocks movement while combat pending', () => {
    expect(
      dispatchInput(pending, { kind: 'move', direction: 'north' }, hits),
    ).toEqual({ ok: false, session: pending, reason: 'interaction-pending' });
  });

  it('cancel clears only pending state', () => {
    expect(dispatchInput(pending, { kind: 'cancel' }, hits)).toEqual({
      ok: true,
      session: { ...pending, pending: null },
      effect: null,
    });
  });

  it('blocks travel while combat pending', () => {
    expect(
      dispatchInput(pending, { kind: 'travel', mapId: 'village' }, hits),
    ).toEqual({ ok: false, session: pending, reason: 'interaction-pending' });
  });

  it('blocks travel while purchase pending', () => {
    expect(
      dispatchInput(buying, { kind: 'travel', mapId: 'village' }, hits),
    ).toEqual({ ok: false, session: buying, reason: 'interaction-pending' });
  });

  it('blocks travel while trade pending', () => {
    expect(
      dispatchInput(trading, { kind: 'travel', mapId: 'village' }, hits),
    ).toEqual({ ok: false, session: trading, reason: 'interaction-pending' });
  });

  it('travel to a reached floor moves the hero to its arrival stair', () => {
    const idle: SessionState = {
      ...pending,
      pending: null,
      game: { ...pending.game, factIds: ['village-tower-stairs-used'] },
    };
    const result = dispatchInput(
      idle,
      { kind: 'travel', mapId: 'floor1' },
      hits,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session.pending).toBeNull();
    expect(result.session.game.mapId).toBe('floor1');
    expect(result.session.game.tile).toEqual({ x: 12, y: 15 });
    expect(result.effect).toEqual({ kind: 'traveled', mapId: 'floor1' });
  });

  it('travel to the village needs no facts', () => {
    const idle: SessionState = { ...pending, pending: null };
    const result = dispatchInput(
      idle,
      { kind: 'travel', mapId: 'village' },
      hits,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session.pending).toBeNull();
    expect(result.session.game.mapId).toBe('village');
    expect(result.session.game.tile).toEqual(createInitialGameState().tile);
    expect(result.effect).toEqual({ kind: 'traveled', mapId: 'village' });
  });

  it('travel to a floor not reached does nothing', () => {
    const idle: SessionState = { ...pending, pending: null };
    expect(
      dispatchInput(idle, { kind: 'travel', mapId: 'floor2' }, hits),
    ).toEqual({ ok: true, session: idle, effect: null });
  });

  it('fight resolves enemy and clears prompt', () => {
    const result = dispatchInput(pending, { kind: 'confirm' }, hits);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session.pending).toBeNull();
    expect(result.session.game.player.hp).toBe(20);
    expect(result.session.game.defeatedEnemyIds).toEqual(['floor1-gatekeeper']);
  });
});
