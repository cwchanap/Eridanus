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
// `! ` prefix), the width estimate `labelFontSize` falls back to when the
// caller does not measure the text.
export const ESTIMATED_EM_PER_CHAR = 0.62;
const PAD_EM = 0.25;
// Below the floor the box is squeezed anyway, so thinner side padding
// buys the characters room to stay readable.
const TIGHT_PAD_EM = 0.1;
// The margin kept clear of the tile's edge on each side, in CSS px.
const EDGE_CSS = 1;

// What the label says: the forecast's expected loss, with `!` when losing
// is a real chance (the same check the prompt's warning uses, so they
// always agree) and `✕` when the fight is refused.
export function fightLabel(preview: CombatPreview): FightLabel {
  if (!preview.winnable) return { text: '✕', tone: 'refused' };
  if (hasRealLossChance(preview))
    return { text: `! ${preview.hpLoss}`, tone: 'risky' };
  return { text: `${preview.hpLoss}`, tone: 'safe' };
}

// The label's side padding in em, for the size it will be drawn at:
// normal until the size dips below the floor, tight while it shrinks.
// WorldScene draws the same, so the drawn box keeps the fit.
export function labelPaddingEm(fontSizeCss: number): number {
  return fontSizeCss < MIN_LABEL_CSS ? TIGHT_PAD_EM : PAD_EM;
}

// The label's font size in CSS px: a share of the tile on screen, capped
// at the largest size whose box (plus its padding and the edge margins)
// stays inside the tile — so it scales with the map but shrinks where a
// tile is too narrow, as on 683×325. `textEm` is the text's own width in
// em; the default estimates it from the character count, and WorldScene
// passes the width the browser measures.
export function labelFontSize(
  text: string,
  zoom: number,
  pixelRatio: number,
  textEm: number = ESTIMATED_EM_PER_CHAR * text.length,
): number {
  const tileCss = (TILE_SIZE * zoom) / pixelRatio;
  const share = Math.max(MIN_LABEL_CSS, tileCss * LABEL_TILE_FRACTION);
  const fitWith = (paddingEm: number) =>
    (tileCss - 2 * EDGE_CSS) / (textEm + 2 * paddingEm);
  const size = Math.min(share, fitWith(PAD_EM));
  // Shrinking below the floor anyway, so retry with the tight padding the
  // label will then be drawn with.
  if (size >= MIN_LABEL_CSS) return size;
  return Math.min(share, fitWith(labelPaddingEm(size)));
}
