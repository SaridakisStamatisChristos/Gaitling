/**
 * Growing a machine from a name.
 *
 * The name fixes the character: leg family, number of crank throws, size,
 * chassis, and a random stretch of every rod. That first draft often limps, so
 * a small evolution strategy then tunes the rods on a practice track that the
 * name also picks. The budget is a fixed count of trials, never a time limit,
 * so a slow phone and a fast desktop grow the same machine.
 */
import { clamp } from "./dmath.ts";
import { FAMILIES, type FamilyId } from "./legs.ts";
import { buildMachine, type Genome, type Machine } from "./machine.ts";
import { makeRng, type Rng } from "./rng.ts";
import { layCourse, type StretchKind, type Terrain } from "./terrain.ts";
import { STEP_HZ, Walker } from "./walker.ts";

/** Bump when a change alters any machine or race. It is part of every seed. */
export const ENGINE = "g1";

export const GENERATIONS = 6;
const BROOD = 9;
const PARENTS = 4;
const TRIAL_SECONDS = 7;
const EXAM_SECONDS = 12;
export const TOPPLED = 1.25; // radians

export interface Generation {
  index: number;
  best: Genome;
  /** Metres covered on the practice track by the best so far. */
  distance: number;
  /** Trials so far, and how many ended on their side. */
  trials: number;
  falls: number;
}

export interface Gaitling {
  name: string;
  genome: Genome;
  machine: Machine;
  history: Generation[];
}

interface Scored {
  genome: Genome;
  fitness: number;
  distance: number;
}

/** What the name decides before any tuning. */
export function draft(name: string): Genome {
  const rng = makeRng(`${ENGINE}/draft/${name}`);
  const family = rng.pick<FamilyId>(["jansen", "klann", "fourbar", "sleeve"]);
  const throws = family === "fourbar" ? 2 + rng.int(3) : 3 + rng.int(2);
  const scale = clamp(1 + 0.1 * rng.bell(), 0.8, 1.22);
  const hullX = rng.range(0.2, 0.42);
  const hullY = rng.range(0.09, 0.17);
  const base: Genome = {
    family,
    throws,
    leg: [...FAMILIES[family].founder],
    scale,
    gear: FAMILIES[family].gear * rng.range(0.9, 1.12),
    hullX,
    hullY,
    ballastX: 0,
    ballastY: 0,
  };
  for (let spread = FAMILIES[family].spread; spread > 0.002; spread *= 0.75) {
    for (let k = 0; k < 4; k++) {
      const g = vary(base, rng, spread);
      if (buildMachine(g)) return g;
    }
  }
  return base;
}

function vary(g: Genome, rng: Rng, spread: number): Genome {
  const suits = FAMILIES[g.family].gear;
  return {
    ...g,
    leg: g.leg.map((x) => x * (1 + spread * rng.bell()) + 0.02 * spread * rng.bell()),
    gear: clamp(g.gear * (1 + 1.5 * spread * rng.bell()), 0.75 * suits, 1.35 * suits),
    ballastX: clamp(g.ballastX + 0.6 * spread * rng.bell(), -0.15, 0.15),
    ballastY: clamp(g.ballastY + 0.4 * spread * rng.bell(), -0.1, 0.06),
  };
}

function cross(a: Genome, b: Genome, rng: Rng): Genome {
  const mix = rng.next();
  return {
    ...a,
    leg: a.leg.map((x, i) => x + mix * (b.leg[i]! - x)),
    gear: a.gear + mix * (b.gear - a.gear),
    ballastX: a.ballastX + mix * (b.ballastX - a.ballastX),
    ballastY: a.ballastY + mix * (b.ballastY - a.ballastY),
  };
}

/** Walk a machine for a few seconds. Distance, minus a little for rolling about. */
export function trial(machine: Machine, track: Terrain, seconds = TRIAL_SECONDS): { fitness: number; distance: number; fell: boolean } {
  const w = new Walker(machine, track);
  let sway = 0;
  const steps = seconds * STEP_HZ;
  for (let i = 0; i < steps; i++) {
    w.step();
    sway += w.tilt * w.tilt;
    if (Math.abs(w.tilt) > TOPPLED) return { fitness: 0.2 * w.x - 2, distance: w.x, fell: true };
  }
  return { fitness: w.x - 12 * Math.sqrt(sway / steps), distance: w.x, fell: false };
}

/** Grow step by step, yielding after every generation. */
export function* growing(name: string): Generator<Generation, Gaitling, void> {
  const rng = makeRng(`${ENGINE}/grow/${name}`);
  const kinds: StretchKind[] = ["kerbs", "hills", "gravel", "kerbs"];
  const track = layCourse(makeRng(`${ENGINE}/practice/${name}`), kinds, 9.6, 4, 12);

  let trials = 0;
  let falls = 0;
  const score = (genome: Genome): Scored => {
    const machine = buildMachine(genome);
    if (!machine) return { genome, fitness: -99, distance: 0 };
    const r = trial(machine, track);
    trials++;
    if (r.fell) falls++;
    return { genome, fitness: r.fitness, distance: r.distance };
  };

  // Start from the draft itself and from two versions pulled back towards its family's
  // founder, so a badly drawn name still has a sound walker to learn from.
  const first = draft(name);
  const founder = FAMILIES[first.family].founder;
  let pool: Scored[] = [score(first)];
  for (const pull of [0.5, 0.85]) {
    const tamed: Genome = { ...first, leg: first.leg.map((x, i) => x + pull * (founder[i]! - x)) };
    if (buildMachine(tamed)) pool.push(score(tamed));
  }
  const history: Generation[] = [];
  let spread = 0.07;
  for (let index = 0; index < GENERATIONS; index++) {
    const brood: Scored[] = [];
    for (let k = 0; k < BROOD; k++) {
      const a = pool[rng.int(pool.length)]!.genome;
      const b = pool[rng.int(pool.length)]!.genome;
      let child = vary(cross(a, b, rng), rng, spread);
      for (let tries = 0; tries < 6 && !buildMachine(child); tries++) child = vary(a, rng, spread * 0.6);
      brood.push(score(child));
    }
    // Array.prototype.sort is stable, so ties keep their order everywhere.
    pool = [...pool, ...brood].sort((x, y) => y.fitness - x.fitness).slice(0, PARENTS);
    spread *= 0.8;
    const best = pool[0]!;
    const generation: Generation = { index, best: best.genome, distance: best.distance, trials, falls };
    history.push(generation);
    yield generation;
  }

  // Speed on one track can be luck. The finalists all walk a longer, unseen one, and that decides.
  const exam = layCourse(makeRng(`${ENGINE}/exam/${name}`), ["hills", "kerbs", "gravel", "ice", "kerbs", "climb"], 20, 6, 12);
  let genome = pool[0]!.genome;
  let bestMark = -1e9;
  for (const finalist of pool) {
    const machine = buildMachine(finalist.genome);
    if (!machine) continue;
    const mark = trial(machine, exam, EXAM_SECONDS).fitness;
    if (mark > bestMark) {
      bestMark = mark;
      genome = finalist.genome;
    }
  }
  return { name, genome, machine: buildMachine(genome)!, history };
}

export function grow(name: string): Gaitling {
  const it = growing(name);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}
