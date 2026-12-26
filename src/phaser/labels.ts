import { hasRealLossChance } from '../game/combat';
import type { CombatPreview } from '../game/types';
import { TILE_SIZE } from './assets';

// The fight-cost label a living enemy wears at the foot of its tile. The
// tone picks LABEL_STYLE's colours; WorldScene only draws the result.
export type FightLabel = Readonly<{
  text: string;
  tone: 'safe' | 'risky' | 'refused';
}>;

// The mockups' palette, as data WorldScene draws from: `color` styles the
// Phaser Text, `box`/`boxAlpha` fill its rounded rectangle — safe is warm
// white on translucent dark, risky shouts white on opaque red, refused is
// salmon on the same translucent dark.
export const LABEL_STYLE: Readonly<
  Record<FightLabel['tone'], { color: string; box: number; boxAlpha: number }>
> = {
  safe: { color: '#fff4d8', box: 0x080b14, boxAlpha: 0.86 },
  risky: { color: '#ffffff', box: 0x8c2a1c, boxAlpha: 1 },
  refused: { color: '#ff8a7a', box: 0x080b14, boxAlpha: 0.86 },
};

// The mockups' desktop tile: every label size scales down from it by
// sqrt(tileCss / 96).
const DESKTOP_TILE_CSS = 96;
// The font the mockups draw on that tile.
const DESKTOP_FONT_CSS = 16;
// Labels never drop below this while the tile has room for one (the
// mockups' small-window caption); smaller tiles get the square-root size.
const MIN_LABEL_CSS = 11;
// The box's side padding as a share of the tile (MEASUREMENTS.md: the
// padding scales with the tile — the desktop's fixed 7 px would not fit
// the small windows' boxes).
const PAD_X_FRACTION = 0.073;
// The box's top/bottom padding as a share of the tile.
const PAD_Y_FRACTION = 0.0625;
// The box's corner radius as a share of the tile.
const RADIUS_FRACTION = 0.052;
// The desktop caps on the fractions: the mockup's CSS pads 3 px
// top/bottom and rounds 5 px corners at the 96 px tile.
const MAX_PAD_Y_CSS = 3;
const MAX_RADIUS_CSS = 5;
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

// The size a label fits its tile at, with the padding and radius of the
// box that was sized — the scene draws both, so the box it draws is the
// box that was sized. The font scales with the square root of the tile
// from the desktop's 16 px at 96 px, holds an 11 px floor while the tile
// has room for one, and shrinks to fit only when it would not: the box
// (fontSize*textEm + 2*padX wide, fontSize + 2*padY tall) stays inside
// the edged tile on both axes, at every size — reproducing the mockups:
// 16 px at 96 px tiles, 11 px at 44.4 px, ≈6.6 px at 16.1 px. `textEm`
// is the text's own advance width in em, measured in the browser.
export function fitLabel(
  text: string,
  zoom: number,
  pixelRatio: number,
  textEm: number,
): { fontSize: number; padX: number; padY: number; radius: number } {
  const tileCss = (TILE_SIZE * zoom) / pixelRatio;
  const padX = PAD_X_FRACTION * tileCss;
  const padY = Math.min(MAX_PAD_Y_CSS, PAD_Y_FRACTION * tileCss);
  const radius = Math.min(MAX_RADIUS_CSS, RADIUS_FRACTION * tileCss);
  const fitWidth = (tileCss - 2 * EDGE_CSS - 2 * padX) / textEm;
  const fitHeight = tileCss - 2 * EDGE_CSS - 2 * padY;
  const scaled = DESKTOP_FONT_CSS * Math.sqrt(tileCss / DESKTOP_TILE_CSS);
  // The 11 px floor holds only while an 11 px box still fits half the
  // edged tile; below that the floor would swamp the tile and the
  // square-root size stands alone (the mockups' ≈6.5 px on 16 px tiles).
  const floor =
    2 * (MIN_LABEL_CSS + 2 * padY) <= tileCss - 2 * EDGE_CSS
      ? Math.max(scaled, MIN_LABEL_CSS)
      : scaled;
  const fontSize = Math.min(floor, fitWidth, fitHeight);
  return { fontSize, padX, padY, radius };
}

// What the scene draws for a label: `fitLabel` on its exact text — the
// space in `! 388` stays, whatever the tile.
export function fitFightLabel(
  label: FightLabel,
  zoom: number,
  pixelRatio: number,
  textEm: (text: string) => number,
): {
  text: string;
  tone: FightLabel['tone'];
  fontSize: number;
  padX: number;
  padY: number;
  radius: number;
} {
  return {
    text: label.text,
    tone: label.tone,
    ...fitLabel(label.text, zoom, pixelRatio, textEm(label.text)),
  };
}
