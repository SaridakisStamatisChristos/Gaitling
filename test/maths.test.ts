import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dcos, dsin } from "../src/sim/dmath.ts";
import { makeRng } from "../src/sim/rng.ts";

describe("deterministic maths", () => {
  it("agrees with the platform's sine and cosine", () => {
    let worst = 0;
    for (let x = -700; x < 700; x += 0.0137) {
      worst = Math.max(worst, Math.abs(dsin(x) - Math.sin(x)), Math.abs(dcos(x) - Math.cos(x)));
    }
    expect(worst).toBeLessThan(1e-13);
  });

  it("uses no operation whose result a browser may choose", () => {
    const allowed = new Set(["sqrt", "abs", "min", "max", "floor", "round", "imul"]);
    for (const file of readdirSync("src/sim")) {
      const code = readFileSync(`src/sim/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      for (const [, fn] of code.matchAll(/Math\.(\w+)/g)) expect(allowed, `${file} uses Math.${fn}`).toContain(fn);
      expect(code, `${file} uses **`).not.toMatch(/\*\*/);
      expect(code, `${file} reads a clock`).not.toMatch(/\bDate\b|performance\.|Intl\b|toLocale|localeCompare/);
    }
  });
});

describe("rng", () => {
  it("repeats for a seed and differs between seeds", () => {
    const draw = (seed: string): number[] => {
      const r = makeRng(seed);
      return Array.from({ length: 5 }, () => r.next());
    };
    expect(draw("a")).toEqual(draw("a"));
    expect(draw("a")).not.toEqual(draw("b"));
  });

  it("is uniform enough and its bell is centred", () => {
    const r = makeRng("spread");
    const n = 40000;
    let mean = 0;
    let bell = 0;
    let square = 0;
    for (let i = 0; i < n; i++) {
      mean += r.next() / n;
      const b = r.bell();
      bell += b / n;
      square += (b * b) / n;
    }
    expect(mean).toBeCloseTo(0.5, 1.9);
    expect(Math.abs(bell)).toBeLessThan(0.02);
    expect(Math.abs(square - 1)).toBeLessThan(0.03);
  });
});
