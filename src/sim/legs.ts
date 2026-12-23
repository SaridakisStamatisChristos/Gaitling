/** The leg families: which rods connect to what, and a well-proportioned founder of each. */
import type { Op } from "./linkage.ts";

export type FamilyId = "jansen" | "klann" | "fourbar" | "sleeve";

export interface LegBuild {
  /** Rod end pairs, as joint indices. */
  rods: [number, number][];
  /** Rigid three-cornered links, drawn as plates. */
  plates: [number, number, number][];
  /** Joint index of the foot. */
  foot: number;
  /** Joints bolted to the chassis. */
  mounts: number[];
}

export interface Family {
  id: FamilyId;
  /** Shown to people. */
  title: string;
  about: string;
  params: readonly string[];
  founder: readonly number[];
  /** Turning sense that walks towards +x. */
  dir: 1 | -1;
  /** Crank gearing that suits this leg: small quick steps want a high gear. */
  gear: number;
  /** How far a name may stretch the rods before tuning. Fussy linkages get less rope. */
  spread: number;
  /** Append one leg to ops. pin is the crank pin joint, m = ±1 mirrors the leg. */
  leg(ops: Op[], pin: number, m: number, g: readonly number[]): LegBuild;
}

function push(ops: Op[], op: Op): number {
  ops.push(op);
  return ops.length - 1;
}

export const FAMILIES: Record<FamilyId, Family> = {
  jansen: {
    id: "jansen",
    title: "Jansen leg",
    about: "Theo Jansen's beach walker. Smooth and level, with a lot of rods to carry.",
    params: ["crank", "mountX", "mountY", "j", "b", "e", "d", "k", "c", "f", "g", "h", "i"],
    founder: [0.15, 0.38, 0.078, 0.5, 0.415, 0.558, 0.401, 0.619, 0.393, 0.394, 0.367, 0.657, 0.49],
    dir: -1,
    gear: 1.05,
    spread: 0.05,
    leg(ops, pin, m, g) {
      const [, mx, my, j, b, e, d, k, c, f, gg, h, i] = g as number[];
      const B = push(ops, { t: "fixed", x: m * mx!, y: -my! });
      const C = push(ops, { t: "dyad", a: pin, ra: j!, b: B, rb: b!, side: m });
      const D = push(ops, { t: "dyad", a: C, ra: e!, b: B, rb: d!, side: m });
      const E = push(ops, { t: "dyad", a: pin, ra: k!, b: B, rb: c!, side: -m });
      const F = push(ops, { t: "dyad", a: D, ra: f!, b: E, rb: gg!, side: m });
      const G = push(ops, { t: "dyad", a: F, ra: h!, b: E, rb: i!, side: m });
      return {
        rods: [[pin, C], [B, C], [C, D], [B, D], [pin, E], [B, E], [D, F], [E, F], [F, G], [E, G]],
        plates: [[B, C, D], [E, F, G]],
        foot: G,
        mounts: [B],
      };
    },
  },
  klann: {
    id: "klann",
    title: "Klann leg",
    about: "Joe Klann's six-bar spider leg. Lifts its feet high over trouble.",
    params: ["crank", "ax", "ay", "bx", "by", "mc", "bc", "du", "dv", "de", "ae", "fu", "fv"],
    founder: [0.179, 0.447, 0.28, 0.518, -0.35, 0.458, 0.372, 1.863, 0.253, 0.55, 0.483, 1.843, 0.993],
    dir: 1,
    gear: 0.95,
    spread: 0.06,
    leg(ops, pin, m, g) {
      const [, ax, ay, bx, by, mc, bc, du, dv, de, ae, fu, fv] = g as number[];
      const A = push(ops, { t: "fixed", x: m * ax!, y: ay! });
      const B = push(ops, { t: "fixed", x: m * bx!, y: by! });
      const C = push(ops, { t: "dyad", a: pin, ra: mc!, b: B, rb: bc!, side: m });
      const D = push(ops, { t: "rigid", a: pin, b: C, u: du!, v: m * dv! });
      const E = push(ops, { t: "dyad", a: D, ra: de!, b: A, rb: ae!, side: m });
      const F = push(ops, { t: "rigid", a: D, b: E, u: fu!, v: m * fv! });
      return {
        rods: [[pin, C], [C, D], [B, C], [A, E], [D, E], [E, F]],
        plates: [],
        foot: F,
        mounts: [A, B],
      };
    },
  },
  fourbar: {
    id: "fourbar",
    title: "Four-bar leg",
    about: "Two links and a long foot, the simplest leg that still steps cleanly.",
    params: ["crank", "bx", "by", "mc", "bc", "fu", "fv"],
    founder: [0.236, 0.549, 0.267, 0.622, 0.268, 0.926, -1.523],
    dir: -1,
    gear: 0.68,
    spread: 0.1,
    leg(ops, pin, m, g) {
      const [, bx, by, mc, bc, fu, fv] = g as number[];
      const B = push(ops, { t: "fixed", x: m * bx!, y: by! });
      const C = push(ops, { t: "dyad", a: pin, ra: mc!, b: B, rb: bc!, side: -m });
      const F = push(ops, { t: "rigid", a: pin, b: C, u: fu!, v: m * fv! });
      return { rods: [[pin, C], [B, C], [C, F]], plates: [], foot: F, mounts: [B] };
    },
  },
  sleeve: {
    id: "sleeve",
    title: "Sleeve leg",
    about: "One long rod sliding through a swivelling sleeve. Quick, and easily tipped over.",
    params: ["crank", "sx", "sy", "len"],
    founder: [0.12, 0.225, 0.37, 1.17],
    dir: 1,
    gear: 2.2,
    spread: 0.12,
    leg(ops, pin, m, g) {
      const [, sx, sy, len] = g as number[];
      const S = push(ops, { t: "fixed", x: m * sx!, y: -sy! });
      const F = push(ops, { t: "slide", a: pin, s: S, len: len! });
      return { rods: [[pin, F]], plates: [], foot: F, mounts: [S] };
    },
  },
};
