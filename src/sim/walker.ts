/**
 * Forward dynamics of a clockwork walker.
 *
 * The whole machine has four degrees of freedom: chassis position (x, y),
 * chassis tilt φ and crank angle θ. Every rod's motion follows from θ through
 * the linkage and its exact derivatives, so the rods' inertia, gravity and
 * centrifugal terms all act on those four coordinates (a reduced-coordinate
 * Lagrangian). Feet and chassis corners meet the ground through unilateral
 * contacts with Coulomb friction, solved as velocity impulses by projected
 * Gauss-Seidel with warm starting.
 */
import { clamp, dcos, dsin } from "./dmath.ts";
import { makePose, solve, type Pose } from "./linkage.ts";
import type { Machine } from "./machine.ts";
import { CELL, type Terrain } from "./terrain.ts";

export const STEP_HZ = 480;
const GRAVITY = 9.81;
const ITERATIONS = 8;
const SLOP = 0.001;
const PUSH_OUT = 0.12;
const MAX_PUSH = 0.6;

/** Clockwork: every machine gets the same spring, holding the same energy. */
const SPRING_TORQUE = 48; // N·m at the crank when fully wound, gear 1
const SPRING_TURNS = 24; // crank turns until it is flat, gear 1
const SPRING_FADE = 0.45; // share of the torque lost by the end
const FREE_SPIN = 9.5; // rad/s unloaded, gear 1
const FLYWHEEL = 0.09; // kg·m² of gear train seen at the crank

interface Contact {
  jn: Float64Array;
  jt: Float64Array;
  /** M⁻¹Jᵀ */
  wn: Float64Array;
  wt: Float64Array;
  kn: number;
  kt: number;
  bias: number;
  mu: number;
  fn: number;
  ft: number;
  on: boolean;
  px: number;
  py: number;
}

export class Walker {
  readonly machine: Machine;
  readonly terrain: Terrain;
  /** Seconds per step. Races always use the default; tests refine it to check convergence. */
  readonly dt: number;
  x: number;
  y = 0;
  tilt = 0;
  crank: number;
  vx = 0;
  vy = 0;
  spin = 0;
  crankRate = 0;
  /** Crank angle at which the spring was fully wound. */
  private woundAt: number;
  /** In the workshop the spring never runs down. */
  endless = false;
  readonly pose: Pose;
  /** Feet first, then chassis corners. on tells whether each touches the ground. */
  readonly contacts: Contact[];
  private readonly q = { mx: 0, my: 0, dx: 0, dy: 0, ex: 0, ey: 0, A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 };
  private readonly inv = new Float64Array(16);
  private readonly v = new Float64Array(4);

  constructor(machine: Machine, terrain: Terrain, x = 0, crank = 0, dt = 1 / STEP_HZ) {
    this.dt = dt;
    this.machine = machine;
    this.terrain = terrain;
    this.x = x;
    this.crank = crank;
    this.woundAt = crank;
    this.pose = makePose(machine.ops.length);
    const n = machine.legs.length + machine.corners.length / 2;
    this.contacts = Array.from({ length: n }, () => ({
      jn: new Float64Array(4),
      jt: new Float64Array(4),
      wn: new Float64Array(4),
      wt: new Float64Array(4),
      kn: 0,
      kt: 0,
      bias: 0,
      mu: 0,
      fn: 0,
      ft: 0,
      on: false,
      px: 0,
      py: 0,
    }));
    // Stand it on its lowest foot.
    solve(machine.ops, crank, this.pose);
    let lift = -1e9;
    for (const leg of machine.legs) {
      const px = this.pose.p[leg.foot * 2]!;
      const py = this.pose.p[leg.foot * 2 + 1]!;
      lift = Math.max(lift, this.ground(x + px).h + machine.footRadius - py);
    }
    this.y = lift;
  }

  /** Share of the spring's turns still wound, 1 to 0. */
  get wound(): number {
    if (this.endless) return 1;
    return clamp(1 - (this.crank - this.woundAt) / (SPRING_TURNS * 6.283185307179586 * this.machine.genome.gear), 0, 1);
  }

  /** Kinetic plus potential energy, used by the conservation tests. */
  energy(): number {
    solve(this.machine.ops, this.crank, this.pose);
    this.gather();
    const m = this.massMatrix();
    const v = [this.vx, this.vy, this.spin, this.crankRate];
    let e = 0;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) e += 0.5 * v[i]! * m[i * 4 + j]! * v[j]!;
    const s = dsin(this.tilt);
    const c = dcos(this.tilt);
    return e + GRAVITY * (this.machine.mass * this.y + s * this.q.mx + c * this.q.my);
  }

  /** A push from outside, as a sudden change of velocity. */
  shove(vx: number, vy: number, spin: number): void {
    this.vx += vx;
    this.vy += vy;
    this.spin += spin;
  }

  private groundOut = { h: 0, slope: 0, mu: 0 };
  private ground(x: number): { h: number; slope: number; mu: number } {
    const t = this.terrain;
    const last = t.h.length - 2;
    const f = (x - t.x0) / CELL;
    const i = f <= 0 ? 0 : f >= last ? last : Math.floor(f);
    const rise = t.h[i + 1]! - t.h[i]!;
    const o = this.groundOut;
    o.h = t.h[i]! + rise * clamp(f - i, 0, 1);
    o.slope = rise / CELL;
    o.mu = t.mu[i]!;
    return o;
  }

  /** Sum the mass moments of the rods and their derivatives, in the chassis frame. */
  private gather(): void {
    const { p, d, e } = this.pose;
    const k = this.machine;
    const q = this.q;
    let mx = k.chassisMass * k.comX;
    let my = k.chassisMass * k.comY;
    let A = k.chassisInertia + k.chassisMass * (k.comX * k.comX + k.comY * k.comY);
    let dx = 0, dy = 0, ex = 0, ey = 0, B = 0, C = 0, D = 0, E = FLYWHEEL, F = 0;
    const lumps = k.lumps;
    for (let n = 0; n < lumps.length; n++) {
      const l = lumps[n]!;
      const a = l.a * 2;
      const b = l.b * 2;
      const m = l.m;
      const x = 0.5 * (p[a]! + p[b]!);
      const y = 0.5 * (p[a + 1]! + p[b + 1]!);
      const x1 = 0.5 * (d[a]! + d[b]!);
      const y1 = 0.5 * (d[a + 1]! + d[b + 1]!);
      const x2 = 0.5 * (e[a]! + e[b]!);
      const y2 = 0.5 * (e[a + 1]! + e[b + 1]!);
      mx += m * x;
      my += m * y;
      dx += m * x1;
      dy += m * y1;
      ex += m * x2;
      ey += m * y2;
      A += m * (x * x + y * y);
      B += m * (x * x1 + y * y1);
      C += m * (x * y1 - y * x1);
      D += m * (x * y2 - y * x2);
      E += m * (x1 * x1 + y1 * y1);
      F += m * (x1 * x2 + y1 * y2);
    }
    q.mx = mx; q.my = my; q.dx = dx; q.dy = dy; q.ex = ex; q.ey = ey;
    q.A = A; q.B = B; q.C = C; q.D = D; q.E = E; q.F = F;
  }

  private massMatrix(): Float64Array {
    const q = this.q;
    const s = dsin(this.tilt);
    const c = dcos(this.tilt);
    const m = this.machine.mass;
    const ax = -(s * q.mx + c * q.my);
    const ay = c * q.mx - s * q.my;
    const bx = c * q.dx - s * q.dy;
    const by = s * q.dx + c * q.dy;
    return Float64Array.of(m, 0, ax, bx, 0, m, ay, by, ax, ay, q.A, q.C, bx, by, q.C, q.E);
  }

  step(): void {
    const DT = this.dt;
    const k = this.machine;
    const q = this.q;
    solve(k.ops, this.crank, this.pose);
    this.gather();

    const s = dsin(this.tilt);
    const c = dcos(this.tilt);
    const w = this.spin;
    const o = this.crankRate;

    // Mass matrix, blockwise: the translation block is m·I, so eliminate it first.
    const im = 1 / k.mass;
    const ax = -(s * q.mx + c * q.my);
    const ay = c * q.mx - s * q.my;
    const bx = c * q.dx - s * q.dy;
    const by = s * q.dx + c * q.dy;

    // Spring and governor. The governor is taken implicitly, so it cannot overshoot.
    const gear = k.genome.gear;
    const wound = this.wound;
    const full = SPRING_TORQUE / gear;
    const torque = wound > 0 ? full * (1 - SPRING_FADE * (1 - wound)) : 0;
    const drag = full / (FREE_SPIN * gear);

    const p11 = q.A - im * (ax * ax + ay * ay);
    const p12 = q.C - im * (ax * bx + ay * by);
    const p22 = q.E + DT * drag - im * (bx * bx + by * by);
    const det = 1 / (p11 * p22 - p12 * p12);
    const i11 = p22 * det;
    const i12 = -p12 * det;
    const i22 = p11 * det;
    const inv = this.inv;
    const xw = -im * (ax * i11 + bx * i12);
    const xo = -im * (ax * i12 + bx * i22);
    const yw = -im * (ay * i11 + by * i12);
    const yo = -im * (ay * i12 + by * i22);
    inv[0] = im - im * (xw * ax + xo * bx);
    inv[1] = inv[4] = -im * (xw * ay + xo * by);
    inv[5] = im - im * (yw * ay + yo * by);
    inv[2] = inv[8] = xw;
    inv[3] = inv[12] = xo;
    inv[6] = inv[9] = yw;
    inv[7] = inv[13] = yo;
    inv[10] = i11;
    inv[11] = inv[14] = i12;
    inv[15] = i22;

    // Generalised forces: gravity, spring, governor, minus centrifugal and Coriolis terms.
    const lx = -w * w * q.mx - 2 * w * o * q.dy + o * o * q.ex;
    const ly = -w * w * q.my + 2 * w * o * q.dx + o * o * q.ey;
    const f0 = -(c * lx - s * ly);
    const f1 = -(s * lx + c * ly) - GRAVITY * k.mass;
    const f2 = -(2 * w * o * q.B + o * o * q.D) - GRAVITY * ay;
    const f3 = w * w * q.B - o * o * q.F - GRAVITY * by + torque - drag * o;
    const v = this.v;
    v[0] = this.vx + DT * (inv[0]! * f0 + inv[1]! * f1 + inv[2]! * f2 + inv[3]! * f3);
    v[1] = this.vy + DT * (inv[4]! * f0 + inv[5]! * f1 + inv[6]! * f2 + inv[7]! * f3);
    v[2] = w + DT * (inv[8]! * f0 + inv[9]! * f1 + inv[10]! * f2 + inv[11]! * f3);
    v[3] = o + DT * (inv[12]! * f0 + inv[13]! * f1 + inv[14]! * f2 + inv[15]! * f3);

    // Find contacts.
    const feet = k.legs.length;
    const contacts = this.contacts;
    const { p, d } = this.pose;
    for (let n = 0; n < contacts.length; n++) {
      const ct = contacts[n]!;
      let lx0: number, ly0: number, dx0: number, dy0: number, r: number;
      if (n < feet) {
        const j = k.legs[n]!.foot * 2;
        lx0 = p[j]!;
        ly0 = p[j + 1]!;
        dx0 = d[j]!;
        dy0 = d[j + 1]!;
        r = k.footRadius;
      } else {
        const j = (n - feet) * 2;
        lx0 = k.corners[j]!;
        ly0 = k.corners[j + 1]!;
        dx0 = dy0 = r = 0;
      }
      const rx = c * lx0 - s * ly0;
      const ry = s * lx0 + c * ly0;
      const wx = this.x + rx;
      const wy = this.y + ry;
      ct.px = wx;
      ct.py = wy;
      const g = this.ground(wx);
      const nn = 1 / Math.sqrt(1 + g.slope * g.slope);
      const nx = -g.slope * nn;
      const ny = nn;
      const gap = (wy - g.h) * ny - r;
      if (gap > 0.02) {
        ct.on = false;
        ct.fn = ct.ft = 0;
        continue;
      }
      ct.on = true;
      ct.mu = g.mu;
      // Not touching yet: allow it to close the gap this step, no more.
      ct.bias = gap > 0 ? -gap / DT : Math.min(MAX_PUSH, (PUSH_OUT * Math.max(0, -gap - SLOP)) / DT);
      const ox = c * dx0 - s * dy0;
      const oy = s * dx0 + c * dy0;
      const { jn, jt, wn, wt } = ct;
      jn[0] = nx;
      jn[1] = ny;
      jn[2] = -ry * nx + rx * ny;
      jn[3] = ox * nx + oy * ny;
      jt[0] = ny;
      jt[1] = -nx;
      jt[2] = -ry * ny - rx * nx;
      jt[3] = ox * ny - oy * nx;
      let kn = 0;
      let kt = 0;
      for (let i = 0; i < 4; i++) {
        const h = i * 4;
        const a = inv[h]! * jn[0]! + inv[h + 1]! * jn[1]! + inv[h + 2]! * jn[2]! + inv[h + 3]! * jn[3]!;
        const b = inv[h]! * jt[0]! + inv[h + 1]! * jt[1]! + inv[h + 2]! * jt[2]! + inv[h + 3]! * jt[3]!;
        wn[i] = a;
        wt[i] = b;
        kn += a * jn[i]!;
        kt += b * jt[i]!;
        v[i] = v[i]! + a * ct.fn + b * ct.ft; // warm start
      }
      ct.kn = 1 / kn;
      ct.kt = 1 / kt;
    }

    // Projected Gauss-Seidel. The last constraint is the ratchet: the crank never runs backwards.
    let ratchet = 0;
    for (let it = 0; it < ITERATIONS; it++) {
      for (let n = 0; n < contacts.length; n++) {
        const ct = contacts[n]!;
        if (!ct.on) continue;
        const { jn, jt, wn, wt } = ct;
        const vn = jn[0]! * v[0]! + jn[1]! * v[1]! + jn[2]! * v[2]! + jn[3]! * v[3]!;
        const fn = Math.max(0, ct.fn + (ct.bias - vn) * ct.kn);
        const a = fn - ct.fn;
        ct.fn = fn;
        for (let i = 0; i < 4; i++) v[i] = v[i]! + wn[i]! * a;
        const vt = jt[0]! * v[0]! + jt[1]! * v[1]! + jt[2]! * v[2]! + jt[3]! * v[3]!;
        const cone = ct.mu * fn;
        const ft = clamp(ct.ft - vt * ct.kt, -cone, cone);
        const b = ft - ct.ft;
        ct.ft = ft;
        for (let i = 0; i < 4; i++) v[i] = v[i]! + wt[i]! * b;
      }
      const r = Math.max(0, ratchet - v[3]! / inv[15]!);
      const a = r - ratchet;
      ratchet = r;
      for (let i = 0; i < 4; i++) v[i] = v[i]! + inv[i * 4 + 3]! * a;
    }

    this.vx = v[0]!;
    this.vy = v[1]!;
    this.spin = v[2]!;
    this.crankRate = v[3]!;
    this.x += DT * this.vx;
    this.y += DT * this.vy;
    this.tilt += DT * this.spin;
    this.crank += DT * this.crankRate;
  }
}
