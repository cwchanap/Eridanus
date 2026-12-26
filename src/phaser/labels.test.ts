import { describe, expect, it } from 'vitest';
import { hasRealLossChance, previewCombat } from '../game/combat';
import { findEntityById } from '../game/content';
import type { PlayerStats } from '../game/types';
import { TILE_SIZE } from './assets';
import { followZoom, hudTop, logStrip, type Size } from './camera';
import { fightLabel, labelFontSize, labelPaddingEm } from './labels';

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

// The label's box: 0.62 em per character plus the padding that size is
// drawn with (tight once it dips below the 11 px floor).
const boxOf = (text: string, size = 11): number =>
  0.62 * text.length + 2 * labelPaddingEm(size);

// Measured with the page's own canvas (`bold 100px Cinzel, serif`; Cinzel
// is not shipped, so the system serif answers), em per whole label.
const MEASURED_EM = { '✕': 0.84, '! 56': 1.583, '! 388': 2.083 } as const;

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

describe('labelFontSize', () => {
  it('sizes in CSS px, whatever the device pixel ratio', () => {
    for (const text of ['✕', '! 388']) {
      const sizes = [1, 1.1, 2].map((ratio) =>
        labelFontSize(text, zoomAt(DESKTOP, ratio), ratio),
      );
      for (const size of sizes) {
        expect(size).toBeCloseTo(sizes[0]!, 10);
        expect(size).toBeGreaterThanOrEqual(11);
      }
      expect(sizes[0]).toBeCloseTo(16.32, 10);
    }
  });

  it('stays legible on a phone and keeps its box inside the tile', () => {
    const tileCss = tileCssAt(PHONE, 2);
    const size = labelFontSize('! 388', zoomAt(PHONE, 2), 2);
    expect(size).toBe(11);
    expect(size * boxOf('! 388')).toBeLessThanOrEqual(tileCss - 2);
  });

  it('shrinks to fit the 16 px tile of 683×325', () => {
    const tileCss = tileCssAt(SHORT, 1);
    const size = labelFontSize('! 388', zoomAt(SHORT, 1), 1);
    expect(size).toBeLessThan(11);
    expect(size * boxOf('! 388', size)).toBeLessThanOrEqual(tileCss - 2 + 1e-9);
    // The short mark still fits, so it keeps the floor size.
    expect(labelFontSize('✕', zoomAt(SHORT, 1), 1)).toBe(11);
  });

  it('never lets a label’s box leave its tile', () => {
    for (const text of ['✕', '7', '56', '122', '! 388']) {
      for (const [view, ratio] of [
        [DESKTOP, 1],
        [PHONE, 2],
        [SHORT, 1],
      ] as const) {
        const tileCss = tileCssAt(view, ratio);
        const size = labelFontSize(text, zoomAt(view, ratio), ratio);
        const box = size * boxOf(text, size);
        expect(box).toBeLessThanOrEqual(tileCss - 2 + 1e-9);
        // While the floor size fits the tile, the size never dips below it.
        if (11 * boxOf(text) <= tileCss - 2 + 1e-9) {
          expect(size).toBeGreaterThanOrEqual(11 - 1e-9);
        }
      }
    }
  });

  it('sizes ! 388 from its real width, far above the estimate', () => {
    const tileCss = tileCssAt(SHORT, 1);
    const size = labelFontSize(
      '! 388',
      zoomAt(SHORT, 1),
      1,
      MEASURED_EM['! 388'],
    );
    // The estimate capped this label at ~4 px — the cost was unreadable.
    expect(size).toBeGreaterThan(labelFontSize('! 388', zoomAt(SHORT, 1), 1));
    expect(size).toBeGreaterThanOrEqual(5);
    expect(size).toBeLessThanOrEqual(7);
    expect(
      size * (MEASURED_EM['! 388'] + 2 * labelPaddingEm(size)),
    ).toBeLessThanOrEqual(tileCss - 2 + 1e-9);
  });

  it('gives ! 56 about seven to eight pixels on the same tile', () => {
    const tileCss = tileCssAt(SHORT, 1);
    const size = labelFontSize(
      '! 56',
      zoomAt(SHORT, 1),
      1,
      MEASURED_EM['! 56'],
    );
    expect(size).toBeGreaterThanOrEqual(7);
    expect(size).toBeLessThanOrEqual(8);
    expect(
      size * (MEASURED_EM['! 56'] + 2 * labelPaddingEm(size)),
    ).toBeLessThanOrEqual(tileCss - 2 + 1e-9);
  });

  it('keeps the normal padding, and the old size, while the label fits', () => {
    const size = labelFontSize(
      '! 388',
      zoomAt(DESKTOP, 1),
      1,
      MEASURED_EM['! 388'],
    );
    expect(size).toBeCloseTo(16.32, 10);
    expect(labelPaddingEm(size)).toBe(0.25);
  });

  it('tightens the padding exactly while the size dips below the floor', () => {
    const cases = [
      ['! 388', MEASURED_EM['! 388'], SHORT, 1],
      ['! 56', MEASURED_EM['! 56'], SHORT, 1],
      ['✕', MEASURED_EM['✕'], SHORT, 1],
      ['! 388', MEASURED_EM['! 388'], PHONE, 2],
      ['! 388', MEASURED_EM['! 388'], DESKTOP, 1],
    ] as const;
    for (const [text, em, view, ratio] of cases) {
      const size = labelFontSize(text, zoomAt(view, ratio), ratio, em);
      expect(labelPaddingEm(size)).toBe(size < 11 ? 0.1 : 0.25);
    }
  });
});
