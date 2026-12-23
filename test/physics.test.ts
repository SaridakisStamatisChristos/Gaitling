import { describe, expect, it } from "vitest";
import { TAU } from "../src/sim/dmath.ts";
import { FAMILIES, type FamilyId } from "../src/sim/legs.ts";
import { makePose, solve } from "../src/sim/linkage.ts";
import { buildMachine, type Genome, type Machine } from "../src/sim/machine.ts";
import { flatTerrain, heightAt } from "../src/sim/terrain.ts";
import { STEP_HZ, Walker } from "../src/sim/walker.ts";

const ids = Object.keys(FAMILIES) as FamilyId[];

function founder(family: FamilyId, over: Partial<Genome> = {}): Machine {
  const f = FAMILIES[family];
  const m = buildMachine({
    family, throws: 3, leg: [...f.founder], scale: 1, gear: f.gear,
    hullX: 0.3, hullY: 0.12, ballastX: 0.03, ballastY: -0.02, ...over,
  });
  if (!m) throw new Error(`${family} founder does not build`);
  return m;
}

describe.each(ids)("%s linkage", (id) => {
  const m = founder(id);

  it("keeps every rod's length through a full turn", () => {
    const pose = makePose(m.ops.length);
    const len = (a: number, b: number): number =>
      Math.hypot(pose.p[a * 2]! - pose.p[b * 2]!, pose.p[a * 2 + 1]! - pose.p[b * 2 + 1]!);
    const rods = m.legs.flatMap((l) => l.rods);
    solve(m.ops, 0, pose);
    const rest = rods.map(([a, b]) => len(a, b));
    for (let i = 1; i < 90; i++) {
      solve(m.ops, (i * TAU) / 90, pose);
      rods.forEach(([a, b], k) => expect(Math.abs(len(a, b) - rest[k]!)).toBeLessThan(1e-12));
    }
  });

  it("has exact first and second derivatives", () => {
    const h = 1e-4;
    const [lo, mid, hi] = [makePose(m.ops.length), makePose(m.ops.length), makePose(m.ops.length)];
    for (let i = 0; i < 40; i++) {
      const t = (i * TAU) / 40 + 0.01;
      solve(m.ops, t - h, lo);
      solve(m.ops, t, mid);
      solve(m.ops, t + h, hi);
      for (let k = 0; k < mid.p.length; k++) {
        expect(Math.abs((hi.p[k]! - lo.p[k]!) / (2 * h) - mid.d[k]!)).toBeLessThan(1e-5);
        expect(Math.abs((hi.d[k]! - lo.d[k]!) / (2 * h) - mid.e[k]!)).toBeLessThan(2e-3);
      }
    }
  });

  it("counts the same energy as adding up every point mass by hand", () => {
    const w = new Walker(m, flatTerrain(-5, 5), 0, 1.1);
    Object.assign(w, { y: 3, tilt: 0.4, vx: 1.2, vy: -0.7, spin: 2.1, crankRate: 6 });
    const place = (l: { a: number; b: number }, dt: number): [number, number] => {
      const pose = makePose(m.ops.length);
      solve(m.ops, w.crank + dt * w.crankRate, pose);
      const x = (pose.p[l.a * 2]! + pose.p[l.b * 2]!) / 2;
      const y = (pose.p[l.a * 2 + 1]! + pose.p[l.b * 2 + 1]!) / 2;
      return world(x, y, dt);
    };
    const world = (x: number, y: number, dt: number): [number, number] => {
      const a = w.tilt + dt * w.spin;
      return [w.x + dt * w.vx + Math.cos(a) * x - Math.sin(a) * y, w.y + dt * w.vy + Math.sin(a) * x + Math.cos(a) * y];
    };
    const h = 1e-5;
    const of = (mass: number, at: (dt: number) => [number, number]): number => {
      const [ax, ay] = at(-h);
      const [bx, by] = at(h);
      return 0.5 * mass * (((bx - ax) / (2 * h)) ** 2 + ((by - ay) / (2 * h)) ** 2) + mass * 9.81 * at(0)[1];
    };
    let byHand = 0.5 * m.chassisInertia * w.spin ** 2 + 0.5 * 0.09 * w.crankRate ** 2;
    byHand += of(m.chassisMass, (dt) => world(m.comX, m.comY, dt));
    for (const l of m.lumps) byHand += of(l.m, (dt) => place(l, dt));
    expect(w.energy() / byHand).toBeCloseTo(1, 7);
  });

  it("conserves energy in free fall with the spring disconnected", () => {
    const idle = founder(id, { gear: 1e7 }); // so high a gear that spring and governor vanish
    const drift = (hz: number): number => {
      const w = new Walker(idle, flatTerrain(-5, 5), 0, 0, 1 / hz);
      Object.assign(w, { y: 200, vx: 1, vy: 2, spin: 1.5, crankRate: 7 });
      const before = w.energy();
      let worst = 0;
      for (let i = 0; i < 2 * hz; i++) {
        w.step();
        worst = Math.max(worst, Math.abs(w.energy() - before));
      }
      return worst / (before - 9.81 * idle.mass * 200);
    };
    // The integrator is first order: what is lost must vanish in step with dt. A wrong
    // force term would leave a drift that no step size removes.
    const coarse = drift(STEP_HZ);
    const fine = drift(STEP_HZ * 16);
    expect(fine).toBeLessThan(0.015);
    expect(coarse / fine).toBeGreaterThan(12);
    expect(coarse / fine).toBeLessThan(20);
  });

  it("walks forward on level ground without sinking in", () => {
    const ground = flatTerrain(-5, 40);
    const w = new Walker(m, ground);
    let deepest = 0;
    for (let i = 0; i < 6 * STEP_HZ; i++) {
      w.step();
      for (const c of w.contacts) if (c.on) deepest = Math.max(deepest, heightAt(ground, c.px) - c.py);
    }
    expect(w.x).toBeGreaterThan(3);
    expect(Math.abs(w.tilt)).toBeLessThan(0.4);
    expect(deepest).toBeLessThan(0.02);
  });

  it("stops for good once the spring is flat", () => {
    const w = new Walker(m, flatTerrain(-5, 400));
    for (let i = 0; i < 90 * STEP_HZ && w.wound > 0; i++) w.step();
    expect(w.wound).toBe(0);
    for (let i = 0; i < 6 * STEP_HZ; i++) w.step();
    const x = w.x;
    for (let i = 0; i < 2 * STEP_HZ; i++) w.step();
    expect(Math.abs(w.x - x)).toBeLessThan(0.05);
  });
});

it("refuses linkages that cannot turn", () => {
  const leg = [...FAMILIES.fourbar.founder];
  leg[0] = 0.9; // a crank longer than the links it drives
  expect(buildMachine({ ...founder("fourbar").genome, leg })).toBeNull();
});
