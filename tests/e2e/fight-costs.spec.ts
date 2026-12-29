import { expect, test, type Locator, type Page } from '@playwright/test';

import { findEntityById } from '../../src/game/content';
import { createInitialGameState } from '../../src/game/state';
import type { GameState, MapId } from '../../src/game/types';
import { LOCALES, type Locale } from '../../src/i18n/locale';
import { MESSAGES } from '../../src/i18n/messages';

const found = findEntityById('floor5-core-guardian');
if (found?.kind !== 'enemy') throw new Error('floor5-core-guardian missing');
const guardian = found;
const doubleStriker = findEntityById('floor2-stack-mite-3');
if (doubleStriker?.kind !== 'enemy')
  throw new Error('floor2-stack-mite-3 missing');
const mite = doubleStriker;

type Rect = { x: number; y: number; width: number; height: number };

const rectOf = (locator: Locator): Promise<Rect> =>
  locator.evaluate((node): Rect => {
    const box = node.getBoundingClientRect();
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  });

// The message box's visible area: .log-body's box clipped to the viewport.
async function visibleBox(page: Page): Promise<Rect> {
  return page.locator('.log-body').evaluate((el): Rect => {
    const box = el.getBoundingClientRect();
    const left = Math.max(box.x, 0);
    const top = Math.max(box.y, 0);
    const right = Math.min(box.x + box.width, window.innerWidth);
    const bottom = Math.min(box.y + box.height, window.innerHeight);
    return { x: left, y: top, width: right - left, height: bottom - top };
  });
}

// The whole element must lie within the visible box (±0.5 px), so a card
// scrolled out of .log-body or clipped by the viewport fails here. A rect
// alone survives visibility: hidden — pair it with toBeVisible().
async function inside(page: Page, locator: Locator): Promise<void> {
  const box = await visibleBox(page);
  const rect = await rectOf(locator);
  expect(rect.x, 'left edge').toBeGreaterThanOrEqual(box.x - 0.5);
  expect(rect.y, 'top edge').toBeGreaterThanOrEqual(box.y - 0.5);
  expect(rect.x + rect.width, 'right edge').toBeLessThanOrEqual(
    box.x + box.width + 0.5,
  );
  expect(rect.y + rect.height, 'bottom edge').toBeLessThanOrEqual(
    box.y + box.height + 0.5,
  );
}

function expectUnchanged(actual: Rect, want: Rect, label: string): void {
  expect(Math.abs(actual.x - want.x), `${label} x`).toBeLessThanOrEqual(0.5);
  expect(Math.abs(actual.y - want.y), `${label} y`).toBeLessThanOrEqual(0.5);
  expect(
    Math.abs(actual.width - want.width),
    `${label} width`,
  ).toBeLessThanOrEqual(0.5);
  expect(
    Math.abs(actual.height - want.height),
    `${label} height`,
  ).toBeLessThanOrEqual(0.5);
}

async function expectRefusalClear(
  page: Page,
  prompt: Locator,
  note: Locator,
  cancel: Locator,
): Promise<void> {
  const card = await rectOf(prompt);
  const pill = await rectOf(note);
  const cancelRect = await rectOf(cancel);
  const log = await rectOf(page.getByTestId('interaction'));
  expect(pill.y, 'refusal below the card').toBeGreaterThanOrEqual(
    card.y + card.height - 0.5,
  );
  expect(pill.y, 'refusal below Cancel').toBeGreaterThanOrEqual(
    cancelRect.y + cancelRect.height - 0.5,
  );
  expect(pill.x, 'refusal inside the log at left').toBeGreaterThanOrEqual(
    log.x + 15,
  );
  expect(
    pill.x + pill.width,
    'refusal inside the log at right',
  ).toBeLessThanOrEqual(log.x + log.width - 15 + 0.5);
  const style = await note.evaluate((el) => {
    const pillStyle = getComputedStyle(el);
    const text = el.querySelector('.message-text');
    if (!text) throw new Error('refusal text missing');
    const textStyle = getComputedStyle(text);
    return {
      maxWidth: pillStyle.maxWidth,
      whiteSpace: textStyle.whiteSpace,
      overflowX: textStyle.overflowX,
      textOverflow: textStyle.textOverflow,
    };
  });
  expect(style.maxWidth).toBe('calc(100% - 32px)');
  expect(style.whiteSpace).toBe('nowrap');
  expect(style.overflowX).toBe('hidden');
  expect(style.textOverflow).toBe('ellipsis');
  await expect(note).toBeInViewport({ ratio: 0.99 });
}

async function press(
  page: Page,
  key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
): Promise<void> {
  await page.keyboard.press(key, { delay: 50 });
}

// Boot with a hand-written save and locale through the same localStorage
// keys a real run uses.
async function seed(
  page: Page,
  locale: Locale,
  save: GameState,
  mapId: MapId,
): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ([code, json]) => {
      localStorage.setItem('eridanus.locale', code);
      localStorage.setItem('eridanus.save', json);
    },
    [locale, JSON.stringify(save)] as const,
  );
  await page.reload();
  await expect(page.getByTestId('map-name')).toHaveAttribute(
    'data-map-id',
    mapId,
  );
}

const VIEWS = [
  { width: 1440, height: 900 },
  { width: 683, height: 325 },
  { width: 400, height: 844 },
];

for (const view of VIEWS) {
  test.describe(`at ${view.width}x${view.height}`, () => {
    test.use({ viewport: view });

    for (const locale of LOCALES) {
      test(`fight prompt: the chance and the buttons fit in ${locale}`, async ({
        page,
      }) => {
        const m = MESSAGES[locale];
        const initial = createInitialGameState();
        // (14,11) is one tile west of the Core Guardian (15,11), inside the
        // sanctum; the stats are the plan's headline numbers.
        await seed(
          page,
          locale,
          {
            ...initial,
            mapId: 'floor5',
            tile: { x: guardian.tile.x - 1, y: guardian.tile.y },
            player: { ...initial.player, hp: 139, attack: 37, defense: 35 },
          },
          'floor5',
        );

        await press(page, 'ArrowRight');
        const prompt = page.getByTestId('combat-prompt');
        await expect(prompt).toBeVisible();

        await expect(page.getByTestId('combat-hp-loss')).toHaveText(
          m.ui.hpLoss(122),
        );
        const chance = page.getByTestId('combat-loss-chance');
        await expect(chance).toHaveAttribute('data-loss-chance', '38');
        await expect(chance).toHaveText(m.ui.chanceToLose(38));
        // The chance sits at the cost line's end, in place of "leaves you
        // at ~n".
        await expect(
          page.locator(
            '.encounter-cost > [data-testid="combat-hp-loss"] + [data-testid="combat-loss-chance"]',
          ),
        ).toHaveCount(1);
        await expect(prompt.locator('.encounter-after')).toHaveCount(0);

        // Visibility first: a rect survives visibility: hidden, so each
        // target must show before its box is checked against the visible
        // area.
        const fight = prompt.locator('[data-action="confirm"]');
        const cancel = prompt.locator('[data-action="cancel"]');
        await expect(chance).toBeVisible();
        await inside(page, chance);
        await expect(fight).toBeVisible();
        await inside(page, fight);
        await expect(cancel).toBeVisible();
        await inside(page, cancel);

        // The badge matches the mockups' chip: 13 px bold everywhere, warm
        // dark red on desktop and pure red below 1024 px.
        const chanceStyle = await chance.evaluate((el) => {
          const s = getComputedStyle(el);
          return {
            background: s.backgroundColor,
            color: s.color,
            fontSize: s.fontSize,
            fontWeight: s.fontWeight,
          };
        });
        if (view.width >= 1024) {
          expect(chanceStyle.background).toBe('rgb(125, 36, 24)');
          expect(chanceStyle.color).toBe('rgb(255, 240, 228)');
        } else {
          expect(chanceStyle.background).toBe('rgb(143, 32, 24)');
          expect(chanceStyle.color).toBe('rgb(255, 255, 255)');
        }
        expect(chanceStyle.fontSize).toBe('13px');
        expect(chanceStyle.fontWeight).toBe('700');

        // Position: inline on the HP-loss line at 1024 px and up and in
        // short landscape, a line of its own under it on phones.
        const lossRect = await rectOf(page.getByTestId('combat-hp-loss'));
        const chanceRect = await rectOf(chance);
        if (view.width <= 639) {
          expect(
            chanceRect.y,
            'badge on its own line, below the HP loss',
          ).toBeGreaterThanOrEqual(lossRect.y + lossRect.height);
          // The mockups' narrow frame hangs the badge ≈1 px below the
          // HP-loss line box: the cascade's margin is 1px (was 2). The
          // badge hangs from the line box, not the span's rect, so the
          // rect measure shifts with the locale's fonts — the cascade
          // itself is pinned by the computed margin.
          expect(
            await chance.evaluate((el) => getComputedStyle(el).marginTop),
            'badge margin-top is the mockups’ 1 px',
          ).toBe('1px');
          expect(
            chanceRect.y - (lossRect.y + lossRect.height),
            'badge within a hair of the HP-loss line box',
          ).toBeLessThanOrEqual(4.6);
          expect(
            Math.abs(chanceRect.x - lossRect.x),
            'badge left-aligned with the HP loss',
          ).toBeLessThanOrEqual(2);
        } else if (view.width >= 1024) {
          // The chip is one unbroken label, as in every mockup frame.
          expect(
            chanceRect.height,
            'badge is one unbroken chip',
          ).toBeLessThanOrEqual(30);
          expect(
            Math.abs(chanceRect.y - lossRect.y),
            'badge inline on the HP-loss line',
          ).toBeLessThanOrEqual(2);
          expect(
            chanceRect.x,
            'badge after the HP loss',
          ).toBeGreaterThanOrEqual(lossRect.x + lossRect.width);
        } else {
          expect(
            Math.abs(chanceRect.y - lossRect.y),
            'badge inline on the HP-loss line',
          ).toBeLessThanOrEqual(2);
          // The mockup's ≈6 px gap after the HP loss: one word space —
          // the cascade drops the 6 px margin-left there. Headless fonts
          // cast the space at ≈4–5 px; the old 6 px margin would put the
          // gap past 9 px.
          expect(
            await chance.evaluate((el) => getComputedStyle(el).marginLeft),
            'badge margin-left is 0 in short landscape',
          ).toBe('0px');
          const gap = chanceRect.x - (lossRect.x + lossRect.width);
          expect(gap, 'badge a word space after the HP loss').toBeGreaterThan(
            2,
          );
          expect(gap, 'badge a word space after the HP loss').toBeLessThan(8.5);
        }

        // On a phone the cost line moves above the enemy's stats (the head
        // is display: contents there, so read the stats' own rect); the
        // whole line must sit clear of the stats, not merely start above
        // them.
        if (view.width <= 639) {
          const cost = await rectOf(prompt.locator('.encounter-cost'));
          const stats = await rectOf(
            prompt.locator('.encounter-head .encounter-stats'),
          );
          expect(cost.y, 'cost line above the enemy stats').toBeLessThan(
            stats.y,
          );
          expect(
            cost.y + cost.height,
            'cost line clear of the enemy stats',
          ).toBeLessThanOrEqual(stats.y + 0.5);
        }

        // A refused step says why in full view, and no button moves.
        const fightBefore = await rectOf(fight);
        const cancelBefore = await rectOf(cancel);
        await press(page, 'ArrowLeft');
        const note = page.getByTestId('blocked-reason');
        await expect(note).toHaveAttribute(
          'data-reason',
          'interaction-pending',
        );
        await expectRefusalClear(page, prompt, note, cancel);
        expectUnchanged(await rectOf(fight), fightBefore, 'Fight');
        expectUnchanged(await rectOf(cancel), cancelBefore, 'Cancel');
      });

      test(`gold refusal: the smith's counter keeps its card in ${locale}`, async ({
        page,
      }) => {
        const m = MESSAGES[locale];
        const initial = createInitialGameState();
        // (11,12) is Market Row in front of the smith (11,13); the purse
        // cannot buy the first ware.
        await seed(
          page,
          locale,
          { ...initial, tile: { x: 11, y: 12 } },
          'village',
        );

        await press(page, 'ArrowDown');
        const prompt = page.getByTestId('purchase-prompt');
        await expect(prompt).toBeVisible();
        const buy = prompt.locator('[data-action="confirm"]');
        const leave = prompt.locator('[data-action="cancel"]');
        const buyBefore = await rectOf(buy);
        const leaveBefore = await rectOf(leave);

        await buy.click();
        const refusal = page.getByTestId('blocked-reason');
        await expect(refusal).toHaveCount(1);
        await expect(refusal).toHaveAttribute('data-reason', 'not-enough-gold');
        await expect(refusal).toHaveText(m.reasons['not-enough-gold']);
        // The refusal takes the price line's own slot, not a repeat below.
        await expect(
          page.locator('.encounter-cost > [data-testid="blocked-reason"]'),
        ).toHaveCount(1);
        await expect(refusal).toBeVisible();
        await inside(page, refusal);
        // The refusal reads as the mockups: 14 px semibold in --danger, at
        // every window size.
        const refusalStyle = await refusal.evaluate((el) => {
          const s = getComputedStyle(el);
          return {
            color: s.color,
            fontSize: s.fontSize,
            fontWeight: s.fontWeight,
          };
        });
        expect(refusalStyle.color).toBe('rgb(239, 106, 92)');
        expect(refusalStyle.fontSize).toBe('14px');
        expect(refusalStyle.fontWeight).toBe('600');
        // No button moves when the refusal appears.
        await expect(buy).toBeVisible();
        await expect(leave).toBeVisible();
        expectUnchanged(await rectOf(buy), buyBefore, 'Buy');
        expectUnchanged(await rectOf(leave), leaveBefore, 'Leave');

        // A move while the prompt is open is refused below the card.
        await press(page, 'ArrowLeft');
        const note = page.getByTestId('blocked-reason');
        await expect(note).toHaveCount(1);
        await expect(note).toHaveAttribute(
          'data-reason',
          'interaction-pending',
        );
        // It is the message box's own card — matched by class token, not
        // substring — and it sits below the prompt, never inside or above it.
        await expect(
          page.locator(
            '.message-blocked[data-testid="blocked-reason"][data-reason="interaction-pending"]',
          ),
        ).toHaveCount(1);
        await expect(
          page.locator('.encounter-cost [data-testid="blocked-reason"]'),
        ).toHaveCount(0);
        await expectRefusalClear(page, prompt, note, leave);

        await leave.click();
        await expect(prompt).toHaveCount(0);
      });

      test(`gold refusal: the trader's stall keeps its card in ${locale}`, async ({
        page,
      }) => {
        const m = MESSAGES[locale];
        const initial = createInitialGameState();
        // (9,12) is Market Row beside the trader's stall (9,13); the purse
        // cannot afford the first offer.
        await seed(
          page,
          locale,
          { ...initial, tile: { x: 9, y: 12 } },
          'village',
        );

        await press(page, 'ArrowDown');
        const prompt = page.getByTestId('trade-prompt');
        await expect(prompt).toBeVisible();
        const offers = prompt.locator('[data-action="choose"]');
        await expect(offers).toHaveCount(3);
        const leave = prompt.locator('[data-action="cancel"]');
        const offerRects = [
          await rectOf(offers.nth(0)),
          await rectOf(offers.nth(1)),
          await rectOf(offers.nth(2)),
        ];
        const leaveBefore = await rectOf(leave);

        await page.keyboard.press('1');
        const refusal = page.getByTestId('blocked-reason');
        await expect(refusal).toHaveCount(1);
        await expect(refusal).toHaveAttribute('data-reason', 'not-enough-gold');
        await expect(refusal).toHaveText(m.reasons['not-enough-gold']);
        await expect(
          page.locator('.encounter-cost > [data-testid="blocked-reason"]'),
        ).toHaveCount(1);
        await expect(refusal).toBeVisible();
        await inside(page, refusal);
        // The refusal reads as the mockups: 14 px semibold in --danger, at
        // every window size.
        const refusalStyle = await refusal.evaluate((el) => {
          const s = getComputedStyle(el);
          return {
            color: s.color,
            fontSize: s.fontSize,
            fontWeight: s.fontWeight,
          };
        });
        expect(refusalStyle.color).toBe('rgb(239, 106, 92)');
        expect(refusalStyle.fontSize).toBe('14px');
        expect(refusalStyle.fontWeight).toBe('600');
        for (const [i, offer] of offerRects.entries()) {
          await expect(offers.nth(i)).toBeVisible();
          expectUnchanged(await rectOf(offers.nth(i)), offer, `offer ${i + 1}`);
        }
        await expect(leave).toBeVisible();
        expectUnchanged(await rectOf(leave), leaveBefore, 'Leave');

        // A move while the prompt is open is refused below the card.
        await press(page, 'ArrowLeft');
        const note = page.getByTestId('blocked-reason');
        await expect(note).toHaveCount(1);
        await expect(note).toHaveAttribute(
          'data-reason',
          'interaction-pending',
        );
        // It is the message box's own card — matched by class token, not
        // substring — and it sits below the prompt, never inside or above it.
        await expect(
          page.locator(
            '.message-blocked[data-testid="blocked-reason"][data-reason="interaction-pending"]',
          ),
        ).toHaveCount(1);
        await expect(
          page.locator('.encounter-cost [data-testid="blocked-reason"]'),
        ).toHaveCount(0);
        await expectRefusalClear(page, prompt, note, leave);

        await leave.click();
        await expect(prompt).toHaveCount(0);
      });
    }
  });
}

test.describe('a refused input at 320x640', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  const scenarios: readonly {
    name: string;
    save: GameState;
    key: 'ArrowDown' | 'ArrowRight';
    promptTestId: string;
  }[] = [
    {
      name: 'combat',
      save: {
        ...createInitialGameState(),
        mapId: 'floor5',
        tile: { x: guardian.tile.x - 1, y: guardian.tile.y },
        player: {
          ...createInitialGameState().player,
          hp: 139,
          attack: 37,
          defense: 35,
        },
      },
      key: 'ArrowRight',
      promptTestId: 'combat-prompt',
    },
    {
      name: 'purchase',
      save: { ...createInitialGameState(), tile: { x: 11, y: 12 } },
      key: 'ArrowDown',
      promptTestId: 'purchase-prompt',
    },
    {
      name: 'trade',
      save: { ...createInitialGameState(), tile: { x: 9, y: 12 } },
      key: 'ArrowDown',
      promptTestId: 'trade-prompt',
    },
  ];

  for (const scenario of scenarios) {
    test(`keeps the ${scenario.name} refusal clear of the prompt`, async ({
      page,
    }) => {
      await seed(page, 'en', scenario.save, scenario.save.mapId);
      await press(page, scenario.key);
      const prompt = page.getByTestId(scenario.promptTestId);
      await expect(prompt).toBeVisible();
      const cancel = prompt.locator('[data-action="cancel"]');
      const cancelBefore = await rectOf(cancel);

      await press(page, 'ArrowLeft');
      const note = page.getByTestId('blocked-reason');
      await expect(note).toHaveAttribute('data-reason', 'interaction-pending');
      await expectRefusalClear(page, prompt, note, cancel);
      expectUnchanged(await rectOf(cancel), cancelBefore, 'Cancel');
    });
  }
});

// A trait adds a line to the card, so this is the tallest fight prompt: with
// a real chance to lose it must still show its last line without a scroll.
for (const view of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
]) {
  test.describe(`a trait at ${view.width}x${view.height}`, () => {
    test.use({ viewport: view });

    for (const locale of LOCALES) {
      test(`fight prompt: a risky fight with a trait fits in ${locale}`, async ({
        page,
      }) => {
        const initial = createInitialGameState();
        await seed(
          page,
          locale,
          {
            ...initial,
            mapId: 'floor2',
            tile: { x: mite.tile.x, y: mite.tile.y - 1 },
            player: { ...initial.player, hp: 20 },
          },
          'floor2',
        );

        await press(page, 'ArrowDown');
        await expect(page.getByTestId('combat-traits')).toBeVisible();
        const chance = page.getByTestId('combat-loss-chance');
        await expect(chance).toBeVisible();
        await inside(page, chance);
        const hits = page.getByTestId('combat-hit-chances');
        await expect(hits).toBeVisible();
        await inside(page, hits);
      });
    }
  });
}
