import { hasRealLossChance } from '../game/combat';
import type { CombatPreview } from '../game/types';
import { TILE_SIZE } from './assets';

// The fight-cost label a living enemy wears at the foot of its tile. The
// tone picks LABEL_STYLE's colours; WorldScene only draws the result.
export type FightLabel = Readonly<{
  text: string;
  tone: 'safe' | 'risky' | 'refused';
}>;

// The mockups' palette, as data WorldScene draws from: `box`/`boxAlpha`
// fill the rounded rectangle — safe sits on translucent dark, risky on
// opaque red, refused on the same translucent dark. The ink colour is
// not here: it depends on the fitted size, so `fitLabel`/`fitFightLabel`
// report it (`color`) by `labelColor`'s rule.
export const LABEL_STYLE: Readonly<
  Record<FightLabel['tone'], { box: number; boxAlpha: number }>
> = {
  safe: { box: 0x080b14, boxAlpha: 0.86 },
  risky: { box: 0x8c2a1c, boxAlpha: 1 },
  refused: { box: 0x080b14, boxAlpha: 0.86 },
};

// The mockups' ink colours: safe text is warm white on the desktop's
// 16 px labels and plain white once a label drops below 16 px (both
// mockup pictures say so); risky shouts white on the red box at every
// size; refused stays salmon.
export function labelColor(tone: FightLabel['tone'], fontSize: number): string {
  switch (tone) {
    case 'safe':
      return fontSize < 16 ? '#ffffff' : '#fff4d8';
    case 'risky':
      return '#ffffff';
    case 'refused':
      return '#ff8a7a';
  }
}

// The family every fight-cost label is drawn (and measured) with: the
// body font of src/styles.css, probe and Text from the same string.
export const LABEL_FONT_FAMILY =
  'system-ui, -apple-system, "Segoe UI", sans-serif';

// The canvas the measuring helpers probe, cut down to what they touch; the
// real 2D context satisfies it, and so does a plain object in tests —
// measureText's return is the structural subset of TextMetrics they read.
export type MeasureContext = Pick<CanvasRenderingContext2D, 'font'> & {
  measureText: (
    text: string,
  ) => Pick<
    TextMetrics,
    | 'width'
    | 'actualBoundingBoxAscent'
    | 'actualBoundingBoxDescent'
    | 'fontBoundingBoxAscent'
    | 'fontBoundingBoxDescent'
  >;
};

// A text's ink box and font box in em: where its glyphs sit on the
// baseline, and where the font puts the baseline in its line box.
export type TextInk = Readonly<{
  ascent: number;
  descent: number;
  fontAscent: number;
  fontDescent: number;
}>;

// The text's advance width in em, from the 100 px bold probe; the
// per-character guess covers contexts without a canvas (unit tests).
export function textEm(ctx: MeasureContext | null, text: string): number {
  if (!ctx) return 0.6 * text.length;
  ctx.font = `bold 100px ${LABEL_FONT_FAMILY}`;
  return ctx.measureText(text).width / 100;
}

// The same probe also reads the text's ink box and font box (em), so the
// label can hang by its ink; the constants cover contexts without a
// canvas (unit tests).
export function textInk(ctx: MeasureContext | null, text: string): TextInk {
  if (!ctx)
    return { ascent: 0.72, descent: 0, fontAscent: 0.9, fontDescent: 0.22 };
  ctx.font = `bold 100px ${LABEL_FONT_FAMILY}`;
  const metrics = ctx.measureText(text);
  return {
    ascent: metrics.actualBoundingBoxAscent / 100,
    descent: metrics.actualBoundingBoxDescent / 100,
    fontAscent: metrics.fontBoundingBoxAscent / 100,
    fontDescent: metrics.fontBoundingBoxDescent / 100,
  };
}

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
// The mockups' minimum box width as a share of the tile (the CSS
// min-width:30px at the 96 px tile): a one-digit box keeps it even where
// its text is narrower, and the text stays centred in the box.
const MIN_WIDTH_FRACTION = 0.3125;
// The margin kept clear of the tile's edge on each side scales with the
// tile (1 px from 25 px tiles up, thinner below).
const EDGE_FRACTION = 0.04;
const MAX_EDGE_CSS = 1;

// What the label says: the forecast's expected loss, with `!` when losing
// is a real chance (the same check the prompt's warning uses, so they
// always agree) and `✕` when the fight is refused.
export function fightLabel(preview: CombatPreview): FightLabel {
  if (!preview.winnable) return { text: '✕', tone: 'refused' };
  if (hasRealLossChance(preview))
    return { text: `! ${preview.hpLoss}`, tone: 'risky' };
  return { text: `${preview.hpLoss}`, tone: 'safe' };
}

// The size a label fits its tile at, with the padding, radius, box width
// and ink colour of the label that was sized — the scene draws all of
// them, so the box it draws is the box that was sized. The font scales
// with the square root of the tile from the desktop's 16 px at 96 px,
// holds an 11 px floor while the tile has room for one, and shrinks to
// fit only when it would not: the box (max(minWidth, fontSize*textEm +
// 2*padX) wide, fontSize + 2*padY tall) stays inside the edged tile on
// both axes, at every size — reproducing the mockups: 16 px at 96 px
// tiles, 11 px at 44.4 px, ≈6.6 px at 16.1 px. `textEm` is the text's
// own advance width in em, measured in the browser. `width` carries the
// mockups' minimum: max(0.3125 × tile, text + padding), text centred.
// `color` is the safe ink at the fitted size (`labelColor`); the
// tone-blind `fitLabel` cannot know a label's tone, so `fitFightLabel`
// re-tones it.
export function fitLabel(
  text: string,
  zoom: number,
  pixelRatio: number,
  textEm: number,
): {
  fontSize: number;
  padX: number;
  padY: number;
  radius: number;
  width: number;
  color: string;
} {
  const tileCss = (TILE_SIZE * zoom) / pixelRatio;
  const edge = Math.min(MAX_EDGE_CSS, EDGE_FRACTION * tileCss);
  const padX = PAD_X_FRACTION * tileCss;
  const padY = Math.min(MAX_PAD_Y_CSS, PAD_Y_FRACTION * tileCss);
  const radius = Math.min(MAX_RADIUS_CSS, RADIUS_FRACTION * tileCss);
  const fitWidth = (tileCss - 2 * edge - 2 * padX) / textEm;
  const fitHeight = tileCss - 2 * edge - 2 * padY;
  const scaled = DESKTOP_FONT_CSS * Math.sqrt(tileCss / DESKTOP_TILE_CSS);
  // The 11 px floor holds only while an 11 px box still fits half the
  // edged tile; below that the floor would swamp the tile and the
  // square-root size stands alone (the mockups' ≈6.5 px on 16 px tiles).
  const floor =
    2 * (MIN_LABEL_CSS + 2 * padY) <= tileCss - 2 * edge
      ? Math.max(scaled, MIN_LABEL_CSS)
      : scaled;
  const fontSize = Math.min(floor, fitWidth, fitHeight);
  const width = Math.max(
    MIN_WIDTH_FRACTION * tileCss,
    fontSize * textEm + 2 * padX,
  );
  return {
    fontSize,
    padX,
    padY,
    radius,
    width,
    color: labelColor('safe', fontSize),
  };
}

// What the scene draws for a label: `fitLabel` on its exact text — the
// space in `! 388` stays, whatever the tile — with the ink re-toned for
// the label's own tone at the fitted size.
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
  width: number;
  color: string;
} {
  const fit = fitLabel(label.text, zoom, pixelRatio, textEm(label.text));
  return {
    text: label.text,
    tone: label.tone,
    ...fit,
    color: labelColor(label.tone, fit.fontSize),
  };
}

// The ink, not Phaser's line box, hangs the text: the baseline sits
// ink.fontAscent / (ink.fontAscent + ink.fontDescent) of Phaser's own
// texture height below its top, and the ink's centre sits (ascent −
// descent) / 2 em above that baseline, so origin (0.5, 0) drops the
// texture this far above the box's vertical centre. `fontSizeCss` is the
// fitted CSS size; `textureHeightCss` Phaser's text height scaled back to
// CSS px.
export function inkCentreCss(
  ink: TextInk,
  fontSizeCss: number,
  textureHeightCss: number,
): number {
  return (
    textureHeightCss * (ink.fontAscent / (ink.fontAscent + ink.fontDescent)) -
    ((ink.ascent - ink.descent) / 2) * fontSizeCss
  );
}

// The rounded box behind a label, in world units: as wide as the fit was
// (its minimum already included), tall enough for the font plus its
// top/bottom padding, hung from the tile's bottom centre by its own
// height.
export function labelBox(
  fit: { width: number; fontSize: number; padY: number; radius: number },
  centreX: number,
  bottomY: number,
  toWorld: (css: number) => number,
): {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
} {
  const width = toWorld(fit.width);
  const height = toWorld(fit.fontSize + 2 * fit.padY);
  return {
    left: centreX - width / 2,
    top: bottomY - height,
    width,
    height,
    radius: toWorld(fit.radius),
  };
}

// The font-box metrics Phaser's text style takes, at the device font size
// the texture is created at, so its texture puts the baseline exactly
// where `inkCentreCss`'s arithmetic reads it.
export function phaserMetrics(
  ink: TextInk,
  fontSizeDevice: number,
): { ascent: number; descent: number; fontSize: number } {
  return {
    ascent: ink.fontAscent * fontSizeDevice,
    descent: ink.fontDescent * fontSizeDevice,
    fontSize: (ink.fontAscent + ink.fontDescent) * fontSizeDevice,
  };
}
