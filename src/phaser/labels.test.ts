import { describe, expect, it } from 'vitest';
import { hasRealLossChance, previewCombat } from '../game/combat';
import { findEntityById } from '../game/content';
import type { PlayerStats } from '../game/types';
import { TILE_SIZE } from './assets';
import {
  LABEL_FONT_FAMILY,
  fightLabel,
  fitFightLabel,
  fitLabel,
  inkCentreCss,
  labelBox,
  phaserMetrics,
  textEm,
  textInk,
  type MeasureContext,
  type TextInk,
} from './labels';

// The hero the deep floors are priced for. Against the Core Guardian the
// spec pins `! 122` on the map and "38% chance to lose" in the prompt.
const GEARED: PlayerStats = {
  hp: 139,
  attack: 37,
  defense: 35,
  agility: 5,
  gold: 0,
};
// A hero far above a fight, so losing it is a fluke but it still costs HP.
const HARDY: PlayerStats = {
  hp: 2000,
  attack: 50,
  defense: 20,
  agility: 5,
  gold: 0,
};

// The zoom that draws one tile `tileCss` CSS px wide at `ratio`.
const tileZoom = (tileCss: number, ratio: number): number =>
  (tileCss * ratio) / TILE_SIZE;

// The body font's label widths in em (the `bold 100px` probe WorldScene
// itself measures with): digits ≈ 0.56 and `! ` ≈ 0.58 per the mockups'
// Segoe-class metrics, with `! 56` ≈ 1.70 and `! 388` ≈ 2.28 as the last
// full e2e run's labels index recorded. A headless measureText one-off on
// this machine resolves system-ui to a wider fallback (digits 0.6958,
// `! 388` 2.89); the scene always measures the live font at runtime, so
// these pins feed the unit fixtures only.
const MEASURED_EM: Record<string, number> = {
  '✕': 0.8,
  '5': 0.56,
  '12': 1.12,
  '13': 1.12,
  '! 56': 1.7,
  '! 122': 2.26,
  '! 388': 2.28,
};
const emOf = (text: string): number => MEASURED_EM[text] ?? 0.62 * text.length;

// A plain object satisfies MeasureContext structurally: the 100 px probe
// measures each text at its recorded em, with the mockups' ink and font
// boxes (72/4 and 90/22 at 100 px).
const stubMeasure = (): MeasureContext => ({
  font: '',
  measureText: (text: string) => ({
    width: 100 * emOf(text),
    actualBoundingBoxAscent: 72,
    actualBoundingBoxDescent: 4,
    fontBoundingBoxAscent: 90,
    fontBoundingBoxDescent: 22,
  }),
});

// The ink those boxes report in em, as the drawing arithmetic takes it.
const INK: TextInk = {
  ascent: 0.72,
  descent: 0,
  fontAscent: 0.9,
  fontDescent: 0.22,
};

describe('fightLabel', () => {
  it('shows ✕ for a fight the hero cannot hurt', () => {
    const preview = previewCombat(GEARED, {
      hp: 1000,
      attack: 10,
      defense: 999,
      agility: 1,
    });
    if (preview.winnable) throw new Error('expected a refused fight');
    expect(fightLabel(preview)).toEqual({ text: '✕', tone: 'refused' });
  });

  it('shows ✕ for a fight that costs all the hero’s HP', () => {
    const preview = previewCombat(GEARED, {
      hp: 50,
      attack: 999,
      defense: 0,
      agility: 1,
    });
    if (preview.winnable) throw new Error('expected a refused fight');
    expect(fightLabel(preview)).toEqual({ text: '✕', tone: 'refused' });
  });

  it('reads ! 122 on the Core Guardian for the geared hero', () => {
    const guardian = findEntityById('floor5-core-guardian');
    if (guardian?.kind !== 'enemy')
      throw new Error('expected the Core Guardian enemy');
    const preview = previewCombat(GEARED, guardian.stats);
    if (!preview.winnable) throw new Error('expected a winnable fight');
    expect(preview.hpLoss).toBe(122);
    expect(hasRealLossChance(preview)).toBe(true);
    expect(fightLabel(preview)).toEqual({ text: '! 122', tone: 'risky' });
  });

  it('shows the expected loss alone when losing is a fluke', () => {
    const preview = previewCombat(HARDY, {
      hp: 80,
      attack: 60,
      defense: 10,
      agility: 1,
    });
    if (!preview.winnable) throw new Error('expected a winnable fight');
    expect(preview.hpLoss).toBe(32);
    expect(preview.lossChance).toBe(0);
    expect(hasRealLossChance(preview)).toBe(false);
    expect(fightLabel(preview)).toEqual({ text: '32', tone: 'safe' });
  });
});

describe('fitLabel', () => {
  it('matches the mockup at the 96 px tile: 16 px font, 3/7 padding, radius ≈ 5', () => {
    const fit = fitLabel('13', tileZoom(96, 1), 1, MEASURED_EM['13']);
    expect(fit.fontSize).toBe(16);
    expect(fit.padX).toBeCloseTo(7.008, 9);
    expect(fit.padY).toBe(3);
    expect(fit.radius).toBeCloseTo(4.992, 9); // 0.052 × 96 ≈ the mockup's 5 px
    expect(fit.fontSize * MEASURED_EM['13'] + 2 * fit.padX).toBeCloseTo(
      31.936,
      9,
    );
    expect(fit.fontSize + 2 * fit.padY).toBe(22);
    // The mockup's min-width: the two-digit box is text-limited but the
    // one-digit box holds the 30 px floor exactly.
    expect(fit.width).toBeCloseTo(31.936, 9);
    expect(fit.width).toBeGreaterThanOrEqual(30);
    const one = fitLabel('5', tileZoom(96, 1), 1, MEASURED_EM['5']);
    expect(one.width).toBe(30);
    // Desktop ink is warm; below 16 px it turns plain white.
    expect(fit.color).toBe('#fff4d8');
  });

  it('holds the 11 px floor on the 44.4 px tile of 400×844', () => {
    const fit = fitLabel('13', tileZoom(44.4, 2), 2, MEASURED_EM['13']);
    expect(fit.fontSize).toBe(11);
    expect(fit.padY).toBeCloseTo(2.775, 9);
    expect(fit.fontSize + 2 * fit.padY).toBeCloseTo(16.55, 9);
    // The mockup's boxes there: one-digit ≈ 13.9 (the 0.3125 minimum),
    // two-digit 18.8 (text + 2×padX, text-limited).
    expect(fit.width).toBeCloseTo(18.8024, 6);
    const one = fitLabel('5', tileZoom(44.4, 2), 2, MEASURED_EM['5']);
    expect(one.width).toBeCloseTo(13.875, 6);
    expect(one.color).toBe('#ffffff');
  });

  it('fits ! 122 on a 16.1 px tile at the scaled edge', () => {
    const tileCss = 16.1;
    const edge = Math.min(1, 0.04 * tileCss);
    const fit = fitLabel(
      '! 122',
      tileZoom(tileCss, 1),
      1,
      MEASURED_EM['! 122'],
    );
    // Width-limited: the box fills exactly the edged tile (the ruling's
    // ≈5.6 px / ≈15.1 px box, to the formula's exact output).
    expect(fit.fontSize).toBeCloseTo(5.51, 1);
    expect(fit.width).toBeCloseTo(14.81, 1);
    expect(fit.width).toBeLessThanOrEqual(tileCss - 2 * edge + 1e-9);
    expect(fit.width).toBeGreaterThanOrEqual(0.3125 * tileCss);
    // Below 16 px every ink is plain white, risky included.
    expect(fit.color).toBe('#ffffff');
  });

  it('follows the square root on the 16.14 px tile of 683×325', () => {
    const tileCss = 16.14;
    const fit = fitLabel('5', tileZoom(tileCss, 1), 1, MEASURED_EM['5']);
    expect(fit.fontSize).toBeCloseTo(6.56, 2);
    // The wide risky label is fit-limited below the square-root size, and
    // its box stays inside the tile on both axes.
    const wide = fitLabel(
      '! 388',
      tileZoom(tileCss, 1),
      1,
      MEASURED_EM['! 388'],
    );
    expect(wide.fontSize).toBeLessThan(fit.fontSize);
    expect(
      wide.fontSize * MEASURED_EM['! 388'] + 2 * wide.padX,
    ).toBeLessThanOrEqual(tileCss - 2 * Math.min(1, 0.04 * tileCss) + 1e-9);
    expect(wide.fontSize + 2 * wide.padY).toBeLessThanOrEqual(
      tileCss - 2 * Math.min(1, 0.04 * tileCss) + 1e-9,
    );
  });

  it('keeps every fitted label inside its tile, at every width and size', () => {
    // textEm 0.6…2.4 in 0.05 steps × tileCss 12…100 in 0.5 steps × DPR
    // 1, 1.1, 2: the box (fontSize*textEm + 2*padX by fontSize + 2*padY)
    // sits inside tileCss − 2*edge (edge = min(1, 0.04 × tileCss)) on
    // both axes, and the
    // size stays at the 11 px floor whenever the tile has room for it —
    // an 11 px box that fits and takes at most half the edged tile.
    for (let e = 12; e <= 48; e++) {
      const textEm = e * 0.05;
      for (let t = 24; t <= 200; t++) {
        const tileCss = t * 0.5;
        for (const ratio of [1, 1.1, 2]) {
          const { fontSize, padX, padY, width } = fitLabel(
            '7',
            (tileCss * ratio) / TILE_SIZE,
            ratio,
            textEm,
          );
          // The edge margin scales with the tile (min(1, 0.04 × tile)).
          const edge = Math.min(1, 0.04 * tileCss);
          expect(fontSize * textEm + 2 * padX).toBeLessThanOrEqual(
            tileCss - 2 * edge + 1e-9,
          );
          expect(fontSize + 2 * padY).toBeLessThanOrEqual(
            tileCss - 2 * edge + 1e-9,
          );
          // The reported box: at least the mockup's 0.3125 minimum, never
          // past the edged tile, never narrower than its own text.
          expect(width).toBeGreaterThanOrEqual(0.3125 * tileCss - 1e-9);
          expect(width).toBeLessThanOrEqual(tileCss - 2 * edge + 1e-9);
          expect(width).toBeGreaterThanOrEqual(
            fontSize * textEm + 2 * padX - 1e-9,
          );
          if (
            2 * (11 + 2 * padY) <= tileCss - 2 * edge + 1e-9 &&
            11 * textEm + 2 * padX <= tileCss - 2 * edge + 1e-9
          ) {
            expect(fontSize).toBeGreaterThanOrEqual(11 - 1e-9);
          }
        }
      }
    }
  });
});

describe('fitFightLabel', () => {
  it('keeps the space: ! 388 stays ! 388, at every tile', () => {
    for (const tileCss of [96, 44.4, 16.14]) {
      const fitted = fitFightLabel(
        { text: '! 388', tone: 'risky' },
        tileZoom(tileCss, 1),
        1,
        emOf,
      );
      expect(fitted.text).toBe('! 388');
      expect(fitted.tone).toBe('risky');
      expect(fitted.radius).toBeGreaterThan(0);
    }
  });

  it('reports the text colour by tone and size', () => {
    // Safe ink is warm at the desktop's 16 px and plain white below it.
    expect(
      fitFightLabel({ text: '5', tone: 'safe' }, tileZoom(96, 1), 1, emOf)
        .color,
    ).toBe('#fff4d8');
    expect(
      fitFightLabel({ text: '5', tone: 'safe' }, tileZoom(44.4, 2), 2, emOf)
        .color,
    ).toBe('#ffffff');
    // Risky shouts white on red at every size; refused stays salmon.
    expect(
      fitFightLabel({ text: '! 122', tone: 'risky' }, tileZoom(96, 1), 1, emOf)
        .color,
    ).toBe('#ffffff');
    expect(
      fitFightLabel({ text: '✕', tone: 'refused' }, tileZoom(44.4, 2), 2, emOf)
        .color,
    ).toBe('#ff8a7a');
    // The reported width carries the mockup's minimum: a refused ✕ at
    // 96 px is far narrower than 30 px, so the box holds 30.
    const refused = fitFightLabel(
      { text: '✕', tone: 'refused' },
      tileZoom(96, 1),
      1,
      emOf,
    );
    expect(refused.width).toBe(30);
  });
});

describe('textEm', () => {
  it('measures with the 100 px bold probe and reads em back', () => {
    const ctx = stubMeasure();
    expect(textEm(ctx, '! 122')).toBe(emOf('! 122'));
    expect(ctx.font).toBe(`bold 100px ${LABEL_FONT_FAMILY}`);
  });

  it('falls back to 0.6 per character without a canvas', () => {
    expect(textEm(null, 'abc')).toBe(0.6 * 3);
  });
});

describe('textInk', () => {
  it('reads the ink and font boxes in em from the 100 px probe', () => {
    expect(textInk(stubMeasure(), '5')).toEqual({
      ascent: 0.72,
      descent: 0.04,
      fontAscent: 0.9,
      fontDescent: 0.22,
    });
  });

  it('falls back to the constants without a canvas', () => {
    expect(textInk(null, '5')).toEqual(INK);
  });
});

describe('inkCentreCss', () => {
  it('hangs the ink centre by the texture height and the CSS font size', () => {
    // The old inline arithmetic, by hand: the baseline sits
    // fontAscent / (fontAscent + fontDescent) of the texture height below
    // its top, and the ink's centre sits (ascent − descent) / 2 em above
    // that baseline.
    expect(inkCentreCss(INK, 16, 17.9)).toBe(17.9 * (0.9 / 1.12) - 0.36 * 16);
  });
});

describe('labelBox', () => {
  it('places and sizes the rounded box in world units', () => {
    const fit = { fontSize: 12, padY: 2, radius: 3, width: 40 };
    expect(labelBox(fit, 160, 96, (css) => css * 2)).toEqual({
      left: 120, // centre − width / 2
      top: 64, // bottom − height, height = fontSize + 2·padY, to-world
      width: 80,
      height: 32,
      radius: 6,
    });
  });
});

describe('phaserMetrics', () => {
  it('scales the font box to the device font size', () => {
    expect(phaserMetrics(INK, 24)).toEqual({
      ascent: 21.6,
      descent: 5.28,
      fontSize: (0.9 + 0.22) * 24,
    });
  });
});
