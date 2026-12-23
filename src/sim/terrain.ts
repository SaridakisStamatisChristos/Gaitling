/** Race courses: a height every 5 cm, stitched together from named stretches. */
import { TAU, dsin } from "./dmath.ts";
import type { Rng } from "./rng.ts";

export const CELL = 0.05;

export type StretchKind = "flat" | "hills" | "gravel" | "kerbs" | "washboard" | "ice" | "climb";

export interface Stretch {
  kind: StretchKind;
  from: number;
  to: number;
}

export interface Terrain {
  /** x of the first height sample. */
  x0: number;
  h: Float64Array;
  /** Coulomb friction per cell. */
  mu: Float64Array;
  stretches: Stretch[];
}

const GRIP = 0.9;
const ICE_GRIP = 0.16;

export function flatTerrain(from: number, to: number): Terrain {
  const n = Math.round((to - from) / CELL) + 1;
  return { x0: from, h: new Float64Array(n), mu: new Float64Array(n).fill(GRIP), stretches: [] };
}

/** Lay stretches end to end. Level ground lies before the first and after the last. */
export function layCourse(rng: Rng, kinds: readonly StretchKind[], length: number, runUp: number, runOut: number): Terrain {
  const t = flatTerrain(-runUp, length + runOut);
  const zero = Math.round(runUp / CELL);
  const lead = Math.round(1.6 / CELL); // level start so nobody is born on a slope
  const cells = Math.round(length / CELL) - lead;
  const per = Math.floor(cells / kinds.length);
  let level = 0;
  let i = zero + lead;
  for (const kind of kinds) {
    const start = i;
    const span = per * CELL;
    const amp = rng.range(0.7, 1);
    const phase = rng.next();
    const kerb = Math.round(rng.range(0.7, 1.1) / CELL);
    const base = level;
    let rough = 0;
    for (let k = 0; k < per; k++, i++) {
      const x = k * CELL;
      const u = x / span;
      // Eases to zero at both ends so that stretches meet cleanly.
      const ease = Math.min(1, 6 * u, 6 * (1 - u));
      let y = 0;
      switch (kind) {
        case "hills":
          y = 0.11 * amp * ease * (dsin(TAU * (x / 2.1 + phase)) + 0.35 * dsin(TAU * (x / 0.9 + 2 * phase)));
          break;
        case "gravel":
          if (k % 2 === 0) rough = rng.range(-0.022, 0.022);
          y = ease * rough;
          break;
        case "kerbs":
          y = ease > 0.4 && Math.floor(k / kerb) % 2 === 1 ? 0.042 * amp : 0;
          break;
        case "washboard":
          y = 0.022 * amp * ease * dsin(TAU * (x / 0.42 + phase));
          break;
        case "climb":
          level = base + 0.42 * amp * u * u * (3 - 2 * u);
          break;
        case "ice":
          if (ease >= 0.5) t.mu[i] = ICE_GRIP;
          break;
        case "flat":
          break;
      }
      t.h[i] = level + y;
    }
    t.stretches.push({ kind, from: (start - zero) * CELL, to: (i - zero) * CELL });
  }
  for (; i < t.h.length; i++) t.h[i] = level;
  return t;
}

/** Height of the ground at x, extended level past both ends. */
export function heightAt(t: Terrain, x: number): number {
  const f = (x - t.x0) / CELL;
  if (f <= 0) return t.h[0]!;
  const last = t.h.length - 1;
  if (f >= last) return t.h[last]!;
  const i = Math.floor(f);
  return t.h[i]! + (t.h[i + 1]! - t.h[i]!) * (f - i);
}
