// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { findEntityById } from '../game/content';
import { createInitialGameState } from '../game/state';
import { MAIN_STAIRS } from '../game/travel';
import type { GameState, MapId } from '../game/types';
import { MESSAGES } from '../i18n/messages';
import { renderTravel } from './TravelPanel';

const m = MESSAGES.en;
const fresh = createInitialGameState();

const FLOOR_IDS = Object.keys(MAIN_STAIRS) as Exclude<MapId, 'village'>[];

// The stair facts, in floor order, read from the authored portals.
const STAIR_FACTS = FLOOR_IDS.map((mapId) => {
  const portal = findEntityById(MAIN_STAIRS[mapId]);
  if (portal?.kind !== 'portal' || portal.factId === undefined)
    throw new Error(`${MAIN_STAIRS[mapId]} is not a portal with a factId`);
  return portal.factId;
});

const withFacts = (count: number): GameState => ({
  ...fresh,
  factIds: STAIR_FACTS.slice(0, count),
});

// A floor's arrival stair, as travel.ts reads it from the portal.
const arrival = (mapId: Exclude<MapId, 'village'>) => {
  const portal = findEntityById(MAIN_STAIRS[mapId]);
  if (portal?.kind !== 'portal') throw new Error(`${MAIN_STAIRS[mapId]}`);
  return portal.target.tile;
};

const render = (state: GameState): ParentNode => {
  const holder = document.createElement('div');
  holder.innerHTML = renderTravel(state, m);
  return holder;
};
const row = (holder: ParentNode, mapId: string) =>
  holder.querySelector<HTMLButtonElement>(
    `[data-action="travel"][data-map-id="${mapId}"]`,
  )!;
// The row's own note, not whichever row happens to carry it.
const note = (holder: ParentNode, mapId: string): string => {
  const span = row(holder, mapId).querySelector('span');
  if (span === null) throw new Error(`no note span on ${mapId}`);
  return span.textContent ?? '';
};

describe('renderTravel', () => {
  it('lists the rows in listDestinations order', () => {
    const html = renderTravel(withFacts(3), m);
    const ids = [...html.matchAll(/data-map-id="([a-z0-9]+)"/g)].map(
      (match) => match[1],
    );
    expect(ids).toEqual(['village', 'floor1', 'floor2', 'floor3', 'floor4']);
  });

  it('notes each row: shops on the village away, "here" where the hero stands', () => {
    const onFloor3: GameState = {
      ...withFacts(3),
      mapId: 'floor3',
      tile: arrival('floor3'),
    };
    const away = render(onFloor3);
    expect(note(away, 'village')).toBe(m.ui.shopsAndTrader);
    // A reached floor that is not here carries the empty span.
    expect(note(away, 'floor1')).toBe('');
    expect(note(away, 'floor3')).toBe(m.ui.youAreHere);
    expect(row(away, 'floor3').hasAttribute('data-here')).toBe(true);
    expect(row(away, 'floor3').getAttribute('aria-current')).toBe('location');
    expect(row(away, 'floor1').hasAttribute('aria-current')).toBe(false);
    const home = render(fresh);
    expect(note(home, 'village')).toBe(m.ui.youAreHere);
    expect(row(home, 'village').hasAttribute('data-here')).toBe(true);
    expect(row(home, 'village').getAttribute('aria-current')).toBe('location');
    expect(note(home, 'floor1')).toBe(m.ui.notReached);
  });

  it('marks the Floor 9 landing here but shuts it', () => {
    const landing: GameState = {
      ...fresh,
      mapId: 'floor9',
      tile: { x: 1, y: 3 },
    };
    const html = render(landing);
    expect(note(html, 'floor9')).toBe(m.ui.youAreHere);
    expect(row(html, 'floor9').hasAttribute('data-here')).toBe(true);
    expect(row(html, 'floor9').hasAttribute('disabled')).toBe(true);
  });

  it('disables a floor not reached, and only it', () => {
    const html = render(withFacts(3));
    expect(note(html, 'floor4')).toBe(m.ui.notReached);
    expect(row(html, 'floor4').hasAttribute('disabled')).toBe(true);
    expect(row(html, 'floor3').hasAttribute('disabled')).toBe(false);
  });
});
