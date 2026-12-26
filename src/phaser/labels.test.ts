import { describe, expect, it } from 'vitest';
import { hasRealLossChance, previewCombat } from '../game/combat';
import { findEntityById } from '../game/content';
import type { PlayerStats } from '../game/types';
import { TILE_SIZE } from './assets';
import { followZoom, hudTop, logStrip, type Size } from './camera';
import {
  ESTIMATED_EM_PER_CHAR,
  LABEL_HEIGHT_EM,
  fightLabel,
  fitFightLabel,
  fitLabel,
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

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 400, height: 844 };
const SHORT = { width: 683, height: 325 };

// The zoom refresh() computes: the camera works in device pixels, so the
// view and the panel strips scale with the ratio before followZoom sees them.
function zoomAt(view: Size, ratio: number): number {
  return followZoom(
    { width: view.width * ratio, height: view.height * ratio },
    hudTop(view.width, view.height) * ratio,
    logStrip(view.width) * ratio,
    ratio,
  );
}

// One tile on screen, in CSS px.
function tileCssAt(view: Size, ratio: number): number {
  return (TILE_SIZE * zoomAt(view, ratio)) / ratio;
}

// The shipped Cinzel face's label widths in em (the `bold 100px` probe
// WorldScene itself measures with), as pinned by the review ruling off
// the labels index the last full e2e run recorded (`labels-*.json`'s
// `measuredRect`/`fontSizeCss`): `! 388` ≈ 2.28, `! 56` ≈ 1.70, a
// two-digit `12` ≈ 1.01, `✕` ≈ 0.8 — and the compact `!388` (the space
// dropped) ≈ 2.03.
const MEASURED_EM: Record<string, number> = {
  '✕': 0.8,
  '12': 1.01,
  '! 56': 1.7,
  '! 388': 2.28,
  '!388': 2.03,
};
const emOf = (text: string): number =>
  MEASURED_EM[text] ?? ESTIMATED_EM_PER_CHAR * text.length;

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
  it('sizes in CSS px, whatever the device pixel ratio', () => {
    for (const text of ['✕', '! 388']) {
      const sizes = [1, 1.1, 2].map((ratio) =>
        fitLabel(text, zoomAt(DESKTOP, ratio), ratio),
      );
      for (const { fontSize: size } of sizes) {
        expect(size).toBeCloseTo(sizes[0]!.fontSize, 10);
        expect(size).toBeGreaterThanOrEqual(11);
      }
      expect(sizes[0]!.fontSize).toBeCloseTo(16.32, 10);
    }
  });

  it('stays legible on a phone and keeps its box inside the tile', () => {
    const tileCss = tileCssAt(PHONE, 2);
    const { fontSize: size, paddingEm } = fitLabel(
      '! 388',
      zoomAt(PHONE, 2),
      2,
    );
    expect(size).toBe(11);
    expect(size * (emOf('! 388') + 2 * paddingEm)).toBeLessThanOrEqual(
      tileCss - 2 + 1e-9,
    );
  });

  it('shrinks to fit the 16 px tile of 683×325', () => {
    const tileCss = tileCssAt(SHORT, 1);
    const { fontSize: size, paddingEm } = fitLabel(
      '! 388',
      zoomAt(SHORT, 1),
      1,
      MEASURED_EM['! 388'],
    );
    expect(size).toBeLessThan(11);
    expect(size * (MEASURED_EM['! 388'] + 2 * paddingEm)).toBeLessThanOrEqual(
      tileCss - 2 + 1e-9,
    );
    // The short mark once kept the floor size; the height bound now caps
    // it, so even one character's box stays inside the tile.
    const cross = fitLabel('✕', zoomAt(SHORT, 1), 1, MEASURED_EM['✕']);
    expect(cross.fontSize).toBeCloseTo((tileCss - 2) / LABEL_HEIGHT_EM, 10);
    expect(cross.fontSize).toBeLessThan(11);
  });

  it('caps a two-digit label by width and height on the 16.14 px tile', () => {
    const tileCss = tileCssAt(SHORT, 1);
    const { fontSize, paddingEm } = fitLabel(
      '12',
      zoomAt(SHORT, 1),
      1,
      MEASURED_EM['12'],
    );
    expect(fontSize * (MEASURED_EM['12'] + 2 * paddingEm)).toBeLessThanOrEqual(
      tileCss - 2 + 1e-9,
    );
    expect(fontSize * LABEL_HEIGHT_EM).toBeLessThanOrEqual(tileCss - 2 + 1e-9);
  });

  it('bounds a one-character label by height on the 12.57 px tile of 683×300', () => {
    const view = { width: 683, height: 300 };
    const tileCss = tileCssAt(view, 1);
    const { fontSize } = fitLabel('1', zoomAt(view, 1), 1, 0.4);
    expect(fontSize).toBeCloseTo((tileCss - 2) / LABEL_HEIGHT_EM, 10);
    expect(fontSize).toBeLessThan(11);
  });

  it('never lets a label’s box leave its tile', () => {
    for (const text of ['✕', '7', '56', '122', '! 388']) {
      for (const [view, ratio] of [
        [DESKTOP, 1],
        [PHONE, 2],
        [SHORT, 1],
      ] as const) {
        const tileCss = tileCssAt(view, ratio);
        const em = emOf(text);
        const { fontSize, paddingEm } = fitLabel(
          text,
          zoomAt(view, ratio),
          ratio,
          em,
        );
        expect(fontSize * (em + 2 * paddingEm)).toBeLessThanOrEqual(
          tileCss - 2 + 1e-9,
        );
        expect(fontSize * LABEL_HEIGHT_EM).toBeLessThanOrEqual(
          tileCss - 2 + 1e-9,
        );
        // While the floor size fits the tile both ways, the size never
        // dips below it.
        if (
          11 * (em + 0.5) <= tileCss - 2 + 1e-9 &&
          11 * LABEL_HEIGHT_EM <= tileCss - 2 + 1e-9
        ) {
          expect(fontSize).toBeGreaterThanOrEqual(11 - 1e-9);
        }
      }
    }
  });

  it('sizes ! 388 from its real width, far above the estimate', () => {
    const tileCss = tileCssAt(SHORT, 1);
    const { fontSize: size, paddingEm } = fitLabel(
      '! 388',
      zoomAt(SHORT, 1),
      1,
      MEASURED_EM['! 388'],
    );
    // The estimate capped this label at ~4 px — the cost was unreadable.
    expect(size).toBeGreaterThan(
      fitLabel('! 388', zoomAt(SHORT, 1), 1).fontSize,
    );
    expect(size).toBeGreaterThanOrEqual(5);
    expect(size).toBeLessThanOrEqual(7);
    expect(size * (MEASURED_EM['! 388'] + 2 * paddingEm)).toBeLessThanOrEqual(
      tileCss - 2 + 1e-9,
    );
  });

  it('gives ! 56 about seven to eight pixels on the same tile', () => {
    const tileCss = tileCssAt(SHORT, 1);
    const { fontSize: size, paddingEm } = fitLabel(
      '! 56',
      zoomAt(SHORT, 1),
      1,
      MEASURED_EM['! 56'],
    );
    expect(size).toBeGreaterThanOrEqual(7);
    expect(size).toBeLessThanOrEqual(8);
    expect(size * (MEASURED_EM['! 56'] + 2 * paddingEm)).toBeLessThanOrEqual(
      tileCss - 2 + 1e-9,
    );
  });

  it('returns the normal padding while the label fits', () => {
    const { fontSize: size, paddingEm } = fitLabel(
      '! 388',
      zoomAt(DESKTOP, 1),
      1,
      MEASURED_EM['! 388'],
    );
    expect(size).toBeCloseTo(16.32, 10);
    expect(paddingEm).toBe(0.25);
  });

  it('keeps every fitted label inside its tile, at every width and size', () => {
    // textEm 0.8…2.5 in 0.05 steps, tile 12…96 px in 0.5 steps: both the
    // width and the height bound hold everywhere, and the size stays at
    // the floor whenever an 11 px label fits the tile.
    for (let e = 16; e <= 50; e++) {
      const textEm = e * 0.05;
      for (let t = 24; t <= 192; t++) {
        const tileCss = t * 0.5;
        const { fontSize, paddingEm } = fitLabel(
          '7',
          tileCss / TILE_SIZE,
          1,
          textEm,
        );
        expect(fontSize * (textEm + 2 * paddingEm)).toBeLessThanOrEqual(
          tileCss - 2 + 1e-9,
        );
        expect(fontSize * LABEL_HEIGHT_EM).toBeLessThanOrEqual(
          tileCss - 2 + 1e-9,
        );
        if (
          11 * (textEm + 0.5) <= tileCss - 2 + 1e-9 &&
          11 * LABEL_HEIGHT_EM <= tileCss - 2 + 1e-9
        ) {
          expect(fontSize).toBeGreaterThanOrEqual(11 - 1e-9);
        }
      }
    }
  });
});

describe('fitFightLabel', () => {
  it('draws ! 388 compact on the 16.14 px tile, with the space on a wide one', () => {
    const compact = fitFightLabel(
      { text: '! 388', tone: 'risky' },
      zoomAt(SHORT, 1),
      1,
      emOf,
    );
    // The space is the first thing to go on the smallest tiles, and it
    // only wins when it fits larger.
    expect(compact.text).toBe('!388');
    expect(compact.tone).toBe('risky');
    const plain = fitLabel('! 388', zoomAt(SHORT, 1), 1, MEASURED_EM['! 388']);
    expect(compact.fontSize).toBeGreaterThan(plain.fontSize);
    expect(
      compact.fontSize * (MEASURED_EM['!388'] + 2 * compact.paddingEm),
    ).toBeLessThanOrEqual(tileCssAt(SHORT, 1) - 2 + 1e-9);
    expect(compact.fontSize * LABEL_HEIGHT_EM).toBeLessThanOrEqual(
      tileCssAt(SHORT, 1) - 2 + 1e-9,
    );

    const wide = fitFightLabel(
      { text: '! 388', tone: 'risky' },
      zoomAt(DESKTOP, 1),
      1,
      emOf,
    );
    expect(wide.text).toBe('! 388');
    expect(wide.fontSize).toBeCloseTo(16.32, 10);
  });
});
