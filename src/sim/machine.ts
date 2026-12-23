/** From a genome to a buildable machine: joints, rods, masses, feet. */
import { TAU } from "./dmath.ts";
import { FAMILIES, type FamilyId } from "./legs.ts";
import { makePose, solve, type Op, type Pose } from "./linkage.ts";

export interface Genome {
  family: FamilyId;
  /** Number of pins round the crank. Each drives a front and a back leg. */
  throws: number;
  /** Rod lengths and mount offsets, see Family.params. */
  leg: number[];
  /** Overall size multiplier. */
  scale: number;
  /** Crank gearing: above 1 spins faster but pulls less hard. */
  gear: number;
  /** Chassis half-length and half-height, metres before scaling. */
  hullX: number;
  hullY: number;
  /** Where the clockwork sits relative to the crank. */
  ballastX: number;
  ballastY: number;
}

export interface Leg {
  throwIndex: number;
  mirror: 1 | -1;
  rods: [number, number][];
  plates: [number, number, number][];
  foot: number;
  mounts: number[];
}

export interface Machine {
  genome: Genome;
  ops: Op[];
  legs: Leg[];
  pins: number[];
  /** Point masses: joint a, joint b (mass sits midway; a === b for a joint), mass. */
  lumps: { a: number; b: number; m: number }[];
  mass: number;
  chassisMass: number;
  chassisInertia: number;
  comX: number;
  comY: number;
  /** Chassis corners that can hit the ground, x,y pairs. */
  corners: number[];
  footRadius: number;
  rodCount: number;
}

/** Rods meeting flatter than this (sine) would jam, so such linkages are rejected. */
export const MIN_QUALITY = 0.14;

const ROD_DENSITY = 0.36; // kg per metre
const FOOT_MASS = 0.12;
const CHASSIS_MASS = 5.5;

/** Build the machine, or null if the linkage cannot turn a full circle or would not stand. */
export function buildMachine(genome: Genome): Machine | null {
  const family = FAMILIES[genome.family];
  const s = genome.scale;
  const g = genome.leg.slice();
  for (let i = 0; i < g.length; i++) {
    // Rigid-link coordinates are ratios of a rod's length; everything else is metres.
    const name = family.params[i]!;
    if (!RATIOS.has(name)) g[i] = g[i]! * s;
  }

  const ops: Op[] = [];
  const pins: number[] = [];
  for (let k = 0; k < genome.throws; k++) {
    ops.push({ t: "crank", r: g[0]!, phase: (TAU * k) / genome.throws, dir: family.dir });
    pins.push(k);
  }
  const legs: Leg[] = [];
  for (let k = 0; k < genome.throws; k++) {
    for (const mirror of [1, -1] as const) {
      legs.push({ throwIndex: k, mirror, ...family.leg(ops, k, mirror, g) });
    }
  }

  // The machine must turn freely and keep every joint above its feet.
  const pose = makePose(ops.length);
  const first = legs[0]!;
  let footLow = 0;
  let restLow = 0;
  for (let i = 0; i < 48; i++) {
    if (solve(ops, (TAU * i) / 48, pose) < MIN_QUALITY) return null;
    footLow = Math.min(footLow, pose.p[first.foot * 2 + 1]!);
    for (let j = 0; j < ops.length; j++) {
      if (!legs.some((l) => l.foot === j)) restLow = Math.min(restLow, pose.p[j * 2 + 1]!);
    }
  }
  if (footLow > -0.4 * s || footLow > restLow - 0.12 * s) return null;

  // A uniform rod is exactly equivalent to 1/6 of its mass at each end and 2/3 in the middle.
  solve(ops, 0, pose);
  const lumps: Machine["lumps"] = [];
  let mass = CHASSIS_MASS * s * s;
  const chassisMass = mass;
  let rodCount = 0;
  for (const leg of legs) {
    for (const [a, b] of leg.rods) {
      const m = ROD_DENSITY * dist(pose, a, b);
      lumps.push({ a, b: a, m: m / 6 }, { a: b, b, m: m / 6 }, { a, b, m: (2 * m) / 3 });
      mass += m;
      rodCount++;
    }
    lumps.push({ a: leg.foot, b: leg.foot, m: FOOT_MASS });
    mass += FOOT_MASS;
  }

  const hx = genome.hullX * s;
  const hy = genome.hullY * s;
  return {
    genome,
    ops,
    legs,
    pins,
    lumps,
    mass,
    chassisMass,
    chassisInertia: (chassisMass * (hx * hx + hy * hy)) / 3,
    comX: genome.ballastX * s,
    comY: genome.ballastY * s,
    corners: [-hx, -hy, hx, -hy, hx, 1.6 * hy, -hx, 1.6 * hy],
    footRadius: 0.028 * s,
    rodCount,
  };
}

const RATIOS = new Set(["du", "dv", "fu", "fv"]);

function dist(pose: Pose, a: number, b: number): number {
  const dx = pose.p[a * 2]! - pose.p[b * 2]!;
  const dy = pose.p[a * 2 + 1]! - pose.p[b * 2 + 1]!;
  return Math.sqrt(dx * dx + dy * dy);
}

