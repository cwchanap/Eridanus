import { describe, expect, it } from 'vitest';
import { buildJournalView } from '../game/journal';
import { createInitialGameState } from '../game/state';
import { MESSAGES } from '../i18n/messages';
import { renderMenu, type MenuPrefs, MENU_TABS } from './MenuPanel';

const m = MESSAGES.en;
const state = createInitialGameState();
const journal = buildJournalView(state);
const prefs: MenuPrefs = {
  open: true,
  tab: 'quests',
  confirmingNewGame: false,
  muted: false,
  locale: 'en',
};

describe('renderMenu', () => {
  it('keeps every tab in the page and shows only the chosen one', () => {
    const html = renderMenu(state, journal, m, prefs);
    expect(html).toContain(
      'data-panel="hero" aria-labelledby="menu-tab-hero" hidden',
    );
    expect(html).toContain(
      'data-panel="notes" aria-labelledby="menu-tab-notes" hidden',
    );
    expect(html).toContain(
      'data-panel="quests" aria-labelledby="menu-tab-quests">',
    );
    expect(html).toContain('data-tab="quests" aria-selected="true"');
    expect(html).toContain(
      'data-panel="items" aria-labelledby="menu-tab-items" hidden',
    );
    expect(html).toContain(
      'data-panel="travel" aria-labelledby="menu-tab-travel" hidden',
    );
  });

  it('adds travel as the last tab, after notes', () => {
    expect(MENU_TABS).toEqual(['hero', 'items', 'quests', 'notes', 'travel']);
    const html = renderMenu(state, journal, m, prefs);
    const order = [
      ...html.matchAll(/data-action="menu-tab" data-tab="([a-z]+)"/g),
    ].map((match) => match[1]);
    expect(order).toEqual(['hero', 'items', 'quests', 'notes', 'travel']);
  });

  it('stays in the page, hidden, while closed', () => {
    const html = renderMenu(state, journal, m, { ...prefs, open: false });
    expect(html).toContain('data-testid="menu" data-open="false"');
    expect(html).toContain('data-lead="seek-warden"');
  });

  it('labels the sound toggle from the mute preference', () => {
    expect(renderMenu(state, journal, m, prefs)).toContain(
      'data-muted="false"',
    );
    expect(renderMenu(state, journal, m, { ...prefs, muted: true })).toContain(
      'data-muted="true"',
    );
  });

  it('shows the current language on the button that cycles it', () => {
    const html = renderMenu(state, journal, MESSAGES.ja, {
      ...prefs,
      locale: 'ja',
    });
    expect(html).toContain('data-action="next-locale" data-locale="ja"');
    expect(html).toContain(`aria-label="${MESSAGES.ja.ui.language}: 日本語"`);
  });

  it('offers a new game without asking until told to', () => {
    const html = renderMenu(state, journal, m, prefs);
    expect(html).toContain('data-action="new-game"');
    expect(html).not.toContain('data-testid="new-game-prompt"');
  });

  it('asks in place of the tab on show, naming what would be lost', () => {
    const run = {
      ...state,
      mapId: 'floor3',
      player: { ...state.player, hp: 200 },
    } as const;
    const html = renderMenu(run, journal, m, {
      ...prefs,
      confirmingNewGame: true,
    });
    expect(html).toContain('data-testid="new-game-prompt"');
    expect(html).toContain('(Tower Floor 3, HP\u00a0200)');
    expect(html).toContain('data-action="keep-playing"');
    expect(html).toContain('data-action="erase-run"');
    // Every tab stays in the page, merely hidden, and the tabs keep their
    // selection.
    expect(html.match(/role="tabpanel"[^>]* hidden>/g)).toHaveLength(5);
    expect(html).toContain('data-tab="quests" aria-selected="true"');
    expect(html).toContain('data-lead="seek-warden"');
  });
});
