/**
 * Planar linkages as small programs.
 *
 * A machine has one input, the crank angle θ. Every joint is computed from
 * earlier joints by one op, together with its first and second derivative with
 * respect to θ. Nothing is iterated, so a linkage can never drift apart: rods
 * keep their exact length by construction.
 */
import { dcos, dsin } from "./dmath.ts";

export type Op =
  /** Bolted to the chassis. */
  | { t: "fixed"; x: number; y: number }
  /** Pin on the crank wheel. dir is the turning sense. */
  | { t: "crank"; r: number; phase: number; dir: number }
  /** Joint held at distance ra from a and rb from b. side picks the assembly. */
  | { t: "dyad"; a: number; ra: number; b: number; rb: number; side: number }
  /** Point fixed to the rod a→b: u along it, v across it, in rod lengths. */
  | { t: "rigid"; a: number; b: number; u: number; v: number }
  /** Far end of a rod of length len that starts at a and slides through a swivel at s. */
  | { t: "slide"; a: number; s: number; len: number };

/** Joint positions and derivatives, each packed x,y,x,y,... in the chassis frame. */
export interface Pose {
  p: Float64Array;
  d: Float64Array;
  e: Float64Array;
}

export function makePose(joints: number): Pose {
  return { p: new Float64Array(joints * 2), d: new Float64Array(joints * 2), e: new Float64Array(joints * 2) };
}

/**
 * Run the program at crank angle theta.
 * Returns the worst transmission quality met: the sine of the angle between
 * the two rods of a dyad, 0 when a joint is stretched straight (or cannot
 * close at all), 1 when the rods meet squarely.
 */
export function solve(ops: readonly Op[], theta: number, out: Pose): number {
  const { p, d, e } = out;
  let quality = 1;
  for (let n = 0; n < ops.length; n++) {
    const op = ops[n]!;
    const i = n * 2;
    switch (op.t) {
      case "fixed": {
        p[i] = op.x;
        p[i + 1] = op.y;
        d[i] = d[i + 1] = e[i] = e[i + 1] = 0;
        break;
      }
      case "crank": {
        const x = op.r * dcos(op.dir * theta + op.phase);
        const y = op.r * dsin(op.dir * theta + op.phase);
        p[i] = x;
        p[i + 1] = y;
        d[i] = -op.dir * y;
        d[i + 1] = op.dir * x;
        e[i] = -x;
        e[i + 1] = -y;
        break;
      }
      case "dyad": {
        const a = op.a * 2;
        const b = op.b * 2;
        const ax = p[a]!;
        const ay = p[a + 1]!;
        const bx = p[b]!;
        const by = p[b + 1]!;
        const wx = bx - ax;
        const wy = by - ay;
        const w2 = wx * wx + wy * wy;
        if (w2 < 1e-12) return 0;
        const along = (op.ra * op.ra - op.rb * op.rb + w2) / (2 * w2);
        const h2 = (op.ra * op.ra) / w2 - along * along;
        if (h2 <= 0) return 0;
        const h = op.side * Math.sqrt(h2);
        const x = ax + along * wx - h * wy;
        const y = ay + along * wy + h * wx;
        const ux = x - ax;
        const uy = y - ay;
        const vx = x - bx;
        const vy = y - by;
        const det = ux * vy - uy * vx;
        const q = Math.abs(det) / (op.ra * op.rb);
        if (q < quality) quality = q;
        // Differentiating |P-A|² = ra² and |P-B|² = rb² gives a 2x2 linear system.
        let r1 = ux * d[a]! + uy * d[a + 1]!;
        let r2 = vx * d[b]! + vy * d[b + 1]!;
        const dx = (r1 * vy - r2 * uy) / det;
        const dy = (r2 * ux - r1 * vx) / det;
        const sx = dx - d[a]!;
        const sy = dy - d[a + 1]!;
        const tx = dx - d[b]!;
        const ty = dy - d[b + 1]!;
        r1 = ux * e[a]! + uy * e[a + 1]! - (sx * sx + sy * sy);
        r2 = vx * e[b]! + vy * e[b + 1]! - (tx * tx + ty * ty);
        p[i] = x;
        p[i + 1] = y;
        d[i] = dx;
        d[i + 1] = dy;
        e[i] = (r1 * vy - r2 * uy) / det;
        e[i + 1] = (r2 * ux - r1 * vx) / det;
        break;
      }
      case "rigid": {
        const a = op.a * 2;
        const b = op.b * 2;
        for (const s of [p, d, e]) {
          const wx = s[b]! - s[a]!;
          const wy = s[b + 1]! - s[a + 1]!;
          s[i] = s[a]! + op.u * wx - op.v * wy;
          s[i + 1] = s[a + 1]! + op.u * wy + op.v * wx;
        }
        break;
      }
      case "slide": {
        const a = op.a * 2;
        const s = op.s * 2;
        const wx = p[s]! - p[a]!;
        const wy = p[s + 1]! - p[a + 1]!;
        const len = Math.sqrt(wx * wx + wy * wy);
        if (len < 1e-9 || len >= op.len) return 0;
        const ux = wx / len;
        const uy = wy / len;
        const w1x = d[s]! - d[a]!;
        const w1y = d[s + 1]! - d[a + 1]!;
        const l1 = ux * w1x + uy * w1y;
        const u1x = (w1x - ux * l1) / len;
        const u1y = (w1y - uy * l1) / len;
        const w2x = e[s]! - e[a]!;
        const w2y = e[s + 1]! - e[a + 1]!;
        const l2 = u1x * w1x + u1y * w1y + ux * w2x + uy * w2y;
        p[i] = p[a]! + op.len * ux;
        p[i + 1] = p[a + 1]! + op.len * uy;
        d[i] = d[a]! + op.len * u1x;
        d[i + 1] = d[a + 1]! + op.len * u1y;
        e[i] = e[a]! + (op.len * (w2x - 2 * u1x * l1 - ux * l2)) / len;
        e[i + 1] = e[a + 1]! + (op.len * (w2y - 2 * u1y * l1 - uy * l2)) / len;
        break;
      }
    }
  }
  return quality;
}
