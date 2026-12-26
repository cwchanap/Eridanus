import { hasRealLossChance } from '../game/combat';
import type { CombatPreview } from '../game/types';
import { TILE_SIZE } from './assets';

// The fight-cost label a living enemy wears at the foot of its tile. The
// tone picks LABEL_STYLE's colours; WorldScene only draws the result.
export type FightLabel = Readonly<{
  text: string;
  tone: 'safe' | 'risky' | 'refused';
}>;

// Plain data, so the scene stays a renderer: safe is white on dark, risky
// shouts white on red, refused is red on dark.
export const LABEL_STYLE: Readonly<
  Record<FightLabel['tone'], { color: string; backgroundColor: string }>
> = {
  safe: { color: '#f4f1e8', backgroundColor: '#140c08' },
  risky: { color: '#ffffff', backgroundColor: '#c23b2e' },
  refused: { color: '#ef6a5c', backgroundColor: '#140c08' },
};

// The smallest text worth reading: below this a label says nothing, so it
// holds here while the tile has room.
const MIN_LABEL_CSS = 11;
// The label's share of its tile at 3× zoom: big enough to read, small
// enough to leave the sprite under it visible.
const LABEL_TILE_FRACTION = 0.17;
// The label's box: about 0.62 em per character (Cinzel digits and the
// `! ` prefix), the width estimate `fitLabel` falls back to when the
// caller does not measure the text.
export const ESTIMATED_EM_PER_CHAR = 0.62;
const PAD_EM = 0.25;
// Below the floor the box is squeezed anyway, so thinner side padding
// buys the characters room to stay readable.
const TIGHT_PAD_EM = 0.1;
// The margin kept clear of the tile's edge on each side, in CSS px.
const EDGE_CSS = 1;
// The drawn box's height in em: Cinzel's ~1.3 em ascent+descent plus the
// 0.16 em the scene pads above and below, with rounding slack — the
// height bound keeps even a one-character label inside its tile.
export const LABEL_HEIGHT_EM = 1.5;

// What the label says: the forecast's expected loss, with `!` when losing
// is a real chance (the same check the prompt's warning uses, so they
// always agree) and `✕` when the fight is refused.
export function fightLabel(preview: CombatPreview): FightLabel {
  if (!preview.winnable) return { text: '✕', tone: 'refused' };
  if (hasRealLossChance(preview))
    return { text: `! ${preview.hpLoss}`, tone: 'risky' };
  return { text: `${preview.hpLoss}`, tone: 'safe' };
}

// The size a label fits its tile at, with the padding it was fitted
// with — the scene draws both, so the box it draws is the box that was
// sized. The size never exceeds the tile's share, its width (text plus
// side padding) or its height (`LABEL_HEIGHT_EM`) within the edge
// margins, so it scales with the map but shrinks where a tile is too
// small, as on 683×325. `textEm` is the text's own width in em; the
// default estimates it from the character count, and WorldScene passes
// the width the browser measures.
export function fitLabel(
  text: string,
  zoom: number,
  pixelRatio: number,
  textEm: number = ESTIMATED_EM_PER_CHAR * text.length,
): { fontSize: number; paddingEm: number } {
  const tileCss = (TILE_SIZE * zoom) / pixelRatio;
  const share = Math.max(MIN_LABEL_CSS, tileCss * LABEL_TILE_FRACTION);
  const safe = tileCss - 2 * EDGE_CSS;
  const fitWith = (paddingEm: number) =>
    Math.min(share, safe / (textEm + 2 * paddingEm), safe / LABEL_HEIGHT_EM);
  const size = fitWith(PAD_EM);
  // Shrinking below the floor anyway, so retry with the tight padding and
  // return that pairing, not a size refitted with the other padding.
  if (size >= MIN_LABEL_CSS) return { fontSize: size, paddingEm: PAD_EM };
  return { fontSize: fitWith(TIGHT_PAD_EM), paddingEm: TIGHT_PAD_EM };
}

// What the scene draws for a label: `fitLabel` on its text, and — when
// that fit cannot reach the floor size and the text carries a space —
// the compact form (the space dropped: `! 388` → `!388`) when it fits
// larger. `fightLabel` still produces the normal text; the compact form
// is only ever a drawing-time decision.
export function fitFightLabel(
  label: FightLabel,
  zoom: number,
  pixelRatio: number,
  textEm: (text: string) => number,
): {
  text: string;
  tone: FightLabel['tone'];
  fontSize: number;
  paddingEm: number;
} {
  const fitted = fitLabel(label.text, zoom, pixelRatio, textEm(label.text));
  const drawn = { text: label.text, tone: label.tone, ...fitted };
  if (fitted.fontSize >= MIN_LABEL_CSS || !label.text.includes(' '))
    return drawn;
  const compact = label.text.replace(' ', '');
  const alternative = fitLabel(compact, zoom, pixelRatio, textEm(compact));
  return alternative.fontSize > fitted.fontSize
    ? { text: compact, tone: label.tone, ...alternative }
    : drawn;
}
