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

// A row's opening tag, attributes included.
const rowTag = (html: string, mapId: string): string =>
  html.match(new RegExp(`<button[^>]*data-map-id="${mapId}"[^>]*>`))?.[0] ?? '';

describe('renderTravel', () => {
  it('lists the rows in listDestinations order', () => {
    const html = renderTravel(withFacts(3), m);
    const ids = [...html.matchAll(/data-map-id="([a-z0-9]+)"/g)].map(
      (match) => match[1],
    );
    expect(ids).toEqual(['village', 'floor1', 'floor2', 'floor3', 'floor4']);
  });

  it('notes the shops on the village row, and "here" when the hero is in it', () => {
    const onFloor3: GameState = {
      ...withFacts(3),
      mapId: 'floor3',
      tile: arrival('floor3'),
    };
    const html = renderTravel(onFloor3, m);
    expect(html).toContain(`<span>${m.ui.shopsAndTrader}</span>`);
    expect(rowTag(html, 'floor3')).toContain('data-here');
    const home = renderTravel(fresh, m);
    expect(rowTag(home, 'village')).toContain('data-here');
    expect(home).toContain(`<span>${m.ui.youAreHere}</span>`);
  });

  it('marks the Floor 9 landing here but shuts it', () => {
    const landing: GameState = {
      ...fresh,
      mapId: 'floor9',
      tile: { x: 1, y: 3 },
    };
    const tag = rowTag(renderTravel(landing, m), 'floor9');
    expect(tag).toContain('data-here');
    expect(tag).toContain('disabled');
  });

  it('disables a floor not reached, and only it', () => {
    const html = renderTravel(withFacts(3), m);
    expect(rowTag(html, 'floor4')).toContain('disabled');
    expect(rowTag(html, 'floor3')).not.toContain('disabled');
  });
});
