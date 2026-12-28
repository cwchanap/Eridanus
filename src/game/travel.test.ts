import { describe, expect, it } from 'vitest';
import {
  findEntityById,
  isLayoutFloor,
  isTileBlockedByEntity,
  MAPS,
} from './content';
import { discoverCurrentSection } from './progress';
import { createInitialGameState } from './state';
import { listDestinations, MAIN_STAIRS, travel } from './travel';
import type { GameState, MapId } from './types';

const fresh = createInitialGameState();

const FLOOR_IDS = Object.keys(MAIN_STAIRS) as Exclude<MapId, 'village'>[];

// The stair facts, in floor order, read from the authored portals.
const STAIR_FACTS = FLOOR_IDS.map((mapId) => {
  const portal = findEntityById(MAIN_STAIRS[mapId]);
  if (portal?.kind !== 'portal' || portal.factId === undefined)
    throw new Error(`${MAIN_STAIRS[mapId]} is not a portal with a factId`);
  return portal.factId;
});

function withFacts(count: number): GameState {
  return { ...fresh, factIds: STAIR_FACTS.slice(0, count) };
}

describe('listDestinations', () => {
  it('a fresh game lists exactly the village and a dimmed Floor 1', () => {
    expect(listDestinations(fresh)).toEqual([
      { mapId: 'village', tile: { x: 15, y: 10 }, reached: true, here: true },
      { mapId: 'floor1', tile: { x: 12, y: 15 }, reached: false, here: false },
    ]);
  });

  it('each stair fact adds one floor, up to all ten', () => {
    // Written out, not read from MAIN_STAIRS: a reordered table must fail
    // here too, not just where listDestinations reads the same key order.
    const ORDER: MapId[] = [
      'village',
      'floor1',
      'floor2',
      'floor3',
      'floor4',
      'floor5',
      'floor6',
      'floor7',
      'floor8',
      'floor9',
      'floor10',
    ];
    for (let reached = 1; reached <= FLOOR_IDS.length; reached++) {
      const rows = listDestinations(withFacts(reached));
      const expected = ORDER.slice(0, reached + 2);
      expect(rows.map((row) => row.mapId)).toEqual(expected);
      for (const row of rows) {
        if (row.mapId === 'village') {
          expect(row.reached).toBe(true);
          continue;
        }
        const index = FLOOR_IDS.indexOf(row.mapId as Exclude<MapId, 'village'>);
        expect(row.reached).toBe(index < reached);
      }
    }
  });

  it('the Floor 9 landing is here but not reached, and stays shut', () => {
    const landing: GameState = {
      ...fresh,
      mapId: 'floor9',
      tile: { x: 1, y: 3 },
    };
    const floor9 = listDestinations(landing).find(
      (row) => row.mapId === 'floor9',
    );
    expect(floor9).toEqual({
      mapId: 'floor9',
      tile: { x: 1, y: 5 },
      reached: false,
      here: true,
    });
    expect(travel(landing, 'floor9')).toBeNull();
  });

  it('the first unreached floor ends the list, the here landing included', () => {
    // Reached in normal play: the Floor 8 underpass crosses Floor 9's
    // landing before the rift key, with floors 1-8 behind the hero.
    const landing: GameState = {
      ...withFacts(8),
      mapId: 'floor9',
      tile: { x: 1, y: 3 },
    };
    expect(listDestinations(landing).map((row) => row.mapId)).toEqual([
      'village',
      'floor1',
      'floor2',
      'floor3',
      'floor4',
      'floor5',
      'floor6',
      'floor7',
      'floor8',
      'floor9',
    ]);
    const floor9 = listDestinations(landing).find(
      (row) => row.mapId === 'floor9',
    );
    expect(floor9).toEqual({
      mapId: 'floor9',
      tile: { x: 1, y: 5 },
      reached: false,
      here: true,
    });
  });

  it('with the stair fact the landing is reached and jumps to (1,5)', () => {
    const landing: GameState = {
      ...fresh,
      mapId: 'floor9',
      tile: { x: 1, y: 3 },
      factIds: ['floor8-depth-stairs-used'],
    };
    const floor9 = listDestinations(landing).find(
      (row) => row.mapId === 'floor9',
    );
    expect(floor9?.reached).toBe(true);
    const result = travel(landing, 'floor9');
    expect(result?.ok).toBe(true);
    if (!result?.ok) return;
    expect(result.state.tile).toEqual({ x: 1, y: 5 });
    expect(result.effect).toEqual({ kind: 'traveled', mapId: 'floor9' });
  });
});

describe('MAIN_STAIRS', () => {
  it('main stairs stay in step with the maps', () => {
    const before: Record<Exclude<MapId, 'village'>, MapId> = {
      floor1: 'village',
      floor2: 'floor1',
      floor3: 'floor2',
      floor4: 'floor3',
      floor5: 'floor4',
      floor6: 'floor5',
      floor7: 'floor6',
      floor8: 'floor7',
      floor9: 'floor8',
      floor10: 'floor9',
    };
    for (const mapId of FLOOR_IDS) {
      const portal = findEntityById(MAIN_STAIRS[mapId]);
      expect(portal?.kind, `${MAIN_STAIRS[mapId]} must be a portal`).toBe(
        'portal',
      );
      if (portal?.kind !== 'portal') throw new Error('not a portal');
      expect(
        portal.factId,
        `${MAIN_STAIRS[mapId]} must carry its stair fact`,
      ).toBeTruthy();
      const home = Object.values(MAPS).find((map) =>
        map.entities.some((entity) => entity.id === portal.id),
      );
      expect(home?.id).toBe(before[mapId]);
      expect(portal.target.mapId).toBe(mapId);
    }
  });

  it('every destination tile is a legal place to load a save from', () => {
    const geared: GameState = { ...fresh, factIds: STAIR_FACTS };
    // Every destination, not only the rows each hero's own list shows.
    for (const row of listDestinations(geared)) {
      for (const state of [fresh, geared]) {
        expect(
          isLayoutFloor(row.mapId, row.tile),
          `${row.mapId} at ${row.tile.x},${row.tile.y} must be layout floor`,
        ).toBe(true);
        const standing = { ...state, mapId: row.mapId, tile: row.tile };
        expect(
          isTileBlockedByEntity(standing, row.tile),
          `${row.mapId} at ${row.tile.x},${row.tile.y} must be unblocked`,
        ).toBe(false);
      }
    }
  });
});

describe('travel', () => {
  const state: GameState = {
    ...fresh,
    mapId: 'floor3',
    tile: { x: 10, y: 9 },
    player: { hp: 140, attack: 25, defense: 12, agility: 6, gold: 63 },
    openedRewardIds: ['floor1-west-cache'],
    defeatedEnemyIds: ['floor1-gatekeeper'],
    openedShortcutIds: ['floor1-rear-latch'],
    itemIds: ['tower-depth-sigil'],
    factIds: ['village-tower-stairs-used', 'floor1-depth-stairs-used'],
    discoveredSectionIds: ['floor3-spine'],
    trades: 3,
  };

  it('a floor not reached cannot be entered', () => {
    expect(travel(fresh, 'floor2')).toBeNull();
    expect(travel(fresh, 'floor10')).toBeNull();
  });

  it('a jump to the village lands where a new game starts', () => {
    const onFloor3: GameState = {
      ...fresh,
      mapId: 'floor3',
      tile: { x: 10, y: 9 },
      factIds: [
        'village-tower-stairs-used',
        'floor1-depth-stairs-used',
        'floor2-depth-stairs-used',
      ],
    };
    const result = travel(onFloor3, 'village');
    expect(result?.ok).toBe(true);
    if (!result?.ok) return;
    expect(result.effect).toEqual({ kind: 'traveled', mapId: 'village' });
    expect(result.state.mapId).toBe('village');
    expect(result.state.tile).toEqual(createInitialGameState().tile);
    expect(result.state).toEqual(
      discoverCurrentSection({
        ...onFloor3,
        mapId: 'village',
        tile: createInitialGameState().tile,
      }),
    );
  });

  it('a jump changes only the place and the section found', () => {
    const result = travel(state, 'floor1');
    expect(result?.ok).toBe(true);
    if (!result?.ok) return;
    expect(result.effect).toEqual({ kind: 'traveled', mapId: 'floor1' });
    expect(result.state).toEqual(
      discoverCurrentSection({
        ...state,
        mapId: 'floor1',
        tile: { x: 12, y: 15 },
      }),
    );
    expect(result.state.player).toBe(state.player);
    expect(result.state.openedRewardIds).toBe(state.openedRewardIds);
    expect(result.state.defeatedEnemyIds).toBe(state.defeatedEnemyIds);
    expect(result.state.openedShortcutIds).toBe(state.openedShortcutIds);
    expect(result.state.itemIds).toBe(state.itemIds);
    expect(result.state.trades).toBe(state.trades);
    // The arrival court records its note, as stepping through the stair does.
    expect(result.state.discoveredSectionIds).toContain('floor1-entry-court');
    expect(result.state.factIds).toContain('floor1-treasury-seen');
  });

  it('jumping to the current floor returns the hero to its arrival stair', () => {
    const onFloor3: GameState = {
      ...fresh,
      mapId: 'floor3',
      tile: { x: 10, y: 9 },
      factIds: [
        'village-tower-stairs-used',
        'floor1-depth-stairs-used',
        'floor2-depth-stairs-used',
        'floor3-depth-stairs-used',
      ],
    };
    const result = travel(onFloor3, 'floor3');
    expect(result?.ok).toBe(true);
    if (!result?.ok) return;
    expect(result.state.mapId).toBe('floor3');
    expect(result.state.tile).toEqual({ x: 1, y: 9 });
    expect(result.effect).toEqual({ kind: 'traveled', mapId: 'floor3' });
  });
});
