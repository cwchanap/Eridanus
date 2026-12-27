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
// Roll chances are read in the decimal steps a stat with three decimals
// can make: one thousandth of AGI is 0.005%, one roll in twenty thousand.
// Reducing each ratio keeps ordinary five-percent fights on twentieths.
const CHANCE_SCALE = 20000n;
// Authored rolls never use a coarser step than a twentieth; keeping that
// as the smallest shared scale also preserves the established fight math.
const BASE_ROLL_SCALE = 20n;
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
  | 'follow-up'; // the procced follow-up is about to strike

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
    return { ...position, phase: 'enemy', enemyHp };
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
    if (roll.by === 'hero' && position.enemyHp === 0)
      return { blows, won: true };
    if (roll.by === 'enemy' && landed && position.heroHp <= 0)
      return { blows, won: false };
  }
}

// --- The forecast ----------------------------------------------------------

// The roll scale to the n, grown on demand for each scale: a fight never
// needs more than a few hundred rolls' worth.
const ROLL_POWERS = new Map<bigint, bigint[]>();
function powRoll(scale: bigint, rolls: number): bigint {
  let powers = ROLL_POWERS.get(scale);
  if (!powers) {
    powers = [1n];
    ROLL_POWERS.set(scale, powers);
  }
  while (powers.length <= rolls)
    powers.push(powers[powers.length - 1]! * scale);
  return powers[rolls]!;
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

const lcm = (a: bigint, b: bigint): bigint => (a / gcd(a, b)) * b;

// The chance's exact decimal ratio at CHANCE_SCALE, reduced so ordinary
// twentieths do not swell the weights. A chance with finer decimal places
// rounds to the nearest 1/20,000, the finest step three decimals of AGI
// can make.
function reducedChance(chance: number): { yes: bigint; scale: bigint } {
  const yes = BigInt(Math.round(chance * Number(CHANCE_SCALE)));
  const divisor = gcd(yes, CHANCE_SCALE);
  return { yes: yes / divisor, scale: CHANCE_SCALE / divisor };
}

// The least shared denominator of the chances this fight can roll.
function fightRollScale(fight: Fight): bigint {
  const chances = [fight.heroHit, fight.enemyHit];
  if (fight.doubleStrike) chances.push(DOUBLE_STRIKE_CHANCE);
  return chances
    .map((chance) => reducedChance(chance).scale)
    .reduce(lcm, BASE_ROLL_SCALE);
}

// The yes branch's exact integer weight at the fight's shared scale.
function chanceWeight(chance: number, scale: bigint): bigint {
  const reduced = reducedChance(chance);
  return reduced.yes * (scale / reduced.scale);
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
  scale: bigint,
): void {
  const key = `${position.phase}:${position.enemyHp}:${position.heroHp}:${position.round}`;
  const found = buckets.get(key);
  if (!found) {
    buckets.set(key, { position, weight, rolls });
    return;
  }
  const top = Math.max(found.rolls, rolls);
  found.weight =
    found.weight * powRoll(scale, top - found.rolls) +
    weight * powRoll(scale, top - rolls);
  found.rolls = top;
}

// Is the chance still fighting under one in a trillion?
function negligible(
  positions: Map<string, LivePosition>,
  scale: bigint,
): boolean {
  let top = 0;
  for (const entry of positions.values())
    if (entry.rolls > top) top = entry.rolls;
  let sum = 0n;
  for (const entry of positions.values())
    sum += entry.weight * powRoll(scale, top - entry.rolls);
  return sum * NEGLIGIBLE < powRoll(scale, top);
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
  // Number-weighted damage sums for fractional HP and damage, scaled down
  // by the same power of the roll scale as their matching weight totals.
  damageWeightFloat: number;
  snappedDamageWeightFloat: number;
  finishedWeightFloat: number;
  snappedWeightFloat: number;
  exactDamage: boolean; // damageWeight is exact, not only the float sums
  topRolls: number;
  capped: boolean; // the stop was the round cap, not a negligible tail
} {
  const scale = fightRollScale(fight);
  const yeses = new Map<number, bigint>();
  const yesOf = (roll: FightRoll): bigint => {
    const found = yeses.get(roll.chance);
    if (found !== undefined) return found;
    const yes = chanceWeight(roll.chance, scale);
    yeses.set(roll.chance, yes);
    return yes;
  };
  const pow = (rolls: number): bigint => powRoll(scale, rolls);

  // Fights the enemy lost, bucketed by the total damage they took. The
  // hero-lost share is merged apart: float HP subtraction can leave a hair
  // of HP while initialHp − remainingHp rounds back to the initial HP.
  const fallen = new Map<number, Bucket>();
  const heroLost = new Map<null, Bucket>();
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
    if (negligible(frontier, scale)) break;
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
            : entry.weight * (scale - yes);
          // A certain roll has no other answer; drop it instead of dragging
          // a zero-weight position through the rest of the fight.
          if (weight === 0n) continue;
          const next = answerRoll(fight, entry.position, roll, landed);
          if (roll.by === 'hero' && next.enemyHp === 0) {
            const rolls = entry.rolls + 1;
            mergeBucket(fallen, heroHp - next.heroHp, weight, rolls, scale);
            if (next.heroHp <= 0)
              mergeBucket(heroLost, null, weight, rolls, scale);
          } else if (next.round > round) {
            mergeLive(openings, next, weight, entry.rolls + 1, scale);
          } else {
            mergeLive(successors, next, weight, entry.rolls + 1, scale);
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
  const exactDamage =
    Number.isInteger(heroHp) && Number.isInteger(fight.enemyDamage);
  // Float damage means only need the weights' ratios. Shift them down
  // together before Number, as toFraction does, so the big exact integers
  // do not overflow; the numerator and denominator keep the same scale.
  const shrink = pow(Math.max(0, topRolls - 25));
  const weightFloat = (weight: bigint): number => Number(weight / shrink);
  let finishedWeight = 0n;
  let fallenWeight = 0n;
  let damageWeight = 0n;
  let finishedWeightFloat = 0;
  let damageWeightFloat = 0;
  for (const [damage, bucket] of fallen) {
    const scaled = bucket.weight * pow(topRolls - bucket.rolls);
    const scaledFloat = weightFloat(scaled);
    finishedWeight += scaled;
    finishedWeightFloat += scaledFloat;
    damageWeightFloat += scaledFloat * damage;
    if (exactDamage) damageWeight += scaled * BigInt(Math.round(damage));
  }
  for (const bucket of heroLost.values())
    fallenWeight += bucket.weight * pow(topRolls - bucket.rolls);
  let snappedWeight = 0n;
  let snappedDamageWeight = 0n;
  let snappedWeightFloat = 0;
  let snappedDamageWeightFloat = 0;
  for (const entry of frontier.values()) {
    const damage = heroHp - entry.position.heroHp;
    const scaled = entry.weight * pow(topRolls - entry.rolls);
    const scaledFloat = weightFloat(scaled);
    snappedWeight += scaled;
    snappedWeightFloat += scaledFloat;
    snappedDamageWeightFloat += scaledFloat * damage;
    if (exactDamage) snappedDamageWeight += scaled * BigInt(Math.round(damage));
  }
  return {
    finishedWeight,
    fallenWeight,
    damageWeight,
    snappedWeight,
    snappedDamageWeight,
    damageWeightFloat,
    snappedDamageWeightFloat,
    finishedWeightFloat,
    snappedWeightFloat,
    exactDamage,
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
  scale: bigint,
): void {
  const found = buckets.get(key);
  if (!found) {
    buckets.set(key, { weight, rolls });
    return;
  }
  const top = Math.max(found.rolls, rolls);
  found.weight =
    found.weight * powRoll(scale, top - found.rolls) +
    weight * powRoll(scale, top - rolls);
  found.rolls = top;
}

// A weight ratio as a plain number. The exact weights outrun Number long
// before the fight is over, so both are shifted down by the same power of
// the roll scale first — a relative hair off, far below anything a
// percentage shows.
function toFraction(
  numerator: bigint,
  denominator: bigint,
  rolls: number,
  scale: bigint,
): number {
  const shift = Math.max(0, rolls - 25);
  const shrink = powRoll(scale, shift);
  return Number(numerator / shrink) / Number(denominator / shrink);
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
  // The walk uses the same floating-point HP and damage arithmetic as the
  // played fight, so fractional hand-edited stats terminate on the same
  // blow. When those values are whole — as every authored stat is — the
  // exact integer weights preserve exact-half rounding; fractional ones
  // use the float-weighted mean, where such exactness is meaningless.
  const spread = forecastSpread(fight, player.hp, enemy.hp);
  const meanWeight = spread.capped
    ? spread.finishedWeight + spread.snappedWeight
    : spread.finishedWeight;
  const hpLoss = spread.exactDamage
    ? Number(
        (2n * (spread.damageWeight + spread.snappedDamageWeight) + meanWeight) /
          (2n * meanWeight),
      )
    : Math.round(
        (spread.damageWeightFloat + spread.snappedDamageWeightFloat) /
          (spread.capped
            ? spread.finishedWeightFloat + spread.snappedWeightFloat
            : spread.finishedWeightFloat),
      );
  if (hpLoss >= player.hp) return { winnable: false, reason: 'combat-lethal' };
  const lossChance = toFraction(
    spread.fallenWeight + spread.snappedWeight,
    spread.finishedWeight + spread.snappedWeight,
    spread.topRolls,
    fightRollScale(fight),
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
