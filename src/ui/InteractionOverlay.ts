import type {
  ActionEffect,
  Blow,
  BlockedReason,
  EnemyEntity,
  Entity,
  GameState,
  InputCommand,
  MapId,
  MapSection,
  PendingInteraction,
} from '../game/types';
import { hasRealLossChance } from '../game/combat';
import { findEntityById, findSectionsAt } from '../game/content';
import { equippedWares } from '../game/equipment';
import { tradePrice } from '../game/shop';
import type { JournalView } from '../game/journal';
import { nextLocale, type Locale } from '../i18n/locale';
import { MESSAGES, pick, type Messages } from '../i18n/messages';
import {
  PORTRAIT_SIZE,
  resolveEntityAsset,
  resolvePortraitPath,
  type AssetKey,
} from '../phaser/assets';
import { keyDirection } from '../phaser/keys';
import { renderHowToPlay } from './HowToPlay';
import { ICONS } from './icons';
import { renderQuestTracker } from './JournalPanel';
import { MENU_TABS, renderMenu, type MenuTab } from './MenuPanel';
import { renderStatus } from './StatusPanel';

export type OverlayView = Readonly<{
  state: GameState;
  locale: Locale;
  pending: PendingInteraction | null;
  effect: ActionEffect | null;
  blocked: BlockedReason | null;
  journal: JournalView;
  // The blow a playing battle is showing (main.ts), in place of any prompt
  // or message.
  battle: BattleView | null;
}>;

// The blow on show, and the enemy's HP as of the last blow to land.
export type BattleView = Readonly<{
  enemyId: string;
  blow: Blow;
  enemyHp: number;
}>;

type Message = Readonly<{ tag: string; text: string }>;
type CombatPending = Extract<PendingInteraction, { kind: 'combat' }>;
type PurchasePending = Extract<PendingInteraction, { kind: 'purchase' }>;
type TradePending = Extract<PendingInteraction, { kind: 'trade' }>;

function effectMessage(effect: ActionEffect, m: Messages): Message | null {
  switch (effect.kind) {
    case 'moved':
    case 'traveled':
    case 'combatPrompt':
    case 'purchasePrompt':
    case 'tradePrompt':
      return null;
    case 'clue':
      return { tag: m.tags.clue, text: pick(m.clues, effect.clueId) };
    case 'reward':
      return {
        tag: m.tags.powerUp,
        text: m.effects.statUp(m.statNames[effect.stat], effect.amount),
      };
    case 'latchOpened':
      return { tag: m.tags.shortcut, text: m.effects.latchOpened };
    case 'latchGuarded':
      return {
        tag: m.tags.sealed,
        text: m.effects.latchGuarded(effect.remaining),
      };
    case 'latchWired':
      return {
        tag: m.tags.sealed,
        text: m.effects.latchWired(effect.thrown, effect.total),
      };
    case 'leverPulled':
      return {
        tag: m.tags.lever,
        text: m.effects.leverPulled(effect.thrown, effect.linked),
      };
    case 'enemyDefeated':
      return {
        tag: m.tags.victory,
        text: m.effects.victory(effect.hpLost, effect.gold),
      };
    case 'heroDefeated':
      return { tag: m.tags.defeat, text: m.effects.defeated(effect.hpLost) };
    case 'purchased':
      return {
        tag: m.tags.purchased,
        text: m.effects.purchased(
          pick(m.items, effect.ware.itemId),
          m.statNames[effect.ware.stat],
          effect.ware.amount,
        ),
      };
    case 'traded':
      return {
        tag: m.tags.traded,
        text: m.effects.statUp(
          m.statNames[effect.offer.stat],
          effect.offer.amount,
        ),
      };
    case 'soldOut':
      return { tag: pick(m.shops, effect.shopId), text: m.effects.soldOut };
    case 'dialogue':
      return {
        tag: m.npcs[effect.speakerId],
        text: m.dialogue[effect.lineId],
      };
    case 'itemReward':
      return {
        tag: m.tags.item,
        text: m.effects.obtained(pick(m.items, effect.itemId)),
      };
    case 'accessLocked':
      return { tag: m.tags.sealed, text: pick(m.access, effect.entityId) };
  }
}

// Whether the message box shows a message rather than nothing, so
// Enter/Escape (or its close button) has something to close.
export function showsMessage(
  effect: ActionEffect | null,
  blocked: BlockedReason | null,
  m: Messages,
): boolean {
  return (
    blocked !== null || (effect !== null && effectMessage(effect, m) !== null)
  );
}

// Sits on the box's top-right border, opposite the nameplate tag.
function closeButton(m: Messages): string {
  return `<button type="button" class="message-close" data-action="dismiss" aria-label="${m.ui.closeMessage}" aria-keyshortcuts="Escape Enter"><kbd aria-hidden="true">Esc</kbd></button>`;
}

function boundsArea({ bounds }: MapSection): number {
  return (bounds.maxX - bounds.minX + 1) * (bounds.maxY - bounds.minY + 1);
}

function renderLocation(state: GameState, m: Messages): string {
  // Nested sections overlap (a treasury inside its wing), so the tightest
  // bounds name the spot the player actually stands in.
  const [area] = [...findSectionsAt(state.mapId, state.tile)].sort(
    (a, b) => boundsArea(a) - boundsArea(b),
  );
  return `<header class="location" aria-label="${m.ui.location}">
    <h2 data-testid="map-name" data-map-id="${state.mapId}">${m.maps[state.mapId]}</h2>
    <p class="location-area">${area ? pick(m.sections, area.id) : ''}</p>
  </header>`;
}

function renderPortrait(assetKey: AssetKey | null, tone: string): string {
  return assetKey
    ? `<div class="portrait" data-tone="${tone}"><img src="${resolvePortraitPath(assetKey)}" alt="" width="${PORTRAIT_SIZE}" height="${PORTRAIT_SIZE}"></div>`
    : '';
}

function entityAsset(
  entity: Entity | undefined,
  state: GameState,
): AssetKey | null {
  return entity ? resolveEntityAsset(entity, state) : null;
}

function effectPortrait(effect: ActionEffect, state: GameState): string {
  if (effect.kind === 'dialogue')
    return renderPortrait(
      entityAsset(findEntityById(effect.speakerId), state),
      'npc',
    );
  if (effect.kind === 'soldOut')
    return renderPortrait(
      entityAsset(findEntityById(effect.shopId), state),
      'npc',
    );
  if (effect.kind === 'enemyDefeated')
    return renderPortrait(
      entityAsset(findEntityById(effect.enemyId), state),
      'defeated',
    );
  if (effect.kind === 'heroDefeated')
    return renderPortrait(
      entityAsset(findEntityById(effect.enemyId), state),
      'enemy',
    );
  return '';
}

function enemyTraits(
  stats: EnemyEntity['stats'],
  m: Messages,
): readonly { id: string; text: string }[] {
  const traits: { id: string; text: string }[] = [];
  if (stats.firstStrike)
    traits.push({ id: 'firstStrike', text: m.traits.firstStrike });
  if (stats.doubleStrike)
    traits.push({ id: 'doubleStrike', text: m.traits.doubleStrike });
  if (stats.pierce !== undefined && stats.pierce > 0)
    traits.push({ id: 'pierce', text: m.traits.pierce(stats.pierce) });
  return traits;
}

// A refused input while the prompt is open renders below the card, not
// inside it: the card's contents and height stay fixed, so .log-body's
// top-pinning keeps Fight/Cancel from shifting mid-prompt.
function renderEncounter(
  pending: CombatPending,
  state: GameState,
  m: Messages,
): string {
  const enemy = findEntityById(pending.enemyId);
  const assetKey = entityAsset(enemy, state);
  const portrait = renderPortrait(assetKey, 'enemy');
  const { hp, attack, defense, agility } = m.statLabels;
  const stats =
    enemy?.kind === 'enemy'
      ? `<p class="encounter-stats"><span>${hp} ${enemy.stats.hp}</span><span>${attack} ${enemy.stats.attack}</span><span>${defense} ${enemy.stats.defense}</span><span>${agility} ${enemy.stats.agility}</span></p>`
      : '';
  const traits = enemy?.kind === 'enemy' ? enemyTraits(enemy.stats, m) : [];
  const traitChips =
    traits.length === 0
      ? ''
      : `<p class="encounter-stats encounter-traits" data-testid="combat-traits">${traits
          .map(({ id, text }) => `<span data-trait="${id}">${text}</span>`)
          .join('')}</p>`;
  const { heroHit, enemyHit } = pending.preview;
  const name = assetKey ? pick(m.enemies, assetKey, m.ui.enemy) : m.ui.enemy;
  const hpAfter = state.player.hp - pending.preview.hpLoss;
  const chance = hasRealLossChance(pending.preview)
    ? `<span class="encounter-chance" data-testid="combat-loss-chance" data-loss-chance="${percent(pending.preview.lossChance)}">${m.ui.chanceToLose(percent(pending.preview.lossChance))}</span>`
    : '';
  const after = chance
    ? ''
    : `<span class="encounter-after">${m.ui.leavesYouAt(hpAfter)}</span>`;
  return `<section class="encounter" data-kind="combat" data-testid="combat-prompt" aria-label="${m.ui.combat}">
    ${portrait}
    <div class="encounter-info">
      <div class="encounter-head"><span class="message-tag">${name}</span>${stats}</div>
      ${traitChips}
      <p class="encounter-cost"><span data-testid="combat-hp-loss">${m.ui.hpLoss(pending.preview.hpLoss)}</span> ${after} ${chance}</p>
      <p class="encounter-stats" data-testid="combat-hit-chances" data-hero-hit="${percent(heroHit)}" data-enemy-hit="${percent(enemyHit)}">${m.ui.hitChances(percent(heroHit), percent(enemyHit))}</p>
    </div>
    <div class="encounter-actions">
      ${promptButtons(`${ICONS.sword}${m.ui.fight}`, m.ui.cancel)}
    </div>
  </section>`;
}

const percent = (chance: number): number => Math.round(chance * 100);

function blowText(blow: Blow, m: Messages): string {
  if (blow.by === 'hero')
    return blow.hit ? m.ui.youStrike(blow.damage) : m.ui.youMiss;
  return blow.hit ? m.ui.enemyStrikes(blow.damage) : m.ui.enemyMisses;
}

// The encounter card again while the fight plays: the enemy's HP draining
// blow by blow, and a Skip button where Fight/Cancel were.
function renderBattle(
  battle: BattleView,
  state: GameState,
  m: Messages,
): string {
  const enemy = findEntityById(battle.enemyId);
  const assetKey = entityAsset(enemy, state);
  const name = assetKey ? pick(m.enemies, assetKey, m.ui.enemy) : m.ui.enemy;
  const { blow, enemyHp } = battle;
  const maxHp = enemy?.kind === 'enemy' ? enemy.stats.hp : enemyHp;
  const left = maxHp > 0 ? Math.round((enemyHp / maxHp) * 100) : 0;
  return `<section class="encounter" data-kind="battle" data-testid="battle" aria-label="${m.ui.combat}">
    ${renderPortrait(assetKey, 'enemy')}
    <div class="encounter-info">
      <div class="encounter-head"><span class="message-tag">${name}</span><p class="encounter-stats"><span data-testid="battle-enemy-hp" data-hp="${enemyHp}">${m.statLabels.hp} ${enemyHp}/${maxHp}</span></p></div>
      <div class="battle-bar" aria-hidden="true"><span style="width: ${left}%"></span></div>
      <p class="encounter-cost" data-blow="${blow.by}" data-hit="${blow.hit}" data-damage="${blow.damage}" data-hero-hp="${blow.heroHp}" data-enemy-hp="${blow.enemyHp}">${blowText(blow, m)}</p>
    </div>
    <div class="encounter-actions">
      <button type="button" class="button" data-action="skip" aria-keyshortcuts="Enter Escape">${m.ui.skip} <kbd aria-hidden="true">Enter</kbd></button>
    </div>
  </section>`;
}

function cancelButton(label: string): string {
  return `<button type="button" class="button" data-action="cancel" aria-keyshortcuts="Escape">${label} <kbd aria-hidden="true">Esc</kbd></button>`;
}

function promptButtons(confirm: string, cancel: string): string {
  return `<button type="button" class="button button-fight" data-action="confirm" aria-keyshortcuts="Enter">${confirm} <kbd aria-hidden="true">Enter</kbd></button>
      ${cancelButton(cancel)}`;
}

// The shop counter shares the encounter card's frame, so the box keeps its
// size and Buy/Leave sit where Fight/Cancel do.
function renderPurchase(
  pending: PurchasePending,
  state: GameState,
  m: Messages,
  blocked: BlockedReason | null,
): string {
  const shop = findEntityById(pending.shopId);
  const { ware } = pending;
  const short = state.player.gold < ware.price;
  const after =
    blocked === 'not-enough-gold'
      ? `<span class="encounter-after encounter-refused" data-testid="blocked-reason" data-reason="not-enough-gold">${m.reasons['not-enough-gold']}</span>`
      : `<span class="encounter-after">${
          short
            ? m.ui.youHave(state.player.gold)
            : m.ui.leavesYou(state.player.gold - ware.price)
        }</span>`;
  // A ware replaces the one worn in its slot, so show the step up.
  const worn = equippedWares(state.itemIds)[ware.slot];
  const before = worn?.stat === ware.stat ? worn.amount : undefined;
  const from = before === undefined ? '' : `+${before} → `;
  const bonusAttrs = `${before === undefined ? '' : ` data-before="${before}"`} data-after="${ware.amount}"`;
  return `<section class="encounter" data-kind="shop" data-testid="purchase-prompt" aria-label="${m.ui.shop}">
    ${renderPortrait(entityAsset(shop, state), 'npc')}
    <div class="encounter-info">
      <div class="encounter-head"><span class="message-tag">${pick(m.shops, pending.shopId, m.ui.shop)}</span><p class="encounter-stats"><span>${pick(m.items, ware.itemId)}</span><span data-testid="purchase-bonus"${bonusAttrs}>${m.statLabels[ware.stat]} ${from}+${ware.amount}</span></p></div>
      <p class="encounter-cost"><span data-testid="purchase-price">${m.ui.price(ware.price)}</span> ${after}</p>
    </div>
    <div class="encounter-actions">
      ${promptButtons(`${ICONS.coin}${m.ui.buy}`, m.ui.leave)}
    </div>
  </section>`;
}

// The trader's card is the shop's, with one Buy button per offer (keys 1, 2,
// 3) in place of Buy; they all cost the same, so the price sits once above
// them and the buttons say only what they add. Leave joins them in one row
// rather than a column of its own, which a narrow card has no width for.
function renderTrade(
  pending: TradePending,
  state: GameState,
  m: Messages,
  blocked: BlockedReason | null,
): string {
  const trader = findEntityById(pending.traderId);
  if (trader?.kind !== 'trader') return '';
  const price = tradePrice(trader, state);
  const { gold } = state.player;
  const choices = trader.offers
    .map((offer, index) => {
      const key = index + 1;
      return `<button type="button" class="button button-fight" data-action="choose" data-index="${index}" data-offer-stat="${offer.stat}" aria-keyshortcuts="${key}">${ICONS.coin}${m.statLabels[offer.stat]} +${offer.amount} <kbd aria-hidden="true">${key}</kbd></button>`;
    })
    .join('');
  const after =
    blocked === 'not-enough-gold'
      ? `<span class="encounter-after encounter-refused" data-testid="blocked-reason" data-reason="not-enough-gold">${m.reasons['not-enough-gold']}</span>`
      : `<span class="encounter-after">${
          gold < price ? m.ui.youHave(gold) : m.ui.leavesYou(gold - price)
        }</span>`;
  return `<section class="encounter" data-kind="shop" data-testid="trade-prompt" aria-label="${m.ui.trade}">
    ${renderPortrait(entityAsset(trader, state), 'npc')}
    <div class="encounter-info">
      <div class="encounter-head"><span class="message-tag">${pick(m.shops, pending.traderId, m.ui.shop)}</span></div>
      <p class="encounter-cost"><span data-testid="trade-price" data-price="${price}">${m.ui.price(price)}</span> ${after}</p>
      <div class="encounter-choices">${choices}${cancelButton(m.ui.leave)}</div>
    </div>
  </section>`;
}

function renderPrompt(
  pending: PendingInteraction,
  state: GameState,
  m: Messages,
  blocked: BlockedReason | null,
): string {
  switch (pending.kind) {
    case 'combat':
      return renderEncounter(pending, state, m);
    case 'purchase':
      return renderPurchase(pending, state, m, blocked);
    case 'trade':
      return renderTrade(pending, state, m, blocked);
  }
}

function renderMessage(view: OverlayView, m: Messages): string {
  const { state, pending, effect, blocked, battle } = view;
  if (battle) return renderBattle(battle, state, m);
  const blockedHtml = blocked
    ? `<div class="message message-blocked" data-testid="blocked-reason" data-reason="${blocked}"><p class="message-text">${m.reasons[blocked]}</p></div>`
    : '';
  // A gold refusal in the shop or trader prompt takes the place of "you
  // have n" on the price line, so it is not repeated below the card.
  const onPriceLine =
    blocked === 'not-enough-gold' &&
    (pending?.kind === 'purchase' || pending?.kind === 'trade');
  // prompt must stay reachable (Fight/Cancel clickable) even while blocked,
  // or a failed input while pending soft-locks the interaction
  if (pending)
    return (
      renderPrompt(pending, state, m, blocked) +
      (onPriceLine ? '' : blockedHtml)
    );
  if (blocked) return blockedHtml + closeButton(m);
  const message = effect && effectMessage(effect, m);
  if (effect && message) {
    return `<div class="message" data-testid="effect" data-effect="${effect.kind}"${effectAttributes(effect)}>${effectPortrait(effect, state)}<div class="message-body"><span class="message-tag">${message.tag}</span><p class="message-text">${message.text}</p></div></div>${closeButton(m)}`;
  }
  return '';
}

// Stable attributes the e2e journeys read back instead of authored prose.
function effectAttributes(effect: ActionEffect): string {
  if (effect.kind === 'dialogue') return ` data-line="${effect.lineId}"`;
  if (effect.kind === 'latchGuarded')
    return ` data-remaining="${effect.remaining}"`;
  if (effect.kind === 'latchWired')
    return ` data-thrown="${effect.thrown}" data-total="${effect.total}"`;
  if (effect.kind === 'leverPulled') return ` data-thrown="${effect.thrown}"`;
  return '';
}

const SCROLLING_PANELS = ['.menu-body', '.hud-left'] as const;

export type SoundToggle = { readonly muted: boolean; toggleMuted(): void };

export class InteractionOverlay {
  // The menu (open, on which tab, asking to start over) is a view
  // preference, not game state, so it is never saved. The last view is kept
  // so the menu's keys can re-render on their own.
  private menuOpen = false;
  private menuTab: MenuTab = 'hero';
  private confirmingNewGame = false;
  private view: OverlayView | null = null;
  // Scroll positions outlive the DOM: every render replaces the panels.
  private readonly scrollTops = new Map<string, number>();

  constructor(
    private readonly root: HTMLElement,
    private readonly onInput: (input: InputCommand) => void,
    private readonly sound: SoundToggle,
    private readonly onLocaleChange: (locale: Locale) => void,
    private readonly onNewGame: () => void,
  ) {
    // Capture runs before the scene's own window listener, so an open menu
    // keeps every key from the map: no step, prompt or skip goes on under it.
    window.addEventListener('keydown', (event) => this.handleKey(event), true);
  }

  private handleKey(event: KeyboardEvent): void {
    // Enter on a focused HUD button (Tab reaches the Menu button) presses
    // that button; the scene would otherwise take it as Fight or Buy.
    const onButton =
      event.target instanceof HTMLButtonElement &&
      this.root.contains(event.target);
    if (this.menuOpen || (onButton && event.key === 'Enter'))
      event.stopPropagation();
    // Up and down on the travel tab must never scroll .menu-body (the
    // arrows' browser default under a focused row), a held key included,
    // so preventDefault comes before the repeat return. A repeat still
    // moves nothing.
    const direction = keyDirection(event);
    const travelMove =
      this.menuOpen &&
      this.menuTab === 'travel' &&
      !this.confirmingNewGame &&
      (direction === 'north' || direction === 'south');
    if (travelMove) event.preventDefault();
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.toLowerCase() === 'm') this.toggleSound();
    if (!this.menuOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeMenu();
      return;
    }
    // Left and right (or A and D) step through the tabs.
    if (direction === 'west' || direction === 'east') {
      event.preventDefault();
      const step = direction === 'east' ? 1 : MENU_TABS.length - 1;
      const index = MENU_TABS.indexOf(this.menuTab);
      this.showTab(MENU_TABS[(index + step) % MENU_TABS.length]!);
    }
    // Up and down (or W and S) move the focus between the travel tab's
    // rows that can be chosen, skipping disabled ones and wrapping; from
    // the tab itself Down goes to the first row and Up to the deepest.
    // Nothing on the other tabs or over the new-game question, whose
    // buttons keep their own focus.
    if (!travelMove) return;
    const rows = [
      ...this.root.querySelectorAll<HTMLButtonElement>(
        '[data-action="travel"]:not([disabled])',
      ),
    ];
    if (rows.length === 0) return;
    const current = rows.indexOf(document.activeElement as HTMLButtonElement);
    const step = direction === 'south' ? 1 : rows.length - 1;
    const next =
      current === -1
        ? rows[direction === 'south' ? 0 : rows.length - 1]!
        : rows[(current + step) % rows.length]!;
    next.focus();
  }

  // Escape opens the menu when nothing else takes it (WorldScene), or its
  // HUD button does.
  openMenu(): void {
    // No view means the invalid-save screen, which has no menu.
    if (!this.view || this.menuOpen) return;
    // A playing fight skips to its outcome, so no replay runs on under the
    // menu or into a new run. main re-renders at once, updating this.view.
    if (this.view.battle) this.onInput({ kind: 'cancel' });
    this.menuOpen = true;
    this.render(this.view);
    this.focusTab();
  }

  private closeMenu(): void {
    if (!this.view) return;
    this.menuOpen = false;
    this.confirmingNewGame = false;
    this.render(this.view);
  }

  private showTab(tab: MenuTab): void {
    if (!this.view) return;
    this.menuTab = tab;
    this.confirmingNewGame = false;
    this.scrollToTop('.menu-body');
    this.render(this.view);
    this.focusTab();
  }

  private askNewGame(): void {
    if (!this.view) return;
    this.confirmingNewGame = true;
    this.scrollToTop('.menu-body');
    this.render(this.view);
    this.root
      .querySelector<HTMLElement>('[data-action="keep-playing"]')
      ?.focus();
  }

  private startNewGame(): void {
    this.menuOpen = false;
    this.confirmingNewGame = false;
    this.menuTab = 'hero';
    this.scrollToTop(...SCROLLING_PANELS);
    this.onNewGame();
  }

  // What these panels show next reads from the top: the render keeps the
  // scroll it finds.
  private scrollToTop(
    ...selectors: readonly (typeof SCROLLING_PANELS)[number][]
  ): void {
    for (const selector of selectors) {
      const panel = this.root.querySelector(selector);
      if (panel) panel.scrollTop = 0;
    }
  }

  private focusTab(): void {
    this.root
      .querySelector<HTMLElement>(
        `[data-action="menu-tab"][aria-selected="true"]`,
      )
      ?.focus();
  }

  private toggleSound(): void {
    if (!this.view) return;
    this.sound.toggleMuted();
    this.render(this.view);
  }

  render(view: OverlayView): void {
    const { state, locale, pending, journal } = view;
    const m = MESSAGES[locale];
    this.view = view;
    // Every render replaces the panels, so keep their scroll positions and,
    // inside the menu, which control had focus.
    for (const selector of SCROLLING_PANELS) {
      const panel = this.root.querySelector(selector);
      if (panel) this.scrollTops.set(selector, panel.scrollTop);
    }
    const focused = menuFocus(this.root);
    const message = renderMessage(view, m);
    // An open menu makes the HUD under it inert, so Tab can't reach a
    // prompt's Fight or Buy button behind it.
    this.root.innerHTML = `
      <div class="hud-layer"${this.menuOpen ? ' inert' : ''}>
        <div class="hud-left">
          ${renderStatus(state, m, pending?.kind === 'combat' ? pending.preview.hpLoss : 0)}
          ${renderHowToPlay(state, m)}
        </div>
        ${renderLocation(state, m)}
        ${renderQuestTracker(journal, m)}
        <section class="panel log" data-testid="interaction" aria-label="${m.ui.messages}"${message ? '' : ' hidden'}><div class="log-body">${message}</div></section>
      </div>
      ${renderMenu(state, journal, m, { open: this.menuOpen, tab: this.menuTab, confirmingNewGame: this.confirmingNewGame, muted: this.sound.muted, locale })}`;
    for (const selector of SCROLLING_PANELS) {
      const panel = this.root.querySelector(selector);
      if (panel) panel.scrollTop = this.scrollTops.get(selector) ?? 0;
    }
    if (this.menuOpen && focused)
      this.root.querySelector<HTMLElement>(focused)?.focus();
    this.root
      .querySelector<HTMLButtonElement>('[data-action="confirm"]')
      ?.addEventListener('click', () => this.onInput({ kind: 'confirm' }));
    for (const button of this.root.querySelectorAll<HTMLButtonElement>(
      '[data-action="choose"]',
    ))
      button.addEventListener('click', () =>
        this.onInput({
          kind: 'choose',
          index: Number(button.dataset.index),
        }),
      );
    // Closing a message is a cancel with nothing pending, like Escape.
    for (const action of ['cancel', 'dismiss'])
      this.root
        .querySelector<HTMLButtonElement>(`[data-action="${action}"]`)
        ?.addEventListener('click', () => this.onInput({ kind: 'cancel' }));
    // Skip is a cancel mid-battle.
    onPress(this.root.querySelector('[data-action="skip"]'), () =>
      this.onInput({ kind: 'cancel' }),
    );
    this.bindMenu();
  }

  private bindMenu(): void {
    const on = (action: string, handler: (button: HTMLElement) => void) => {
      for (const button of this.root.querySelectorAll<HTMLElement>(
        `[data-action="${action}"]`,
      ))
        button.addEventListener('click', () => handler(button));
    };
    // Mid-battle the Menu button is redrawn every blow, like Skip.
    const menuButton = this.root.querySelector<HTMLElement>(
      '[data-action="open-menu"]',
    );
    if (this.view?.battle) onPress(menuButton, () => this.openMenu());
    else menuButton?.addEventListener('click', () => this.openMenu());
    on('close-menu', () => this.closeMenu());
    on('menu-tab', (button) => this.showTab(button.dataset.tab as MenuTab));
    // A chosen row closes the menu, then jumps: a refusal (a prompt is
    // open) leaves the prompt on the map, as after a refused step.
    on('travel', (button) => {
      this.closeMenu();
      this.onInput({ kind: 'travel', mapId: button.dataset.mapId as MapId });
    });
    on('new-game', () => this.askNewGame());
    on('keep-playing', () => this.closeMenu());
    on('erase-run', () => this.startNewGame());
    on('toggle-sound', () => this.toggleSound());
    on('next-locale', () => {
      if (this.view) this.onLocaleChange(nextLocale(this.view.locale));
    });
    // A click on the dimmed map around the menu closes it.
    const backdrop = this.root.querySelector<HTMLElement>('.menu-backdrop');
    backdrop?.addEventListener('click', (event) => {
      if (event.target === backdrop) this.closeMenu();
    });
  }

  renderInvalidSave(locale: Locale, onReset: () => void): void {
    const { ui } = MESSAGES[locale];
    this.view = null;
    this.root.innerHTML = `
      <section class="panel invalid-save" data-testid="invalid-save" aria-label="${ui.invalidSave}">
        <h2 class="panel-title">${ui.invalidSaveTitle}</h2>
        <p>${ui.invalidSaveBody}</p>
        <button type="button" class="button button-fight" data-action="reset">${ui.resetSave}</button>
      </section>`;
    this.root
      .querySelector<HTMLButtonElement>('[data-action="reset"]')
      ?.addEventListener('click', () => onReset());
  }
}

// A battle redraws the HUD every blow, which can swap a button between a
// press and its release. Browsers differ on whether that loses the click, so
// the button acts on press. A touch must also cancel the click that would
// follow, or it lands on whatever is under the finger by then: the open
// menu's backdrop would close the menu again. A keyboard click still counts.
function onPress(button: HTMLElement | null, act: () => void): void {
  button?.addEventListener(
    'touchstart',
    (event) => {
      event.preventDefault();
      act();
    },
    { passive: false },
  );
  button?.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    // Else the press goes on to take focus from whatever act() gave it.
    event.preventDefault();
    act();
  });
  button?.addEventListener('click', act);
}

// The control inside the menu that has focus, as a selector its
// replacement will match after the next render (a travel row by its map
// id, so the rows' order can change between renders).
function menuFocus(root: HTMLElement): string | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !active.closest('.menu')) return null;
  if (!root.contains(active) || !active.dataset.action) return null;
  const tab = active.dataset.tab ? `[data-tab="${active.dataset.tab}"]` : '';
  const mapId = active.dataset.mapId
    ? `[data-map-id="${active.dataset.mapId}"]`
    : '';
  return `[data-action="${active.dataset.action}"]${tab}${mapId}`;
}
