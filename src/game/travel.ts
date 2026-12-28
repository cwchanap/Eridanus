import { findEntityById } from './content';
import { discoverCurrentSection } from './progress';
import { createInitialGameState } from './state';
import type { ActionResult, GameState, MapId, Tile } from './types';

// The ten main stairs, keyed by the floor they lead to, so a floor added to
// MapId does not compile until it has its stair here. Each entry is a portal
// id; the fact and arrival tile are read from the authored portal, never
// copied.
export const MAIN_STAIRS: Record<Exclude<MapId, 'village'>, string> = {
  floor1: 'village-to-floor1',
  floor2: 'floor1-front-to-floor2',
  floor3: 'floor2-depth-to-floor3',
  floor4: 'floor3-to-floor4',
  floor5: 'floor4-to-floor5',
  floor6: 'floor5-depth-to-floor6',
  floor7: 'floor6-to-floor7',
  floor8: 'floor7-to-floor8',
  floor9: 'floor8-to-floor9',
  floor10: 'floor9-to-floor10',
};

const FLOORS = Object.keys(MAIN_STAIRS) as Exclude<MapId, 'village'>[];

// The village has no stair: the hero arrives where a new game starts.
const VILLAGE_ARRIVAL = createInitialGameState().tile;

type Destination = Readonly<{
  mapId: MapId;
  tile: Tile;
  reached: boolean;
  here: boolean;
}>;

// Authored content: every main stair is a portal carrying its stair-used
// fact. The stay-in-step test fails if the table and the maps drift.
function isReached(state: GameState, mapId: MapId): boolean {
  if (mapId === 'village') return true;
  const stair = findEntityById(MAIN_STAIRS[mapId]);
  return (
    stair?.kind === 'portal' &&
    stair.factId !== undefined &&
    state.factIds.includes(stair.factId)
  );
}

function arrivalTile(mapId: MapId): Tile {
  if (mapId === 'village') return VILLAGE_ARRIVAL;
  const stair = findEntityById(MAIN_STAIRS[mapId]);
  if (stair?.kind !== 'portal')
    throw new Error(`main stair ${MAIN_STAIRS[mapId]} is not a portal`);
  return stair.target.tile;
}

// The list on show: the village, then the floors in order — every reached
// floor, and the first floor not reached, the dimmed next goal; nothing
// later. Any unreached floor is that gap, the one the hero stands on
// included (the Floor 9 landing, here before the rift key). A floor the
// hero stands on beyond an earlier gap is still listed.
export function listDestinations(state: GameState): readonly Destination[] {
  const rows: Destination[] = [
    {
      mapId: 'village',
      tile: VILLAGE_ARRIVAL,
      reached: true,
      here: state.mapId === 'village',
    },
  ];
  let gapListed = false;
  for (const mapId of FLOORS) {
    const here = state.mapId === mapId;
    const reached = isReached(state, mapId);
    if (!reached && !here && gapListed) continue;
    gapListed ||= !reached;
    rows.push({ mapId, tile: arrivalTile(mapId), reached, here });
  }
  return rows;
}

// The jump. A floor not reached (even one on the list, like the landing) is
// not offered, so null says the input did nothing, as resolvePending does.
// The current floor can be chosen too: the jump takes the hero back to its
// arrival stair.
export function travel(state: GameState, mapId: MapId): ActionResult | null {
  if (!isReached(state, mapId)) return null;
  return {
    ok: true,
    state: discoverCurrentSection({
      ...state,
      mapId,
      tile: arrivalTile(mapId),
    }),
    effect: { kind: 'traveled', mapId },
  };
}
