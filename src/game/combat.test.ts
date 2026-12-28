import { describe, expect, it } from 'vitest';
import { createInitialGameState } from './state';
import { findEntityById } from './content';
import {
  hasRealLossChance,
  hitChance,
  previewCombat,
  resolveCombat,
  simulateFight,
} from './combat';
import type {
  Blow,
  CombatPreview,
  EnemyEntity,
  PlayerStats,
  Rng,
  Stat,
} from './types';

const enemy = findEntityById('floor1-gatekeeper');
if (!enemy || enemy.kind !== 'enemy') throw new Error('test enemy missing');

const boss = findEntityById('floor5-core-guardian');
if (!boss || boss.kind !== 'enemy')
  throw new Error('floor5-core-guardian missing');

// Every blow lands, the most any fight can cost the hero. A roll under a
// chance lands, so zero always does.
const hits: Rng = () => 0;
// Plays the given rolls in order, then lands everything.
const rolls =
  (...values: number[]): Rng =>
  () =>
    values.shift() ?? 0;

// The gatekeeper has AGI 2, so a hero at 2 trades blows with it on even terms.
const even = { hp: 30, attack: 10, defense: 2, agility: 2, gold: 0 };

const walkRoute = (route: readonly string[], start: PlayerStats) => {
  let player = start;
  const fights: { id: string; blows: readonly Blow[]; cost: number }[] = [];
  const grants: { id: string; stat: Stat; amount: number }[] = [];
  for (const id of route) {
    const entity = findEntityById(id);
    if (!entity) throw new Error(`${id} is not authored`);
    if (entity.kind === 'reward') {
      if (entity.grant !== 'stat') continue;
      player = {
        ...player,
        [entity.stat]: player[entity.stat] + entity.amount,
      };
      grants.push({ id, stat: entity.stat, amount: entity.amount });
      continue;
    }
    if (entity.kind !== 'enemy') continue;
    const preview = previewCombat(player, entity.stats);
    expect(preview.winnable, id).toBe(true);
    if (!preview.winnable) throw new Error(`${id} is unwinnable`);
    expect(preview.heroHit, id).toBe(1);
    const { blows, won } = simulateFight(player, entity.stats, hits);
    expect(won, id).toBe(true);
    const cost = player.hp - blows[blows.length - 1]!.heroHp;
    player = { ...player, hp: blows[blows.length - 1]!.heroHp };
    fights.push({ id, blows, cost });
  }
  return { player, fights, grants };
};

describe('hit chance', () => {
  it('lands every blow unless the target is quicker', () => {
    expect(hitChance(5, 5)).toBe(1);
    expect(hitChance(8, 5)).toBe(1);
    expect(hitChance(5, 6)).toBe(0.95);
    expect(hitChance(5, 8)).toBe(0.85);
  });

  it('never drops below half', () => {
    expect(hitChance(0, 10)).toBe(0.5);
    expect(hitChance(0, 99)).toBe(0.5);
  });
});

describe('combat', () => {
  it('previews baseline and upgraded HP loss', () => {
    expect(previewCombat(even, enemy.stats)).toEqual({
      winnable: true,
      hitsNeeded: 4,
      hpLoss: 15,
      heroHit: 1,
      enemyHit: 1,
      lossChance: 0,
    });
    expect(previewCombat({ ...even, attack: 12 }, enemy.stats)).toEqual({
      winnable: true,
      hitsNeeded: 3,
      hpLoss: 10,
      heroHit: 1,
      enemyHit: 1,
      lossChance: 0,
    });
  });

  it('forecasts the average cost when the hero is quicker', () => {
    // At AGI 4 against 2 the enemy lands nine blows in ten: two answers to
    // the hero's first three hits, at 5 damage each.
    expect(
      previewCombat({ ...even, attack: 12, agility: 4 }, enemy.stats),
    ).toEqual({
      winnable: true,
      hitsNeeded: 3,
      hpLoss: 9,
      heroHit: 1,
      enemyHit: 0.9,
      lossChance: 0,
    });
  });

  it('forecasts the extra blows a quicker enemy earns', () => {
    // The hero lands 85 swings in 100, so four hits take about 4.7 swings
    // and the enemy answers all but the last.
    const quick = { hp: 20, attack: 7, defense: 4, agility: 8 };
    expect(
      previewCombat({ ...even, hp: 100, agility: 5 }, quick),
    ).toMatchObject({ hitsNeeded: 4, hpLoss: 19, heroHit: 0.85, enemyHit: 1 });
  });

  it('rejects zero player damage before division', () => {
    expect(previewCombat({ ...even, attack: 4 }, enemy.stats)).toEqual({
      winnable: false,
      reason: 'combat-unwinnable',
    });
  });

  it('treats an average loss that reaches zero HP as lethal', () => {
    expect(previewCombat({ ...even, hp: 15 }, enemy.stats)).toEqual({
      winnable: false,
      reason: 'combat-lethal',
    });
  });

  it('previews the floor five boss for a geared-up hero', () => {
    // The guardian is priced for a hero who has cleared most of the tower
    // (about ATK 38, DEF 37) and is meant to cost a real share of what they
    // carry. It opens the fight and is slow, landing 85 blows in 100: an
    // opening blow and five answers of 22 average 112.
    expect(
      previewCombat(
        { hp: 300, attack: 38, defense: 37, agility: 5, gold: 0 },
        boss.stats,
      ),
    ).toEqual({
      winnable: true,
      hitsNeeded: 6,
      hpLoss: 112,
      heroHit: 1,
      enemyHit: 0.85,
      lossChance: 0,
    });
    // The whole tower's loot (ATK 43, DEF 43) makes it cheaper, not free.
    expect(
      previewCombat(
        { hp: 300, attack: 43, defense: 43, agility: 5, gold: 0 },
        boss.stats,
      ),
    ).toMatchObject({ hitsNeeded: 5, hpLoss: 68 });
    // At base stats the hero cannot scratch it.
    expect(previewCombat(createInitialGameState().player, boss.stats)).toEqual({
      winnable: false,
      reason: 'combat-unwinnable',
    });
  });

  it('keeps every story enemy no quicker than the hero', () => {
    // The fights the story cannot skip never hinge on a missed swing: the
    // hero lands every blow on them, so the worst they can cost is every
    // enemy blow landing. Whether a hero can afford that is the journeys'
    // business: tests/e2e/cross-floor.spec.ts replays the story on the rules
    // with every enemy blow landing, gearing up between stretches.
    const { agility } = createInitialGameState().player;
    for (const id of [
      'floor1-west-sentry',
      'floor1-sigil-warden',
      'floor2-service-guard',
      'floor2-stack-mite-1',
      'floor2-stack-mite-2',
      'floor2-stack-mite-3',
      'floor1-gallery-sentry',
      'floor1-rear-sentry',
      'floor2-east-sentry',
      'floor2-stair-warden',
      'floor3-east-prowler',
      'floor3-spine-crawler-1',
      'floor3-spine-crawler-2',
      'floor3-archive-guard',
      'floor3-archive-crawler-1',
      'floor3-archive-crawler-2',
      'floor3-archive-sentry',
      'floor3-heart-sentinel',
      'floor4-west-gate-guard',
      'floor4-west-hand-1',
      'floor4-west-hand-2',
      'floor4-west-foreman',
      'floor4-east-gate-guard',
      'floor4-east-hand-1',
      'floor4-east-hand-2',
      'floor4-east-foreman',
      'floor4-forge-warden',
      'floor4-stair-warden',
      'floor5-west-warden',
      'floor5-south-gate-guard',
      'floor5-south-warden',
      'floor5-east-warden',
      'floor5-core-guardian',
    ]) {
      const foe = findEntityById(id);
      if (foe?.kind !== 'enemy') throw new Error(`${id} missing`);
      expect(foe.stats.agility, id).toBeLessThanOrEqual(agility);
    }
  });

  it('keeps the required deep route winnable to the taproot at 4 HP', () => {
    const route = [
      'floor6-inlet-waystone',
      'floor6-inlet-guard',
      'floor6-inlet-east-pad',
      'floor6-settling-guard',
      'floor6-settling-south-pad',
      'floor6-south-ambusher',
      'floor6-south-east-pad',
      'floor6-pump-waystone',
      'floor6-pump-warden',
      'floor6-pump-cache',
      'floor6-pump-west-pad',
      'floor6-south-north-pad',
      'floor6-settling-bulwark',
      'floor6-settling-north-pad',
      'floor6-sluice-waystone',
      'floor6-sluice-guard',
      'floor6-sluice-east-pad',
      'floor6-outflow-sentinel',
      'floor6-to-floor7',
      'floor7-north-west-lever',
      'floor7-wing-guard',
      'floor7-south-east-door-guard',
      'floor7-south-east-lever',
      'floor7-south-east-waystone',
      'floor7-south-east-warden',
      'floor7-south-east-cache',
      'floor7-reliquary-hatch',
      'floor7-to-floor8',
      'floor8-west-waystone',
      'floor8-west-lancer',
      'floor8-stair-guard',
      'floor8-to-landing',
      'floor9-underpass-east',
      'floor8-east-waystone',
      'floor8-gallery-warden',
      'floor8-gallery-cache',
      'floor8-rift-knight',
      'floor8-rift-key',
      'floor8-gallery-guard',
      'floor8-gallery-armory',
      'floor8-bridge-gate',
      'floor8-to-floor9',
      'floor9-top-waystone',
      'floor9-top-warden',
      'floor9-top-cache',
      'floor9-top-ravager',
      'floor9-middle-waystone',
      'floor9-middle-ambusher',
      'floor9-bottom-waystone',
      'floor9-crossways-warden',
      'floor9-to-floor10',
      'floor10-root-waystone',
      'floor10-middle-guard',
      'floor10-middle-cache',
      'floor10-west-ambusher',
      'floor10-west-waystone',
      'floor10-west-warden',
      'floor10-east-lancer',
      'floor10-east-waystone',
      'floor10-east-warden',
      'floor10-heart-hatch',
      'floor10-heart-waystone',
      'floor10-taproot',
    ];
    const { player, fights, grants } = walkRoute(route, {
      hp: 4,
      attack: 43,
      defense: 43,
      agility: 5,
      gold: 134,
    });
    expect(fights.map(({ id }) => id)).toEqual([
      'floor6-inlet-guard',
      'floor6-settling-guard',
      'floor6-south-ambusher',
      'floor6-pump-warden',
      'floor6-settling-bulwark',
      'floor6-sluice-guard',
      'floor6-outflow-sentinel',
      'floor7-wing-guard',
      'floor7-south-east-door-guard',
      'floor7-south-east-warden',
      'floor8-west-lancer',
      'floor8-stair-guard',
      'floor8-gallery-warden',
      'floor8-rift-knight',
      'floor8-gallery-guard',
      'floor9-top-warden',
      'floor9-top-ravager',
      'floor9-middle-ambusher',
      'floor9-crossways-warden',
      'floor10-middle-guard',
      'floor10-west-ambusher',
      'floor10-west-warden',
      'floor10-east-lancer',
      'floor10-east-warden',
      'floor10-taproot',
    ]);
    expect(fights.map(({ cost }) => cost)).toEqual([
      30, 30, 36, 49, 36, 18, 35, 28, 28, 48, 55, 35, 64, 78, 28, 72, 0, 35, 48,
      40, 36, 56, 50, 56, 168,
    ]);
    for (const { id, blows } of fights) {
      const fought = findEntityById(id) as EnemyEntity;
      expect(blows[0]!.by, id).toBe(
        fought.stats.firstStrike ? 'enemy' : 'hero',
      );
      expect(
        blows.every((blow) => blow.hit),
        id,
      ).toBe(true);
    }
    expect(grants.map(({ stat, amount }) => [stat, amount])).toEqual([
      ['hp', 100],
      ['hp', 85],
      ['attack', 2],
      ['hp', 110],
      ['hp', 50],
      ['defense', 2],
      ['hp', 90],
      ['hp', 170],
      ['attack', 2],
      ['defense', 2],
      ['hp', 75],
      ['attack', 2],
      ['hp', 35],
      ['hp', 50],
      ['hp', 80],
      ['defense', 2],
      ['hp', 110],
      ['hp', 60],
      ['hp', 170],
    ]);
    expect(player).toMatchObject({ hp: 30, attack: 49, defense: 49 });
  });

  it('pins the taproot as the authored final boss', () => {
    const taproot = findEntityById('floor10-taproot');
    if (taproot?.kind !== 'enemy') throw new Error('floor10-taproot missing');
    expect(taproot.stats).toEqual({
      hp: 96,
      attack: 59,
      defense: 41,
      agility: 3,
      firstStrike: true,
      pierce: 4,
    });
    expect(taproot.gold).toBe(60);
  });

  it('walls a floor-five-clear hero out of the deep floors', () => {
    const spent = { hp: 4, attack: 16, defense: 6, agility: 5, gold: 0 };
    for (const id of [
      'floor6-inlet-mite',
      'floor6-inlet-guard',
      'floor6-inlet-darter',
    ]) {
      const gate = findEntityById(id);
      if (gate?.kind !== 'enemy') throw new Error(`${id} missing`);
      expect(previewCombat(spent, gate.stats), id).toEqual({
        winnable: false,
        reason: 'combat-unwinnable',
      });
    }
  });

  it('resolution commits the blows it played', () => {
    const state = {
      ...createInitialGameState(),
      mapId: 'floor1' as const,
      player: { hp: 30, attack: 12, defense: 2, agility: 5, gold: 0 },
    };
    const result = resolveCombat(state, enemy, hits);
    const { blows } = simulateFight(state.player, enemy.stats, hits);
    expect(result).toEqual({
      ok: true,
      state: {
        ...state,
        player: { ...state.player, hp: 20, gold: 8 },
        defeatedEnemyIds: ['floor1-gatekeeper'],
      },
      effect: {
        kind: 'enemyDefeated',
        enemyId: 'floor1-gatekeeper',
        hpLost: 10,
        gold: 8,
        blows,
      },
    });
  });

  it('plays a fight blow by blow, hero first, until the enemy falls', () => {
    const player = { hp: 30, attack: 10, defense: 2, agility: 5, gold: 0 };
    const stats = { hp: 25, attack: 7, defense: 3, agility: 5 };
    const { blows, won } = simulateFight(player, stats, hits);
    expect(won).toBe(true);
    expect(blows).toEqual([
      { by: 'hero', hit: true, damage: 7, heroHp: 30, enemyHp: 18 },
      { by: 'enemy', hit: true, damage: 5, heroHp: 25, enemyHp: 18 },
      { by: 'hero', hit: true, damage: 7, heroHp: 25, enemyHp: 11 },
      { by: 'enemy', hit: true, damage: 5, heroHp: 20, enemyHp: 11 },
      { by: 'hero', hit: true, damage: 7, heroHp: 20, enemyHp: 4 },
      { by: 'enemy', hit: true, damage: 5, heroHp: 15, enemyHp: 4 },
      { by: 'hero', hit: true, damage: 7, heroHp: 15, enemyHp: 0 },
    ]);
  });

  it('lets a blow miss without costing anything', () => {
    // The gatekeeper (AGI 3) lands 90 blows in 100 against this hero (AGI 5),
    // so a roll of .95 misses for it; the hero lands every roll.
    const state = {
      ...createInitialGameState(),
      mapId: 'floor1' as const,
      player: { hp: 30, attack: 12, defense: 2, agility: 5, gold: 0 },
    };
    const result = resolveCombat(state, enemy, rolls(0, 0.95, 0, 0.95, 0));
    expect(result.ok && result.state.player.hp).toBe(30);
    if (!result.ok || result.effect.kind !== 'enemyDefeated')
      throw new Error('expected a win');
    expect(result.effect.hpLost).toBe(0);
    expect(result.effect.blows.map((blow) => [blow.by, blow.hit])).toEqual([
      ['hero', true],
      ['enemy', false],
      ['hero', true],
      ['enemy', false],
      ['hero', true],
    ]);
    expect(result.effect.blows[1]).toMatchObject({ damage: 0, heroHp: 30 });
  });

  it('gives a hero who misses more enemy swings', () => {
    const quick = { hp: 12, attack: 7, defense: 1, agility: 8 };
    const hero = { hp: 30, attack: 10, defense: 2, agility: 5, gold: 0 };
    // Two hits kill it (9 damage each); the hero lands 85 in 100, so .9
    // misses and the enemy answers an extra time.
    const { blows } = simulateFight(hero, quick, rolls(0.9, 0, 0, 0, 0));
    expect(blows.map((blow) => [blow.by, blow.hit])).toEqual([
      ['hero', false],
      ['enemy', true],
      ['hero', true],
      ['enemy', true],
      ['hero', true],
    ]);
    expect(blows[blows.length - 1]).toMatchObject({ heroHp: 20, enemyHp: 0 });
  });

  it('plays a fixed roll sequence the same whatever the forecast does', () => {
    // Every roll below: enemy hits and follow-ups land, misses and procs
    // fall where they may. The forecast rework must not move one blow.
    const player = { hp: 50, attack: 11, defense: 3, agility: 5, gold: 0 };
    const foe = {
      hp: 34,
      attack: 9,
      defense: 2,
      agility: 4,
      firstStrike: true as const,
      doubleStrike: true as const,
      pierce: 1,
    };
    const { blows, won } = simulateFight(
      player,
      foe,
      rolls(
        0.1,
        0.2,
        0.3,
        0.35,
        0.5,
        0.25,
        0.6,
        0.1,
        0.15,
        0.96,
        0.05,
        0.5,
        0,
        0,
        0.99,
        0.98,
        0.97,
        0.96,
        0.95,
        0,
      ),
    );
    expect(won).toBe(true);
    expect(blows).toEqual([
      { by: 'enemy', hit: true, damage: 7, heroHp: 43, enemyHp: 34 },
      { by: 'enemy', hit: true, damage: 7, heroHp: 36, enemyHp: 34 },
      { by: 'hero', hit: true, damage: 9, heroHp: 36, enemyHp: 25 },
      { by: 'enemy', hit: true, damage: 7, heroHp: 29, enemyHp: 25 },
      { by: 'enemy', hit: true, damage: 7, heroHp: 22, enemyHp: 25 },
      { by: 'hero', hit: true, damage: 9, heroHp: 22, enemyHp: 16 },
      { by: 'enemy', hit: true, damage: 7, heroHp: 15, enemyHp: 16 },
      { by: 'hero', hit: true, damage: 9, heroHp: 15, enemyHp: 7 },
      { by: 'enemy', hit: true, damage: 7, heroHp: 8, enemyHp: 7 },
      { by: 'enemy', hit: true, damage: 7, heroHp: 1, enemyHp: 7 },
      { by: 'hero', hit: true, damage: 9, heroHp: 1, enemyHp: 0 },
    ]);
  });

  it('beats the hero back to the village when the rolls go against them', () => {
    // The average loss (9) leaves two HP to spare, but every blow landing
    // costs 10.
    const state = {
      ...createInitialGameState(),
      mapId: 'floor1' as const,
      tile: { x: 12, y: 5 },
      player: { hp: 10, attack: 12, defense: 2, agility: 5, gold: 4 },
    };
    const result = resolveCombat(state, enemy, hits);
    expect(result.ok).toBe(true);
    if (!result.ok || result.effect.kind !== 'heroDefeated')
      throw new Error('expected a defeat');
    const home = createInitialGameState();
    expect(result.state).toEqual({
      ...state,
      mapId: home.mapId,
      tile: home.tile,
      player: { ...state.player, hp: 9 },
    });
    expect(result.effect.enemyId).toBe('floor1-gatekeeper');
    expect(result.effect.blows[result.effect.blows.length - 1]).toMatchObject({
      by: 'enemy',
      heroHp: 0,
    });
  });

  // The forecast refuses a fight whose average cost reaches the hero's HP,
  // so each hero meets an enemy priced to beat exactly them: every blow
  // landing costs them their whole HP while the average stays below it.
  // (The foe of the 1 HP case deals half a point and strikes twice a turn,
  // the only shape whose all-landing cost reaches 1 with an average of 0.)
  const lostFightCases = [
    {
      hp: 200,
      hpLost: 20,
      foe: { hp: 25, attack: 105, defense: 0, agility: 5 },
    },
    { hp: 19, hpLost: 1, foe: { hp: 25, attack: 10, defense: 0, agility: 5 } },
    { hp: 9, hpLost: 0, foe: { hp: 25, attack: 5, defense: 0, agility: 5 } },
    {
      hp: 1,
      hpLost: 0,
      foe: {
        hp: 15,
        attack: 0.5,
        defense: 0,
        agility: 5,
        doubleStrike: true as const,
      },
    },
  ];
  for (const { hp, hpLost, foe } of lostFightCases) {
    it(`costs a beaten hero at ${hp} HP ${hpLost} HP and carries them home`, () => {
      const state = {
        ...createInitialGameState(),
        mapId: 'floor1' as const,
        tile: { x: 12, y: 5 },
        player: { hp, attack: 10, defense: 0, agility: 15, gold: 42 },
      };
      const bully: EnemyEntity = {
        kind: 'enemy',
        id: 'test-bully',
        tile: { x: 0, y: 0 },
        stats: foe,
        gold: 4,
      };
      const result = resolveCombat(state, bully, hits);
      expect(result.ok).toBe(true);
      if (!result.ok || result.effect.kind !== 'heroDefeated')
        throw new Error('expected a defeat');
      expect(result.effect.hpLost).toBe(hpLost);
      expect(result.state).toEqual({
        ...state,
        mapId: 'village',
        tile: { x: 15, y: 10 },
        player: { ...state.player, hp: hp - hpLost },
      });
    });
  }

  it('calls a fight that never ends lost instead of spinning', () => {
    // Its blows do nothing and the hero's never land.
    const harmless = { hp: 10, attack: 1, defense: 0, agility: 9 };
    const hero = { hp: 30, attack: 10, defense: 2, agility: 5, gold: 0 };
    expect(simulateFight(hero, harmless, () => 0.99).won).toBe(false);
  });
});

describe('combat traits', () => {
  const striker = {
    hp: 10,
    attack: 7,
    defense: 0,
    agility: 5,
    firstStrike: true as const,
  };
  const hero = { hp: 30, attack: 20, defense: 0, agility: 5, gold: 0 };
  const twin = {
    hp: 60,
    attack: 6,
    defense: 0,
    agility: 5,
    doubleStrike: true as const,
  };
  const strong = { hp: 100, attack: 20, defense: 0, agility: 5, gold: 0 };

  it('lets a first-strike enemy open even against a one-blow kill', () => {
    const { blows, won } = simulateFight(hero, striker, hits);
    expect(won).toBe(true);
    expect(blows).toEqual([
      { by: 'enemy', hit: true, damage: 7, heroHp: 23, enemyHp: 10 },
      { by: 'hero', hit: true, damage: 20, heroHp: 23, enemyHp: 0 },
    ]);
  });

  it('runs the opening turn once, then resumes hero-first rounds', () => {
    const { blows, won } = simulateFight({ ...hero, attack: 5 }, striker, hits);
    expect(won).toBe(true);
    expect(blows).toEqual([
      { by: 'enemy', hit: true, damage: 7, heroHp: 23, enemyHp: 10 },
      { by: 'hero', hit: true, damage: 5, heroHp: 23, enemyHp: 5 },
      { by: 'enemy', hit: true, damage: 7, heroHp: 16, enemyHp: 5 },
      { by: 'hero', hit: true, damage: 5, heroHp: 16, enemyHp: 0 },
    ]);
  });

  it('loses outright when the opening turn fells the hero', () => {
    const { blows, won } = simulateFight({ ...hero, hp: 7 }, striker, hits);
    expect(won).toBe(false);
    expect(blows).toEqual([
      { by: 'enemy', hit: true, damage: 7, heroHp: 0, enemyHp: 10 },
    ]);
  });

  it('appends a follow-up blow only when the 40% roll procs', () => {
    const noProc = simulateFight(strong, twin, rolls(0, 0, 0.5, 0, 0, 0.5, 0));
    expect(noProc.blows.map((blow) => blow.by)).toEqual([
      'hero',
      'enemy',
      'hero',
      'enemy',
      'hero',
    ]);
    const proc = simulateFight(
      strong,
      twin,
      rolls(0, 0, 0.39, 0, 0, 0, 0.39, 0, 0),
    );
    expect(proc.blows.map((blow) => blow.by)).toEqual([
      'hero',
      'enemy',
      'enemy',
      'hero',
      'enemy',
      'enemy',
      'hero',
    ]);
  });

  it('does not proc at exactly the 40% boundary', () => {
    const { blows } = simulateFight(
      strong,
      twin,
      rolls(0, 0, 0.4, 0, 0, 0.4, 0),
    );
    expect(blows.map((blow) => blow.by)).toEqual([
      'hero',
      'enemy',
      'hero',
      'enemy',
      'hero',
    ]);
  });

  it('gives the follow-up its own hit check, which can miss alone', () => {
    const quick = { hp: 100, attack: 20, defense: 0, agility: 8, gold: 0 };
    const { blows } = simulateFight(
      quick,
      twin,
      rolls(0, 0, 0.3, 0.9, 0, 0, 0.5, 0),
    );
    expect(blows.slice(0, 3).map((blow) => [blow.by, blow.hit])).toEqual([
      ['hero', true],
      ['enemy', true],
      ['enemy', false],
    ]);
    expect(blows[2]).toMatchObject({ damage: 0, heroHp: 94 });
  });

  it('still rolls the follow-up check after the first blow misses', () => {
    const quick = { hp: 100, attack: 20, defense: 0, agility: 8, gold: 0 };
    const { blows } = simulateFight(quick, twin, rolls(0, 0.9, 0.3, 0));
    expect(blows.map((blow) => [blow.by, blow.hit])).toEqual([
      ['hero', true],
      ['enemy', false],
      ['enemy', true],
      ['hero', true],
      ['enemy', true],
      ['enemy', true],
      ['hero', true],
    ]);
  });

  it('makes () => 0 the worst case: every follow-up procs and lands', () => {
    const { blows, won } = simulateFight(strong, { ...twin, hp: 30 }, hits);
    expect(won).toBe(true);
    expect(blows).toEqual([
      { by: 'hero', hit: true, damage: 20, heroHp: 100, enemyHp: 10 },
      { by: 'enemy', hit: true, damage: 6, heroHp: 94, enemyHp: 10 },
      { by: 'enemy', hit: true, damage: 6, heroHp: 88, enemyHp: 10 },
      { by: 'hero', hit: true, damage: 20, heroHp: 88, enemyHp: 0 },
    ]);
  });

  it('pierces only up to the hero DEF, never below zero', () => {
    const lancer = { hp: 40, attack: 10, defense: 0, agility: 5, pierce: 4 };
    const low = simulateFight(
      { hp: 100, attack: 10, defense: 3, agility: 5, gold: 0 },
      lancer,
      hits,
    );
    expect(low.blows[1]).toMatchObject({ by: 'enemy', damage: 10, heroHp: 90 });
    const high = simulateFight(
      { hp: 100, attack: 10, defense: 6, agility: 5, gold: 0 },
      lancer,
      hits,
    );
    expect(high.blows[1]).toMatchObject({ by: 'enemy', damage: 8, heroHp: 92 });
  });

  it('combines the taproot traits: an opening pierced turn, then answers', () => {
    const taproot = {
      hp: 96,
      attack: 59,
      defense: 41,
      agility: 3,
      firstStrike: true as const,
      pierce: 4,
    };
    const hero = { hp: 1000, attack: 43, defense: 43, agility: 3, gold: 0 };
    const { blows, won } = simulateFight(hero, taproot, hits);
    expect(won).toBe(true);
    expect(blows[0]).toEqual({
      by: 'enemy',
      hit: true,
      damage: 20,
      heroHp: 980,
      enemyHp: 96,
    });
    expect(blows[1]).toEqual({
      by: 'hero',
      hit: true,
      damage: 2,
      heroHp: 980,
      enemyHp: 94,
    });
    expect(blows).toHaveLength(96);
    expect(blows[95]).toEqual({
      by: 'hero',
      hit: true,
      damage: 2,
      heroHp: 40,
      enemyHp: 0,
    });
  });

  it('folds opening turns, follow-ups and pierce into the preview', () => {
    const hero = { hp: 100, attack: 12, defense: 4, agility: 5, gold: 0 };
    const base = { hp: 30, attack: 12, defense: 2, agility: 5 };
    expect(previewCombat(hero, base)).toEqual({
      winnable: true,
      hitsNeeded: 3,
      hpLoss: 16,
      heroHit: 1,
      enemyHit: 1,
      lossChance: 0,
    });
    expect(previewCombat(hero, { ...base, firstStrike: true })).toMatchObject({
      hpLoss: 24,
    });
    expect(previewCombat(hero, { ...base, doubleStrike: true })).toMatchObject({
      hpLoss: 22,
    });
    expect(previewCombat(hero, { ...base, pierce: 2 })).toMatchObject({
      hpLoss: 20,
    });
    expect(previewCombat(hero, { ...base, pierce: 9 })).toMatchObject({
      hpLoss: 24,
    });
    expect(
      previewCombat(hero, {
        ...base,
        firstStrike: true,
        doubleStrike: true,
        pierce: 4,
      }),
    ).toMatchObject({ hpLoss: 50 });
    expect(
      previewCombat({ ...hero, attack: 2 }, { ...base, pierce: 4 }),
    ).toEqual({ winnable: false, reason: 'combat-unwinnable' });
  });

  it('gates a traited forecast lethal where the plain one survives', () => {
    const hero = { hp: 20, attack: 12, defense: 4, agility: 5, gold: 0 };
    const base = { hp: 30, attack: 12, defense: 2, agility: 5 };
    expect(previewCombat(hero, base)).toMatchObject({ winnable: true });
    expect(previewCombat(hero, { ...base, firstStrike: true })).toEqual({
      winnable: false,
      reason: 'combat-lethal',
    });
    expect(previewCombat(hero, { ...base, pierce: 4 })).toEqual({
      winnable: false,
      reason: 'combat-lethal',
    });
  });

  it('prices the taproot at 48 expected blows of 20', () => {
    const taproot = {
      hp: 96,
      attack: 59,
      defense: 41,
      agility: 3,
      firstStrike: true as const,
      pierce: 4,
    };
    const hero = { hp: 961, attack: 43, defense: 43, agility: 3, gold: 0 };
    expect(previewCombat(hero, taproot)).toMatchObject({
      winnable: true,
      hitsNeeded: 48,
      hpLoss: 960,
    });
    expect(previewCombat({ ...hero, hp: 960 }, taproot)).toEqual({
      winnable: false,
      reason: 'combat-lethal',
    });
  });

  const lossChanceOf = (preview: CombatPreview): number => {
    if (!preview.winnable) throw new Error('expected a winnable forecast');
    return preview.lossChance;
  };

  describe('fight forecast', () => {
    // HP 139, ATK 37, DEF 35: the spec's example against the Core Guardian
    // (HP 114, ATK 59, DEF 18, AGI 2, first strike).
    const exampleHero = {
      hp: 139,
      attack: 37,
      defense: 35,
      agility: 5,
      gold: 0,
    };

    it('prices the guardian example at 122 HP and a 38% chance to lose', () => {
      const preview = previewCombat(exampleHero, boss.stats);
      if (!preview.winnable) throw new Error('expected a winnable forecast');
      expect(preview).toMatchObject({
        winnable: true,
        hitsNeeded: 6,
        hpLoss: 122,
        heroHit: 1,
        enemyHit: 0.85,
      });
      // Six enemy turns, each landing with p = 0.85: falling takes all six.
      expect(preview.lossChance).toBeCloseTo(0.85 ** 6, 10);
      expect(Math.round(preview.lossChance * 100)).toBe(38);
      expect(hasRealLossChance(preview)).toBe(true);
    });

    it('gives a fight that cannot kill a zero chance to lose', () => {
      // Every answer lands in the worst case and still costs 15 of 30.
      const preview = previewCombat(even, enemy.stats);
      if (!preview.winnable) throw new Error('expected a winnable forecast');
      expect(preview.lossChance).toBe(0);
      expect(hasRealLossChance(preview)).toBe(false);
    });

    it('raises the chance to lose for each enemy trait', () => {
      const hero = { hp: 24, attack: 12, defense: 4, agility: 5, gold: 0 };
      const base = { hp: 30, attack: 12, defense: 2, agility: 4 };
      // The hero is quicker, so the rounds are fixed: three hits, two
      // answers of 8, and 16 damage can never fell 24 HP.
      expect(previewCombat(hero, base)).toMatchObject({
        winnable: true,
        hpLoss: 15,
        lossChance: 0,
      });
      // First strike adds its answer: three blows of 8 can just kill.
      const opener = previewCombat(hero, { ...base, firstStrike: true });
      expect(opener).toMatchObject({ winnable: true, hpLoss: 23 });
      expect(lossChanceOf(opener)).toBeCloseTo(0.95 ** 3, 10);
      // A follow-up procs on 2 of 5 turns; 24 HP falls on 3 of 4 blows.
      const twin = previewCombat(hero, { ...base, doubleStrike: true });
      expect(twin).toMatchObject({ winnable: true, hpLoss: 21 });
      expect(lossChanceOf(twin)).toBeCloseTo(0.569297, 10);

      // A missy hero stretches the rounds, and pierce then crosses the
      // hero's HP one blow sooner than the plain blows do (three landed
      // blows of 10 fell 25 HP where plain blows need four of 8).
      const missyHero = { hp: 25, attack: 12, defense: 4, agility: 5, gold: 0 };
      const quick = { hp: 30, attack: 12, defense: 2, agility: 6 };
      const plain = previewCombat(missyHero, quick);
      expect(plain).toMatchObject({ winnable: true, hpLoss: 17 });
      const pierced = previewCombat(missyHero, { ...quick, pierce: 2 });
      expect(pierced).toMatchObject({ winnable: true, hpLoss: 22 });
      expect(lossChanceOf(pierced)).toBeGreaterThan(lossChanceOf(plain));
    });

    it('refuses the reading-room wisp one HP lower than before', () => {
      const wisp = findEntityById('floor2-reading-wisp-1');
      if (wisp?.kind !== 'enemy')
        throw new Error('floor2-reading-wisp-1 missing');
      const hero = (hp: number) => ({
        hp,
        attack: 35,
        defense: 16,
        agility: 5,
        gold: 0,
      });
      // Six hits kill it, so five wisp turns follow; each lands 19 of 20
      // main blows and procs 2 of 5 follow-ups of 30. That is exactly 199.5
      // expected, which now rounds up and refuses 200 HP.
      expect(previewCombat(hero(199), wisp.stats)).toEqual({
        winnable: false,
        reason: 'combat-lethal',
      });
      expect(previewCombat(hero(200), wisp.stats)).toEqual({
        winnable: false,
        reason: 'combat-lethal',
      });
      expect(previewCombat(hero(201), wisp.stats)).toMatchObject({
        winnable: true,
        hpLoss: 200,
      });
    });

    it('carries the discarded tail into the average, so a true half still rounds up', () => {
      // A one-hit enemy answering every missed swing with 2: the full
      // average is Σ 0.8·0.2^m·2m = exactly 0.5 HP. Averaging only the
      // fights the walk finished dropped the negligible tail and showed
      // 0; carrying the tail's damage so far pins the half, so it reads
      // 1 and refuses a 1-HP hero.
      const hero = { hp: 10, attack: 10, defense: 0, agility: 1, gold: 0 };
      const foe = { hp: 5, attack: 2, defense: 0, agility: 5 };
      const preview = previewCombat(hero, foe);
      if (!preview.winnable) throw new Error('expected a winnable forecast');
      expect(preview).toMatchObject({
        winnable: true,
        hitsNeeded: 1,
        hpLoss: 1,
        heroHit: 0.8,
        enemyHit: 1,
      });
      expect(previewCombat({ ...hero, hp: 1 }, foe)).toEqual({
        winnable: false,
        reason: 'combat-lethal',
      });
    });

    it('calls a fight that runs out of rounds lost, in the fight and the forecast', () => {
      // 130 hits at half a chance a swing: the enemy survives 200 rounds
      // all but always, and its single damage cannot even scratch the hero.
      const hero = { hp: 1000, attack: 10, defense: 9, agility: 5, gold: 0 };
      const endless = { hp: 1300, attack: 1, defense: 0, agility: 15 };
      expect(simulateFight(hero, endless, () => 1).won).toBe(false);
      const preview = previewCombat(hero, endless);
      expect(preview).toMatchObject({ winnable: true, hpLoss: 0 });
      expect(lossChanceOf(preview)).toBeGreaterThan(0.99);
      expect(lossChanceOf(preview)).toBeLessThan(1);
    });

    it('keeps a fight that outlasts the rounds winnable at no average cost', () => {
      // 201 certain hits to fell it, and not a scratch in return: nothing
      // finishes within 200 rounds, so the fight counts lost all the same
      // — but it is not refused, its average cost is 0, and the real fight
      // comes back unwon rather than never ending.
      const hero = { hp: 100, attack: 1, defense: 9, agility: 5, gold: 0 };
      const foe = { hp: 201, attack: 1, defense: 0, agility: 5 };
      expect(previewCombat(hero, foe)).toEqual({
        winnable: true,
        hitsNeeded: 201,
        hpLoss: 0,
        heroHit: 1,
        enemyHit: 1,
        lossChance: 1,
      });
      expect(simulateFight(hero, foe, () => 0).won).toBe(false);
    });

    it('weighs a substantial cap tail into the average, not the sliver that finished', () => {
      // 200 hits at half a chance a swing: within 200 rounds only 2^-200
      // of the fights finish, and the enemy's single damage piles up in
      // every round it is still standing. A tail this size is not
      // negligible, so at the cap its weight joins the average — there
      // its damage so far is its final damage in the capped process —
      // reading 200 HP all lost; dividing the piled-up damage by the
      // finished sliver alone instead refused a fight that costs 399.
      const hero = { hp: 1000, attack: 1, defense: 9, agility: 5, gold: 0 };
      const foe = { hp: 200, attack: 10, defense: 0, agility: 15 };
      const preview = previewCombat(hero, foe);
      if (!preview.winnable) throw new Error('expected a winnable forecast');
      expect(preview).toMatchObject({
        winnable: true,
        hitsNeeded: 200,
        hpLoss: 200,
        heroHit: 0.5,
        enemyHit: 1,
      });
      expect(preview.lossChance).toBe(1);
      expect(hasRealLossChance(preview)).toBe(true);
      // The real fight agrees it is lost at the rounds: a hero that never
      // lands against an enemy that always does runs out the clock.
      expect(simulateFight(hero, foe, () => 0.75).won).toBe(false);
    });

    it('turns the label red from a rounded 5% chance', () => {
      // 19 guardian turns must all land to reach 456 HP: 0.85^19 = 4.56%,
      // which rounds to a full 5 percent and counts as real.
      const borderline = previewCombat(
        { hp: 456, attack: 24, defense: 35, agility: 5, gold: 0 },
        boss.stats,
      );
      if (!borderline.winnable) throw new Error('expected a winnable forecast');
      expect(borderline).toMatchObject({ winnable: true, hpLoss: 388 });
      expect(Math.round(borderline.lossChance * 100)).toBe(5);
      expect(hasRealLossChance(borderline)).toBe(true);
      // One turn more: 0.85^20 = 3.88% rounds below the line and shows
      // nothing.
      const below = previewCombat(
        { hp: 480, attack: 24, defense: 35, agility: 5, gold: 0 },
        { hp: 120, attack: 59, defense: 18, agility: 2, firstStrike: true },
      );
      if (!below.winnable) throw new Error('expected a winnable forecast');
      expect(below).toMatchObject({ winnable: true, hpLoss: 408 });
      expect(Math.round(below.lossChance * 100)).toBe(4);
      expect(hasRealLossChance(below)).toBe(false);
      // Just under the line from the missy side: HP 414, ATK 37, DEF 0,
      // AGI 1. Six hits of 19 fell the guardian, the hero misses on 1 of
      // 20 swings, and the slower hero eats all 8 turns of 59 it needs
      // (7 of them reach 413 of 414): the chance is the chance those
      // swings stretch to 8, P(< 6 hits in 7 swings at 95%) = 4.438% —
      // the nearest the guardian gets to the line from below. It rounds
      // to 4 and shows nothing.
      const justBelow = previewCombat(
        { hp: 414, attack: 37, defense: 0, agility: 1, gold: 0 },
        boss.stats,
      );
      if (!justBelow.winnable) throw new Error('expected a winnable forecast');
      expect(justBelow).toMatchObject({ winnable: true, hpLoss: 373 });
      expect(justBelow.lossChance).toBeGreaterThan(0.0443);
      expect(justBelow.lossChance).toBeLessThan(0.045);
      expect(Math.round(justBelow.lossChance * 100)).toBe(4);
      expect(hasRealLossChance(justBelow)).toBe(false);
    });

    it('forecasts a fight the save lets hold fractional stats', () => {
      // save.ts accepts any finite stat, so a hand-edited save can hand
      // the walk a fractional blow; BigInt(damage) once threw RangeError
      // inside the forecast. The forecast now walks the same fractional
      // HP and damage arithmetic as the played fight.
      const hero = { hp: 20.5, attack: 10, defense: 2.5, agility: 5, gold: 0 };
      const foe = { hp: 12.5, attack: 6, defense: 0, agility: 5 };
      const preview = previewCombat(hero, foe);
      if (!preview.winnable) throw new Error('expected a winnable forecast');
      // Two hits fell 12.5 HP; the enemy answers once for 6 − 2.5 = 3.5.
      // The mean comes back in the hero's own HP and rounds half-up, as
      // every whole-fight mean does (the wisp's 199.5): 3.5 → 4.
      expect(preview).toMatchObject({ hitsNeeded: 2, hpLoss: 4 });
      expect(preview.lossChance).toBe(0);
    });

    it('preserves a fractional hit chance in the forecast', () => {
      const sentry = findEntityById('floor1-west-sentry');
      if (sentry?.kind !== 'enemy')
        throw new Error('floor1-west-sentry missing');
      // AGI 2.5 against the sentry's 3 lands 97.5% of the hero's swings.
      // Any miss in the three swings the hero needs gives the sentry its
      // third 4-HP answer, enough to fell 9 HP.
      const preview = previewCombat(
        { hp: 9, attack: 10, defense: 2, agility: 2.5, gold: 0 },
        sentry.stats,
      );
      if (!preview.winnable) throw new Error('expected a winnable forecast');
      expect(preview.heroHit).toBe(0.975);
      expect(preview.lossChance).toBeCloseTo(1 - 0.975 ** 3, 10);
      expect(hasRealLossChance(preview)).toBe(true);
    });

    it('uses the played fight’s fractional damage arithmetic in the forecast', () => {
      const sentry = findEntityById('floor1-west-sentry');
      if (sentry?.kind !== 'enemy')
        throw new Error('floor1-west-sentry missing');
      const hero = { hp: 219, attack: 2.4, defense: 2, agility: 3, gold: 0 };
      // The played fight subtracts 2.4 − 2 as a float, so 55 blows still
      // leave a hair of HP. It needs 56, and the sentry answers 55 times
      // for 220 HP — always lethal at 219.
      expect(simulateFight(hero, sentry.stats, hits).won).toBe(false);
      expect(previewCombat(hero, sentry.stats)).toEqual({
        winnable: false,
        reason: 'combat-lethal',
      });
    });

    it('does not call a hair of surviving fractional HP a loss', () => {
      const hero = { hp: 2.035, attack: 10, defense: 0, agility: 5, gold: 0 };
      const foe = { hp: 5.5, attack: 0.407, defense: 9, agility: 5 };
      // Five answers of 0.407 leave 1.1e-16 HP in the played fight, while
      // initialHp − remainingHp rounds back to the initial 2.035. The loss
      // share must read the HP positions, not that rounded damage total.
      expect(simulateFight(hero, foe, hits).won).toBe(true);
      const preview = previewCombat(hero, foe);
      if (!preview.winnable) throw new Error('expected a winnable forecast');
      expect(preview.hpLoss).toBe(2);
      expect(preview.lossChance).toBe(0);
    });

    it('rounds only the displayed mean for a fight with finer fractional stats', () => {
      // Three hero swings leave two answers of 1.2345678, about 2.47 HP;
      // the displayed whole-HP cost rounds that mean to 2.
      const hero = { hp: 50, attack: 10, defense: 0, agility: 5, gold: 0 };
      const foe = { hp: 30, attack: 1.2345678, defense: 0, agility: 5 };
      const preview = previewCombat(hero, foe);
      if (!preview.winnable) throw new Error('expected a winnable forecast');
      expect(preview).toMatchObject({ hitsNeeded: 3, hpLoss: 2 });
      expect(preview.lossChance).toBe(0);
    });

    it('agrees with played-out fights', () => {
      // A deterministic mulberry32, so a failure replays exactly.
      const seeded = (seed: number): Rng => {
        let state = seed;
        return () => {
          state = (state + 0x6d2b79f5) | 0;
          let t = Math.imul(state ^ (state >>> 15), 1 | state);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      };
      // Plays the fight through the same simulateFight the game runs, so
      // the sample can only diverge from the forecast if the two really
      // disagree. An unwon fight (fell, or out of rounds) matches the
      // forecast's lost share; its damage is the hero's whole HP.
      const SAMPLES = 20000;
      const check = (
        player: PlayerStats,
        foe: EnemyEntity['stats'],
        seed: number,
      ) => {
        const preview = previewCombat(player, foe);
        if (!preview.winnable) throw new Error('expected a winnable forecast');
        const { hpLoss, lossChance: chance } = preview;
        const rng = seeded(seed);
        let lost = 0;
        let wonFights = 0;
        let wonDamage = 0;
        for (let i = 0; i < SAMPLES; i++) {
          const { blows, won } = simulateFight(player, foe, rng);
          if (!won) {
            lost++;
            continue;
          }
          wonFights++;
          wonDamage += player.hp - blows[blows.length - 1]!.heroHp;
        }
        expect(lost / SAMPLES).toBeGreaterThanOrEqual(chance - 0.02);
        expect(lost / SAMPLES).toBeLessThanOrEqual(chance + 0.02);
        const average = wonDamage / wonFights;
        // A won fight never costs more than the average that also counts
        // the lost ones.
        expect(average).toBeLessThanOrEqual(hpLoss + 0.5);
        // Where the fight cannot kill, every played fight is won, so the
        // won fights' average is the forecast's average outright.
        if (chance <= 0.005) {
          expect(average).toBeGreaterThanOrEqual(hpLoss * 0.95 - 0.5);
          expect(average).toBeLessThanOrEqual(hpLoss * 1.05 + 0.5);
        }
      };
      check(exampleHero, boss.stats, 20260101);
      check(
        { hp: 25, attack: 12, defense: 4, agility: 5, gold: 0 },
        { hp: 30, attack: 12, defense: 2, agility: 6, doubleStrike: true },
        20260102,
      );
      check(
        { hp: 35, attack: 15, defense: 6, agility: 5, gold: 0 },
        {
          hp: 44,
          attack: 8,
          defense: 5,
          agility: 7,
          firstStrike: true,
          doubleStrike: true,
          pierce: 2,
        },
        20260103,
      );
      // A fight that cannot kill: won fights are all of them, so the
      // damage check applies outright.
      check(
        { hp: 24, attack: 12, defense: 4, agility: 5, gold: 0 },
        { hp: 30, attack: 12, defense: 2, agility: 4 },
        20260104,
      );
    });

    it('keeps the closed formula where no exact half is involved', () => {
      // The forecast must land where the old closed form landed, except at
      // an exact half, which now always rounds up whatever the floats did.
      const oldLoss = (
        player: PlayerStats,
        foe: EnemyEntity['stats'],
      ): number => {
        const playerDamage = Math.max(
          0,
          player.attack - Math.max(0, foe.defense),
        );
        const hitsNeeded = Math.ceil(foe.hp / playerDamage);
        const heroHit = hitChance(player.agility, foe.agility);
        const enemyHit = hitChance(foe.agility, player.agility);
        const enemyDamage = Math.max(
          0,
          foe.attack - Math.max(0, player.defense - (foe.pierce ?? 0)),
        );
        const enemyTurns = hitsNeeded / heroHit - 1 + (foe.firstStrike ? 1 : 0);
        const swings = 1 + (foe.doubleStrike ? 0.4 : 0);
        return Math.round(enemyTurns * swings * enemyHit * enemyDamage);
      };
      // The same average in exact twentieths: every roll chance is a
      // multiple of a twentieth, so the exact half is detectable.
      const exactLoss = (
        player: PlayerStats,
        foe: EnemyEntity['stats'],
      ): { halfUp: number; half: boolean } => {
        const playerDamage = Math.max(
          0,
          player.attack - Math.max(0, foe.defense),
        );
        const hitsNeeded = Math.ceil(foe.hp / playerDamage);
        const heroHit20 = Math.round(
          hitChance(player.agility, foe.agility) * 20,
        );
        const enemyHit20 = Math.round(
          hitChance(foe.agility, player.agility) * 20,
        );
        const enemyDamage = Math.max(
          0,
          foe.attack - Math.max(0, player.defense - (foe.pierce ?? 0)),
        );
        const turns20 = BigInt(
          hitsNeeded * 20 - (foe.firstStrike ? 0 : heroHit20),
        );
        const swings20 = BigInt(20 + (foe.doubleStrike ? 8 : 0));
        const num = turns20 * swings20 * BigInt(enemyHit20 * enemyDamage);
        const den = BigInt(heroHit20 * 400);
        return {
          halfUp: Number((2n * num + den) / (2n * den)),
          half: (2n * num) % (2n * den) === den,
        };
      };
      const player = { hp: 4000, attack: 30, defense: 4, agility: 5, gold: 0 };
      for (const hitsNeeded of [1, 2, 3, 5, 8]) {
        for (const enemyDamage of [4, 24]) {
          for (const enemyAgility of [2, 4, 5, 6, 8, 15]) {
            for (const firstStrike of [false, true]) {
              for (const doubleStrike of [false, true]) {
                for (const pierce of [0, 3]) {
                  const foe: EnemyEntity['stats'] = {
                    hp: (hitsNeeded - 1) * 12 + 1,
                    attack: enemyDamage + (pierce ? 1 : 4),
                    defense: 18,
                    agility: enemyAgility,
                    ...(firstStrike ? { firstStrike: true } : {}),
                    ...(doubleStrike ? { doubleStrike: true } : {}),
                    pierce,
                  };
                  const label = `${hitsNeeded}/${enemyDamage}/agi${enemyAgility}/${firstStrike ? 'fs' : ''}${doubleStrike ? 'ds' : ''}${pierce ? 'p' : ''}`;
                  const preview = previewCombat(player, foe);
                  if (!preview.winnable)
                    throw new Error(`unexpected refusal at ${label}`);
                  const exact = exactLoss(player, foe);
                  expect(preview.hpLoss, label).toBe(exact.halfUp);
                  if (exact.half) {
                    const old = oldLoss(player, foe);
                    expect(
                      old === exact.halfUp || old === exact.halfUp - 1,
                      `${label} old ${old} vs ${exact.halfUp}`,
                    ).toBe(true);
                  } else {
                    expect(preview.hpLoss, label).toBe(oldLoss(player, foe));
                  }
                }
              }
            }
          }
        }
      }
    }, 30_000);
  });

  const stateAt = (player: typeof hero) => ({
    ...createInitialGameState(),
    mapId: 'floor1' as const,
    player,
  });
  const entityWith = (
    id: string,
    stats: EnemyEntity['stats'],
  ): EnemyEntity => ({
    kind: 'enemy',
    id,
    tile: { x: 0, y: 0 },
    stats,
    gold: 4,
  });

  it('commits a first-strike replay through resolveCombat', () => {
    const result = resolveCombat(stateAt(hero), entityWith('a', striker), hits);
    if (!result.ok || result.effect.kind !== 'enemyDefeated')
      throw new Error('expected a win');
    expect(result.effect.blows.map((blow) => blow.by)).toEqual([
      'enemy',
      'hero',
    ]);
    expect(result.effect.hpLost).toBe(7);
    expect(result.state.player).toMatchObject({ hp: 23, gold: 4 });
  });

  it('beats the hero back when the opening blow lands for the worst case', () => {
    const ambusher = entityWith('b', {
      hp: 10,
      attack: 20,
      defense: 0,
      agility: 5,
      firstStrike: true,
    });
    const result = resolveCombat(
      stateAt({ hp: 20, attack: 20, defense: 0, agility: 8, gold: 0 }),
      ambusher,
      hits,
    );
    if (!result.ok || result.effect.kind !== 'heroDefeated')
      throw new Error('expected a defeat');
    expect(result.effect.blows).toEqual([
      { by: 'enemy', hit: true, damage: 20, heroHp: 0, enemyHp: 10 },
    ]);
    const home = createInitialGameState();
    expect(result.state).toMatchObject({
      mapId: home.mapId,
      tile: home.tile,
      player: { hp: 18 },
    });
  });

  it('replays follow-up blows through resolveCombat', () => {
    const result = resolveCombat(
      stateAt({ hp: 100, attack: 10, defense: 0, agility: 5, gold: 0 }),
      entityWith('c', {
        hp: 30,
        attack: 6,
        defense: 0,
        agility: 5,
        doubleStrike: true,
      }),
      hits,
    );
    if (!result.ok || result.effect.kind !== 'enemyDefeated')
      throw new Error('expected a win');
    expect(result.effect.blows.map((blow) => blow.by)).toEqual([
      'hero',
      'enemy',
      'enemy',
      'hero',
      'enemy',
      'enemy',
      'hero',
    ]);
    expect(result.effect.hpLost).toBe(24);
  });

  it('keeps the stored defense when pierce shaves it for a fight', () => {
    const result = resolveCombat(
      stateAt({ hp: 30, attack: 20, defense: 6, agility: 5, gold: 0 }),
      entityWith('d', {
        hp: 25,
        attack: 10,
        defense: 0,
        agility: 5,
        pierce: 4,
      }),
      hits,
    );
    if (!result.ok || result.effect.kind !== 'enemyDefeated')
      throw new Error('expected a win');
    expect(result.effect.hpLost).toBe(8);
    expect(result.state.player).toMatchObject({ hp: 22, defense: 6 });
  });
});
