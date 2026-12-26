import { createInitialGameState } from './state';
import type {
  ActionResult,
  Blow,
  CombatPreview,
  EnemyEntity,
  GameState,
  PlayerStats,
  Rng,
  WinnableCombatPreview,
} from './types';

// A blow lands unless its target is more agile than the striker: each AGI
// point the striker lacks costs MISS_PERCENT_PER_AGI of its hits, down to
// MIN_HIT_PERCENT. At equal AGI or better every blow lands, so an enemy no
// quicker than the hero never makes them miss.
const MISS_PERCENT_PER_AGI = 5;
const MIN_HIT_PERCENT = 50;
// A fight that has not ended by now is called lost, so a stuck Rng cannot
// spin forever. The forecast stops at the same round and counts whatever
// is still unfinished as lost too.
const MAX_ROUNDS = 200;
const DOUBLE_STRIKE_CHANCE = 0.4;
// Roll chances move in five-percent steps, so the forecast carries each
// roll as an exact integer weight over twenty — no floats in the spread.
const ROLL_SCALE = 20n;
// The forecast stops early once the chance of still fighting is under one
// in a trillion; whatever remains then counts as unfinished (lost).
const NEGLIGIBLE = 1_000_000_000_000n;

export function hitChance(
  strikerAgility: number,
  targetAgility: number,
): number {
  const lacking = Math.max(0, targetAgility - strikerAgility);
  return Math.max(MIN_HIT_PERCENT, 100 - MISS_PERCENT_PER_AGI * lacking) / 100;
}

// What one landed blow deals: pierce ignores that much of the defender's
// DEF, and a blow can never heal its target.
function blowDamage(
  strikerAttack: number,
  defenderDefense: number,
  pierce = 0,
): number {
  return Math.max(0, strikerAttack - Math.max(0, defenderDefense - pierce));
}

// --- One description of a fight -------------------------------------------
//
// A fight is a chain of yes/no rolls: the hero swings, the enemy answers,
// a double-strike enemy may swing again. Each phase asks one roll, and
// each answer (landed or missed) brings the position that follows. The
// real fight and the forecast both walk this machine; only how they pick
// an answer differs.

type Fight = Readonly<{
  heroHit: number;
  enemyHit: number;
  heroDamage: number;
  enemyDamage: number;
  firstStrike: boolean;
  doubleStrike: boolean;
}>;

type FightPhase =
  | 'open' // the first-strike enemy's turn before the trading starts
  | 'hero' // the hero is about to swing (a fresh round each return here)
  | 'enemy' // the enemy is answering the hero's swing
  | 'again' // did the double-strike enemy proc a follow-up?
  | 'follow-up' // the procced follow-up is about to strike
  | 'won'; // the enemy has fallen

type FightPosition = Readonly<{
  phase: FightPhase;
  // Rounds of trading played; the opening turn runs at round -1 so it
  // spends no round. Rounds stop at MAX_ROUNDS.
  round: number;
  // The hero's HP may run past zero: the forecast reads the damage the
  // enemy deals before it falls, fall or no fall.
  heroHp: number;
  enemyHp: number;
}>;

type FightRoll = Readonly<{
  by: 'hero' | 'enemy' | 'again';
  chance: number;
  damage: number;
}>;

function describeFight(
  player: PlayerStats,
  enemy: EnemyEntity['stats'],
): Fight {
  return {
    heroHit: hitChance(player.agility, enemy.agility),
    enemyHit: hitChance(enemy.agility, player.agility),
    heroDamage: blowDamage(player.attack, enemy.defense),
    enemyDamage: blowDamage(enemy.attack, player.defense, enemy.pierce),
    firstStrike: enemy.firstStrike === true,
    doubleStrike: enemy.doubleStrike === true,
  };
}

// The roll the position asks next.
function rollAt(fight: Fight, position: FightPosition): FightRoll {
  switch (position.phase) {
    case 'hero':
      return { by: 'hero', chance: fight.heroHit, damage: fight.heroDamage };
    case 'open':
    case 'enemy':
    case 'follow-up':
      return { by: 'enemy', chance: fight.enemyHit, damage: fight.enemyDamage };
    case 'again':
      return { by: 'again', chance: DOUBLE_STRIKE_CHANCE, damage: 0 };
    case 'won':
      throw new Error('the fight is already won');
  }
}

// The position one answer brings: damage dealt, a side fallen, the phase
// that follows. An enemy answer ends the round (back to the hero's swing,
// one round spent); the hero's swing ends the fight when the enemy falls.
function answerRoll(
  fight: Fight,
  position: FightPosition,
  roll: FightRoll,
  landed: boolean,
): FightPosition {
  if (roll.by === 'hero') {
    const enemyHp = landed
      ? Math.max(0, position.enemyHp - roll.damage)
      : position.enemyHp;
    return enemyHp === 0
      ? { ...position, phase: 'won', enemyHp: 0 }
      : { ...position, phase: 'enemy', enemyHp };
  }
  if (roll.by === 'again') {
    return landed
      ? { ...position, phase: 'follow-up' }
      : { ...position, phase: 'hero', round: position.round + 1 };
  }
  // An enemy blow: the opening turn, the answer, or the follow-up. The
  // hero's HP is not stopped at zero here; the fighters read it as they
  // need to.
  const heroHp = landed ? position.heroHp - roll.damage : position.heroHp;
  const strikesAgain = fight.doubleStrike && position.phase !== 'follow-up';
  return strikesAgain
    ? { ...position, phase: 'again', heroHp }
    : { ...position, phase: 'hero', round: position.round + 1, heroHp };
}

// --- The real fight --------------------------------------------------------

// Plays a fight out blow by blow along the one description, asking the Rng
// at each roll: a first-strike enemy takes one turn before the trading
// starts, then the two trade until one side is down, a double-strike enemy
// rolling for a follow-up each of its turns. A blow lands when its roll
// falls under the striker's hit chance.
export function simulateFight(
  player: PlayerStats,
  enemy: EnemyEntity['stats'],
  rng: Rng,
): Readonly<{ blows: readonly Blow[]; won: boolean }> {
  const fight = describeFight(player, enemy);
  let position: FightPosition = {
    phase: fight.firstStrike ? 'open' : 'hero',
    round: fight.firstStrike ? -1 : 0,
    heroHp: player.hp,
    enemyHp: enemy.hp,
  };
  const blows: Blow[] = [];
  for (;;) {
    if (position.phase === 'hero' && position.round === MAX_ROUNDS)
      return { blows, won: false };
    const roll = rollAt(fight, position);
    const landed = rng() < roll.chance;
    position = answerRoll(fight, position, roll, landed);
    if (roll.by !== 'again')
      blows.push({
        by: roll.by,
        hit: landed,
        damage: landed ? roll.damage : 0,
        heroHp: Math.max(0, position.heroHp),
        enemyHp: position.enemyHp,
      });
    if (position.phase === 'won') return { blows, won: true };
    if (roll.by === 'enemy' && landed && position.heroHp <= 0)
      return { blows, won: false };
  }
}

// --- The forecast ----------------------------------------------------------

// 20 to the n, grown on demand: a fight never needs more than a few
// hundred rolls' worth.
const POW20: bigint[] = [1n];
function pow20(rolls: number): bigint {
  while (POW20.length <= rolls)
    POW20.push(POW20[POW20.length - 1]! * ROLL_SCALE);
  return POW20[rolls]!;
}

type Bucket = { weight: bigint; rolls: number };

type LivePosition = { position: FightPosition; weight: bigint; rolls: number };

// Merges an equal position into a map, renormalizing the smaller roll
// count up so the weights stay exact and comparable.
function mergeLive(
  buckets: Map<string, LivePosition>,
  position: FightPosition,
  weight: bigint,
  rolls: number,
): void {
  const key = `${position.phase}:${position.enemyHp}:${position.heroHp}:${position.round}`;
  const found = buckets.get(key);
  if (!found) {
    buckets.set(key, { position, weight, rolls });
    return;
  }
  if (found.rolls < rolls) {
    found.weight *= pow20(rolls - found.rolls);
    found.rolls = rolls;
  } else if (found.rolls > rolls) {
    weight *= pow20(found.rolls - rolls);
  }
  found.weight += weight;
}

// Is the chance still fighting under one in a trillion?
function negligible(positions: Map<string, LivePosition>): boolean {
  let top = 0;
  for (const entry of positions.values())
    if (entry.rolls > top) top = entry.rolls;
  let sum = 0n;
  for (const entry of positions.values())
    sum += entry.weight * pow20(top - entry.rolls);
  return sum * NEGLIGIBLE < pow20(top);
}

// Walks the description down every branch: level by level through the
// round's rolls, merging equal positions by adding their chances. Ends
// with the exact spread of damage the enemy deals before it falls (the
// hero is allowed to fall mid-fight and the fight goes on), plus whatever
// is still fighting when the rounds run out or the rest goes negligible.
// The still-fighting positions are kept apart: they count lost, and the
// average reads the damage they have already dealt. `capped` says which
// stop it was: the round cap, or a negligible tail.
function forecastSpread(
  fight: Fight,
  heroHp: number,
  enemyHp: number,
): {
  finishedWeight: bigint; // fights the enemy lost, scaled to topRolls
  fallenWeight: bigint; // of those, those that reached the hero's HP
  damageWeight: bigint; // of those, weighted by the damage dealt
  snappedWeight: bigint; // still fighting at the stop, scaled to topRolls
  snappedDamageWeight: bigint; // of those, weighted by damage dealt so far
  topRolls: number;
  capped: boolean; // the stop was the round cap, not a negligible tail
} {
  const yesOf = (roll: FightRoll): bigint =>
    BigInt(Math.round(roll.chance * 20));

  // Fights the enemy lost, bucketed by the total damage they took.
  const fallen = new Map<number, Bucket>();
  const start: FightPosition = {
    phase: fight.firstStrike ? 'open' : 'hero',
    round: fight.firstStrike ? -1 : 0,
    heroHp,
    enemyHp,
  };
  let frontier = new Map<string, LivePosition>([
    [
      `${start.phase}:${start.enemyHp}:${start.heroHp}:${start.round}`,
      { position: start, weight: 1n, rolls: 0 },
    ],
  ]);
  let round = start.round;
  while (round < MAX_ROUNDS && frontier.size > 0) {
    if (negligible(frontier)) break;
    // Each level of the round: every live position asks its roll and both
    // answers move on. Positions entering the next round wait out the
    // rest of this one.
    let batch = frontier;
    const openings = new Map<string, LivePosition>();
    while (batch.size > 0) {
      const successors = new Map<string, LivePosition>();
      for (const entry of batch.values()) {
        const roll = rollAt(fight, entry.position);
        const yes = yesOf(roll);
        for (const landed of [true, false]) {
          const weight = landed
            ? entry.weight * yes
            : entry.weight * (ROLL_SCALE - yes);
          // A certain roll has no other answer; drop it instead of dragging
          // a zero-weight position through the rest of the fight.
          if (weight === 0n) continue;
          const next = answerRoll(fight, entry.position, roll, landed);
          if (next.phase === 'won') {
            mergeBucket(fallen, heroHp - next.heroHp, weight, entry.rolls + 1);
          } else if (next.round > round) {
            mergeLive(openings, next, weight, entry.rolls + 1);
          } else {
            mergeLive(successors, next, weight, entry.rolls + 1);
          }
        }
      }
      batch = successors;
    }
    frontier = openings;
    round++;
  }

  // Everything still fighting when the walk stopped is unfinished. Its
  // damage so far is kept with it: a fight the walk gave up on has still
  // dealt real damage, and dropping it would nudge every average down.
  let topRolls = 0;
  for (const entry of frontier.values())
    if (entry.rolls > topRolls) topRolls = entry.rolls;
  for (const bucket of fallen.values())
    if (bucket.rolls > topRolls) topRolls = bucket.rolls;
  let finishedWeight = 0n;
  let fallenWeight = 0n;
  let damageWeight = 0n;
  for (const [damage, bucket] of fallen) {
    const scaled = bucket.weight * pow20(topRolls - bucket.rolls);
    finishedWeight += scaled;
    damageWeight += scaled * BigInt(damage);
    if (damage >= heroHp) fallenWeight += scaled;
  }
  let snappedWeight = 0n;
  let snappedDamageWeight = 0n;
  for (const entry of frontier.values()) {
    const scaled = entry.weight * pow20(topRolls - entry.rolls);
    snappedWeight += scaled;
    snappedDamageWeight += scaled * BigInt(heroHp - entry.position.heroHp);
  }
  return {
    finishedWeight,
    fallenWeight,
    damageWeight,
    snappedWeight,
    snappedDamageWeight,
    topRolls,
    capped: round >= MAX_ROUNDS,
  };
}

// Merges two equal finished positions (same damage dealt), renormalizing
// the smaller roll count up.
function mergeBucket<K>(
  buckets: Map<K, Bucket>,
  key: K,
  weight: bigint,
  rolls: number,
): void {
  const found = buckets.get(key);
  if (!found) {
    buckets.set(key, { weight, rolls });
    return;
  }
  if (found.rolls < rolls) {
    found.weight *= pow20(rolls - found.rolls);
    found.rolls = rolls;
  } else if (found.rolls > rolls) {
    weight *= pow20(found.rolls - rolls);
  }
  found.weight += weight;
}

// The fewest power of ten (1, 10, 100, 1000) that makes every value
// whole — 0 when none does within 1000. A hair of float drift counts as
// whole: stats are hand-entered decimals, not float products.
function wholeScale(values: readonly number[]): number {
  const wholeAt = (value: number, scale: number): boolean =>
    Math.abs(value * scale - Math.round(value * scale)) < 1e-9;
  for (const scale of [1, 10, 100, 1000])
    if (values.every((value) => wholeAt(value, scale))) return scale;
  return 0;
}

// A weight ratio as a plain number. The exact weights outrun Number long
// before the fight is over, so both are shifted down by the same power of
// twenty first — a relative hair off, far below anything a percentage
// shows.
function toFraction(
  numerator: bigint,
  denominator: bigint,
  rolls: number,
): number {
  const shift = Math.max(0, rolls - 25);
  return Number(numerator / pow20(shift)) / Number(denominator / pow20(shift));
}

// A chance to lose worth warning about: one that rounds to a full five
// percent, so the map label and the prompt agree at the boundary. A plain
// comparison against 0.05 would miss an exact 5% that floating-point
// error leaves just below.
export function hasRealLossChance(preview: WinnableCombatPreview): boolean {
  return Math.round(preview.lossChance * 100) >= 5;
}

// The fight's cost on average, and the chance it costs everything. Both
// come off the forecast's spread: the expected loss is the spread's
// average taken as if the hero could not fall, rounded with every exact
// half up; the chance to lose is the share of it that reaches the hero's
// HP, plus whatever never finished. The unfinished fights stand in the
// average at the damage they have already dealt, and whether their weight
// joins the denominator follows why the walk stopped: a negligible tail
// keeps it out, so it can neither round a half off nor invent a cost,
// while at the round cap it joins — there that damage so far is the
// fight's final damage in the capped process, so the mean over all fights
// is the true one (nothing finished under it reads the tail's weight
// alone). The refusal reads the same numbers it shows.
export function previewCombat(
  player: PlayerStats,
  enemy: EnemyEntity['stats'],
): CombatPreview {
  const fight = describeFight(player, enemy);
  if (fight.heroDamage <= 0)
    return { winnable: false, reason: 'combat-unwinnable' };
  // save.ts accepts any finite stat, so a hand-edited save can hand the
  // walk a fractional HP or blow and BigInt would throw on one. Scale the
  // whole fight to whole numbers (fewest powers of ten, rounding when
  // none fits) and divide the scale back out of the mean below.
  const scale =
    wholeScale([player.hp, enemy.hp, fight.heroDamage, fight.enemyDamage]) || 1;
  const toWhole = (value: number): number => {
    const scaled = value * scale;
    return Number.isInteger(scaled) ? scaled : Math.round(scaled);
  };
  const spread = forecastSpread(
    {
      ...fight,
      heroDamage: toWhole(fight.heroDamage),
      enemyDamage: toWhole(fight.enemyDamage),
    },
    toWhole(player.hp),
    toWhole(enemy.hp),
  );
  const meanWeight = spread.capped
    ? spread.finishedWeight + spread.snappedWeight
    : spread.finishedWeight;
  // The weights read in scaled units, so the half-up rounding divides the
  // scale back in and the mean is the real expected loss.
  const scaleB = BigInt(scale);
  const hpLoss = Number(
    (2n * (spread.damageWeight + spread.snappedDamageWeight) +
      scaleB * meanWeight) /
      (2n * scaleB * meanWeight),
  );
  if (hpLoss >= player.hp) return { winnable: false, reason: 'combat-lethal' };
  const lossChance = toFraction(
    spread.fallenWeight + spread.snappedWeight,
    spread.finishedWeight + spread.snappedWeight,
    spread.topRolls,
  );
  return {
    winnable: true,
    hitsNeeded: Math.ceil(enemy.hp / fight.heroDamage),
    hpLoss,
    heroHit: fight.heroHit,
    enemyHit: fight.enemyHit,
    lossChance,
  };
}

export function resolveCombat(
  state: GameState,
  enemy: EnemyEntity,
  rng: Rng,
): ActionResult {
  const preview = previewCombat(state.player, enemy.stats);
  if (!preview.winnable) return { ok: false, reason: preview.reason };
  if (state.defeatedEnemyIds.includes(enemy.id)) {
    return {
      ok: true,
      state,
      effect: {
        kind: 'enemyDefeated',
        enemyId: enemy.id,
        hpLost: 0,
        gold: 0,
        blows: [],
      },
    };
  }
  const { blows, won } = simulateFight(state.player, enemy.stats, rng);
  if (!won) {
    // Beaten back: the hero wakes where the run began, HP and gold as they
    // were, and the enemy stands untouched.
    const { mapId, tile } = createInitialGameState();
    return {
      ok: true,
      state: { ...state, mapId, tile },
      effect: { kind: 'heroDefeated', enemyId: enemy.id, blows },
    };
  }
  const hp = blows[blows.length - 1]!.heroHp;
  return {
    ok: true,
    state: {
      ...state,
      player: {
        ...state.player,
        hp,
        gold: state.player.gold + enemy.gold,
      },
      defeatedEnemyIds: [...state.defeatedEnemyIds, enemy.id],
    },
    effect: {
      kind: 'enemyDefeated',
      enemyId: enemy.id,
      hpLost: state.player.hp - hp,
      gold: enemy.gold,
      blows,
    },
  };
}
