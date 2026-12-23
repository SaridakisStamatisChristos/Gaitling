/** How a name's machine is painted. Looks only: nothing here can change a race. */
import { makeRng } from "../sim/rng.ts";

export interface Livery {
  body: string;
  trim: string;
  rodNear: string;
  rodFar: string;
  plate: string;
  hull: "tub" | "loaf" | "boat" | "drum";
  pattern: "stripe" | "dots" | "panel" | "zigzag";
  head: "round" | "snout" | "beak" | "lantern";
  crest: "none" | "antenna" | "horns" | "comb";
  tail: "none" | "curl" | "flag" | "stub";
}

export const INK = "#16233f";
export const TIN = "#fdfcf6";
export const YELLOW = "#f7c325";
export const SKY = "#8fcdea";
export const BRASS = "#e2a63a";

const PAINT: readonly [body: string, trim: string, plate: string][] = [
  ["#d9372c", "#fdfcf6", "#f2a39b"],
  ["#1f6f8b", "#ffd96a", "#7fb9c9"],
  ["#2f7d4f", "#fdfcf6", "#94c9a6"],
  ["#7a4aa0", "#ffd96a", "#c5a8dc"],
  ["#e8703a", "#16233f", "#f7bd9c"],
  ["#e58aa9", "#d9372c", "#f7cad8"],
  ["#2b4a9b", "#fdfcf6", "#9db2e6"],
  ["#fdfcf6", "#d9372c", "#d9dde6"],
  ["#16233f", "#e58aa9", "#7f8aa6"],
  ["#8c5a3c", "#8fcdea", "#d1b09a"],
];

export function liveryFor(name: string): Livery {
  const rng = makeRng(`livery/${name}`);
  const [body, trim, plate] = rng.pick(PAINT);
  return {
    body,
    trim,
    plate,
    rodNear: TIN,
    rodFar: "#b9c0cd",
    hull: rng.pick(["tub", "loaf", "boat", "drum"] as const),
    pattern: rng.pick(["stripe", "dots", "panel", "zigzag"] as const),
    head: rng.pick(["round", "snout", "beak", "lantern"] as const),
    crest: rng.pick(["none", "antenna", "horns", "comb"] as const),
    tail: rng.pick(["none", "curl", "flag", "stub"] as const),
  };
}
