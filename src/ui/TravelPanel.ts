import { listDestinations } from '../game/travel';
import type { GameState } from '../game/types';
import type { Messages } from '../i18n/messages';

// The menu's travel tab: one row per destination in listDestinations' order,
// the village first. The current map is marked "here"; a floor not reached
// (even one the hero stands on, like Floor 9's landing) is dimmed and shut.
// The first note that applies wins.
export function renderTravel(state: GameState, m: Messages): string {
  const rows = listDestinations(state)
    .map((row) => {
      const note = row.here
        ? m.ui.youAreHere
        : !row.reached
          ? m.ui.notReached
          : row.mapId === 'village'
            ? m.ui.shopsAndTrader
            : '';
      const flags = `${row.here ? ' data-here aria-current="location"' : ''}${row.reached ? '' : ' disabled'}`;
      return `<li><button type="button" class="travel-row" data-action="travel" data-map-id="${row.mapId}"${flags}><b>${m.maps[row.mapId]}</b><span>${note}</span><kbd aria-hidden="true">Enter</kbd></button></li>`;
    })
    .join('');
  return `<p class="travel-hint">${m.ui.travelHint}</p><ul class="travel">${rows}</ul>`;
}
