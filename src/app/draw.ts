/** Canvas drawing: one machine, and the ground under it. World y points up. */
import { makePose, solve, type Pose } from "../sim/linkage.ts";
import type { Leg, Machine } from "../sim/machine.ts";
import { CELL, heightAt, type Terrain } from "../sim/terrain.ts";
import { BRASS, INK, TIN, type Livery } from "./livery.ts";

export interface View {
  /** World x at the left edge, world y at the baseline, and pixels per metre. */
  left: number;
  base: number;
  scale: number;
  /** Screen rectangle of this lane. */
  top: number;
  width: number;
  height: number;
  /** Screen y of world height `base`. */
  ground: number;
}

export interface Placement {
  x: number;
  y: number;
  tilt: number;
  crank: number;
  wound: number;
}

type Ctx = CanvasRenderingContext2D;

export class Sprite {
  readonly machine: Machine;
  readonly livery: Livery;
  private readonly pose: Pose;
  /** One near-side foot's path around the chassis, x,y pairs. */
  readonly footpath: Float64Array;
  /** Tallest and widest it ever gets while standing level, in metres. */
  readonly tall: number;
  readonly wide: number;

  constructor(machine: Machine, livery: Livery) {
    this.machine = machine;
    this.livery = livery;
    this.pose = makePose(machine.ops.length);
    const n = 96;
    this.footpath = new Float64Array(n * 2);
    const foot = machine.legs[machine.legs.length - 2]!.foot * 2;
    const g = machine.genome;
    // Head and crest reach this far above the crank.
    let top = (1.6 * g.hullY + 0.36) * g.scale;
    let low = 0;
    let half = (g.hullX + 0.25) * g.scale;
    for (let i = 0; i < n; i++) {
      solve(machine.ops, (i / n) * Math.PI * 2, this.pose);
      for (let j = 0; j < machine.ops.length; j++) {
        top = Math.max(top, this.pose.p[j * 2 + 1]!);
        low = Math.min(low, this.pose.p[j * 2 + 1]!);
        half = Math.max(half, Math.abs(this.pose.p[j * 2]!));
      }
      this.footpath[i * 2] = this.pose.p[foot]!;
      this.footpath[i * 2 + 1] = this.pose.p[foot + 1]!;
    }
    this.tall = top - low + 0.06;
    this.wide = 2 * half;
  }

  /** Height of the chassis when the lowest foot rests on level ground. */
  standing(crank: number): number {
    solve(this.machine.ops, crank, this.pose);
    let low = 0;
    for (const l of this.machine.legs) low = Math.min(low, this.pose.p[l.foot * 2 + 1]!);
    return this.machine.footRadius - low;
  }

  draw(c: Ctx, v: View, at: Placement, showPath: boolean): void {
    const { machine, pose } = this;
    const s = machine.genome.scale;
    solve(machine.ops, at.crank, pose);
    c.save();
    c.translate((at.x - v.left) * v.scale, v.ground - (at.y - v.base) * v.scale);
    c.scale(v.scale, -v.scale);
    c.rotate(at.tilt);
    c.lineJoin = c.lineCap = "round";
    const line = Math.max(0.012 * s, 1.4 / v.scale);

    if (showPath) {
      c.beginPath();
      for (let i = 0; i < this.footpath.length; i += 2) c.lineTo(this.footpath[i]!, this.footpath[i + 1]!);
      c.closePath();
      c.setLineDash([0.001, 0.035]);
      c.lineWidth = 0.012;
      c.strokeStyle = INK;
      c.stroke();
      c.setLineDash([]);
    }

    // Throws are stacked in depth: the first half behind the chassis, the rest in front.
    const throws = machine.genome.throws;
    const behind = Math.floor(throws / 2);
    const legsOf = (k: number): Leg[] => machine.legs.filter((l) => l.throwIndex === k);
    for (let k = 0; k < behind; k++) for (const leg of legsOf(k)) this.leg(c, leg, line, true);
    this.tail(c, line, at);
    this.head(c, line);
    this.key(c, line, at);
    // A crank wheel bigger than the chassis runs behind it, or it would hide the paintwork.
    const crank = machine.ops[0]!;
    const large = crank.t === "crank" && crank.r > 1.15 * machine.genome.hullY * s;
    if (large) this.wheel(c, line, at.crank);
    this.hull(c, line);
    if (!large) this.wheel(c, line, at.crank);
    for (let k = behind; k < throws; k++) for (const leg of legsOf(k)) this.leg(c, leg, line, false);
    this.pin(c, 0, 0, 0.03 * s, line, BRASS);
    c.restore();
  }

  private at(j: number): [number, number] {
    return [this.pose.p[j * 2]!, this.pose.p[j * 2 + 1]!];
  }

  private pin(c: Ctx, x: number, y: number, r: number, line: number, fill: string): void {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    c.lineWidth = line * 0.8;
    c.strokeStyle = INK;
    c.stroke();
  }

  private leg(c: Ctx, leg: Leg, line: number, far: boolean): void {
    const s = this.machine.genome.scale;
    const L = this.livery;
    const fill = far ? L.rodFar : L.rodNear;
    const width = 0.034 * s;
    for (const tri of leg.plates) {
      c.beginPath();
      for (const j of tri) c.lineTo(...this.at(j));
      c.closePath();
      c.lineWidth = width + 2 * line;
      c.strokeStyle = INK;
      c.stroke();
      c.fillStyle = c.strokeStyle = far ? L.rodFar : L.plate;
      c.lineWidth = width;
      c.stroke();
      c.fill();
    }
    const plated = (a: number, b: number): boolean => leg.plates.some((t) => t.includes(a) && t.includes(b));
    for (const [a, b] of leg.rods) {
      if (plated(a, b)) continue;
      c.beginPath();
      c.moveTo(...this.at(a));
      c.lineTo(...this.at(b));
      c.lineWidth = width + 2 * line;
      c.strokeStyle = INK;
      c.stroke();
      c.lineWidth = width;
      c.strokeStyle = fill;
      c.stroke();
    }
    // Shoe: a rubber pad on a swivel.
    const [fx, fy] = this.at(leg.foot);
    c.beginPath();
    c.ellipse(fx, fy, this.machine.footRadius * 1.75, this.machine.footRadius, 0, 0, Math.PI * 2);
    c.fillStyle = INK;
    c.fill();
    const joints = new Set(leg.rods.flat());
    for (const m of leg.mounts) joints.add(m);
    for (const j of joints) if (j !== leg.foot) this.pin(c, ...this.at(j), 0.0165 * s, line, far ? "#a98a52" : BRASS);
  }

  private wheel(c: Ctx, line: number, crank: number): void {
    const pinOp = this.machine.ops[0]!;
    const r = (pinOp.t === "crank" ? pinOp.r : 0.1) + 0.03 * this.machine.genome.scale;
    const dir = pinOp.t === "crank" ? pinOp.dir : 1;
    this.pin(c, 0, 0, r, line * 1.25, this.livery.trim);
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = dir * crank + (i * Math.PI) / 3;
      c.moveTo(0, 0);
      c.lineTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
    }
    c.lineWidth = line;
    c.strokeStyle = INK;
    c.stroke();
  }

  private hullPath(c: Ctx): void {
    const s = this.machine.genome.scale;
    const w = this.machine.genome.hullX * s;
    const lo = -this.machine.genome.hullY * s;
    const hi = 1.6 * this.machine.genome.hullY * s;
    const h = hi - lo;
    c.beginPath();
    switch (this.livery.hull) {
      case "tub":
        c.roundRect(-w, lo, 2 * w, h, 0.28 * h);
        break;
      case "loaf":
        c.roundRect(-w, lo, 2 * w, h, [0.1 * h, 0.1 * h, 0.75 * h, 0.75 * h]);
        break;
      case "boat":
        c.moveTo(-w, hi);
        c.lineTo(w * 1.08, hi);
        c.quadraticCurveTo(w * 0.9, lo, w * 0.45, lo);
        c.lineTo(-w * 0.6, lo);
        c.quadraticCurveTo(-w, lo, -w, hi);
        c.closePath();
        break;
      case "drum":
        c.ellipse(0, (lo + hi) / 2, w, h * 0.56, 0, 0, Math.PI * 2);
        break;
    }
  }

  private hull(c: Ctx, line: number): void {
    const { livery: L, machine } = this;
    const s = machine.genome.scale;
    const w = machine.genome.hullX * s;
    const lo = -machine.genome.hullY * s;
    const hi = 1.6 * machine.genome.hullY * s;
    this.hullPath(c);
    c.fillStyle = L.body;
    c.fill();
    c.save();
    this.hullPath(c);
    c.clip();
    c.fillStyle = c.strokeStyle = L.trim;
    const top = hi - 0.24 * (hi - lo);
    switch (L.pattern) {
      case "stripe":
        c.fillRect(-w * 1.2, top - 0.022 * s, w * 2.4, 0.044 * s);
        break;
      case "dots":
        for (let x = -Math.floor(w / 0.09 / s) * 0.09 * s; x <= w; x += 0.09 * s) {
          c.beginPath();
          c.arc(x, top, 0.02 * s, 0, Math.PI * 2);
          c.fill();
        }
        break;
      case "panel":
        c.fillRect(-w * 1.2, lo - 0.1, w * 2.4, 0.38 * (hi - lo) + 0.1);
        break;
      case "zigzag":
        c.beginPath();
        for (let i = -12; i <= 12; i++) c.lineTo(i * 0.05 * s, top + (i % 2 ? 0.026 : -0.026) * s);
        c.lineWidth = 0.022 * s;
        c.stroke();
        break;
    }
    c.restore();
    this.hullPath(c);
    c.lineWidth = line * 1.6;
    c.strokeStyle = INK;
    c.stroke();
  }

  private blob(c: Ctx, line: number, fill: string): void {
    c.fillStyle = fill;
    c.fill();
    c.lineWidth = line * 1.4;
    c.strokeStyle = INK;
    c.stroke();
  }

  private head(c: Ctx, line: number): void {
    const { livery: L, machine } = this;
    const s = machine.genome.scale;
    const w = machine.genome.hullX * s;
    const hi = 1.6 * machine.genome.hullY * s;
    const x = w + 0.05 * s;
    const y = hi + 0.13 * s;
    const r = 0.095 * s;
    // Neck.
    c.beginPath();
    c.moveTo(w * 0.7, hi * 0.5);
    c.lineTo(x, y);
    c.lineWidth = 0.055 * s + 2 * line;
    c.strokeStyle = INK;
    c.stroke();
    c.lineWidth = 0.055 * s;
    c.strokeStyle = L.trim;
    c.stroke();
    // Crest sits behind the head.
    c.beginPath();
    if (L.crest === "antenna") {
      c.moveTo(x, y + r * 0.7);
      c.lineTo(x - 0.03 * s, y + r + 0.11 * s);
      c.lineWidth = line * 1.6;
      c.strokeStyle = INK;
      c.stroke();
      this.pin(c, x - 0.03 * s, y + r + 0.12 * s, 0.024 * s, line, L.trim);
    } else if (L.crest === "horns") {
      c.moveTo(x - r * 0.75, y + r * 0.5);
      c.lineTo(x - r * 0.95, y + r * 1.75);
      c.lineTo(x - r * 0.1, y + r * 0.8);
      c.moveTo(x + r * 0.05, y + r * 0.8);
      c.lineTo(x + r * 0.6, y + r * 1.8);
      c.lineTo(x + r * 0.75, y + r * 0.5);
      this.blob(c, line, L.trim);
    } else if (L.crest === "comb") {
      for (let i = -1; i <= 1; i++) {
        c.moveTo(x + i * r * 0.55 + r * 0.42, y + r * 0.95);
        c.arc(x + i * r * 0.55, y + r * 0.95, r * 0.42, 0, Math.PI * 2);
      }
      this.blob(c, line, L.trim);
    }
    c.beginPath();
    if (L.head === "round") c.arc(x, y, r, 0, Math.PI * 2);
    else if (L.head === "lantern") c.roundRect(x - r * 0.85, y - r, r * 1.7, r * 2, r * 0.3);
    else if (L.head === "snout") {
      c.arc(x, y, r, 0.7, Math.PI * 2 - 1);
      c.lineTo(x + r * 1.9, y - r * 0.55);
      c.lineTo(x + r * 1.9, y + r * 0.1);
      c.closePath();
    } else {
      c.moveTo(x + r * 0.7, y + r * 0.45);
      c.lineTo(x + r * 2, y - r * 0.1);
      c.lineTo(x + r * 0.7, y - r * 0.5);
      c.closePath();
      this.blob(c, line, L.trim);
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
    }
    this.blob(c, line, L.body);
    this.pin(c, x + r * 0.25, y + r * 0.15, r * 0.42, line, TIN);
    c.beginPath();
    c.arc(x + r * 0.37, y + r * 0.13, r * 0.19, 0, Math.PI * 2);
    c.fillStyle = INK;
    c.fill();
  }

  private tail(c: Ctx, line: number, at: Placement): void {
    const { livery: L, machine } = this;
    if (L.tail === "none") return;
    const s = machine.genome.scale;
    const x = -machine.genome.hullX * s;
    const y = 0.6 * machine.genome.hullY * s;
    const wag = Math.sin(at.crank * 2) * 0.02 * s;
    c.beginPath();
    c.moveTo(x + 0.05 * s, y);
    if (L.tail === "curl") c.bezierCurveTo(x - 0.2 * s, y - 0.02 * s, x - 0.2 * s, y + 0.2 * s + wag, x - 0.09 * s, y + 0.13 * s + wag);
    else if (L.tail === "stub") c.lineTo(x - 0.07 * s, y + 0.05 * s + wag);
    else c.lineTo(x - 0.1 * s, y + 0.26 * s + wag);
    const w = (L.tail === "stub" ? 0.05 : 0.018) * s;
    c.lineWidth = w + 2 * line;
    c.strokeStyle = INK;
    c.stroke();
    c.lineWidth = w;
    c.strokeStyle = L.trim;
    c.stroke();
    if (L.tail === "flag") {
      const fx = x - 0.1 * s;
      const fy = y + 0.26 * s + wag;
      c.beginPath();
      c.moveTo(fx, fy);
      c.lineTo(fx - 0.17 * s, fy - 0.045 * s - wag);
      c.lineTo(fx + 0.03 * s, fy - 0.1 * s);
      c.closePath();
      this.blob(c, line, L.trim);
    }
  }

  /** The key turns as the spring runs down. */
  private key(c: Ctx, line: number, at: Placement): void {
    const s = this.machine.genome.scale;
    const x = -this.machine.genome.hullX * s * 0.35;
    const hi = 1.6 * this.machine.genome.hullY * s;
    c.beginPath();
    c.moveTo(x, hi * 0.8);
    c.lineTo(x, hi + 0.09 * s);
    c.lineWidth = 0.03 * s + 2 * line;
    c.strokeStyle = INK;
    c.stroke();
    c.lineWidth = 0.03 * s;
    c.strokeStyle = BRASS;
    c.stroke();
    // Seen edge-on as it spins about its stem.
    const turn = Math.cos(at.crank * 0.5);
    const y = hi + 0.13 * s;
    const wide = 0.075 * s * turn;
    c.beginPath();
    c.ellipse(x - wide, y, Math.abs(wide) + 0.012 * s, 0.055 * s, 0, 0, Math.PI * 2);
    c.ellipse(x + wide, y, Math.abs(wide) + 0.012 * s, 0.055 * s, 0, 0, Math.PI * 2);
    this.blob(c, line, BRASS);
  }
}

/** The ground doubles as a tape measure: ticks every 10 cm, numbers every metre. */
export function drawGround(c: Ctx, v: View, t: Terrain, opts: { ruler: boolean; finish?: number }): void {
  const X = (x: number): number => (x - v.left) * v.scale;
  const Y = (y: number): number => v.ground - (y - v.base) * v.scale;
  const right = v.left + v.width / v.scale;
  const bottom = v.top + v.height;
  const from = Math.floor(v.left / CELL) * CELL;

  if (opts.finish !== undefined) {
    const fx = X(opts.finish);
    if (fx > -80 && fx < v.width + 80) {
      const gy = Y(heightAt(t, opts.finish));
      const tall = Math.min(1.75 * v.scale, gy - v.top - 8);
      const q = (0.1 * v.scale) | 0;
      c.fillStyle = INK;
      c.fillRect(fx - 2, gy - tall, 4, tall + 4);
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 3; j++) {
          c.fillStyle = (i + j) % 2 ? TIN : INK;
          c.fillRect(fx + 2 + i * q, gy - tall + j * q, q + 0.5, q + 0.5);
        }
    }
  }

  const surface = (): void => {
    c.beginPath();
    for (let x = from; x <= right + CELL; x += CELL) c.lineTo(X(x), Y(heightAt(t, x)));
  };
  surface();
  c.lineTo(v.width + 10, bottom);
  c.lineTo(-10, bottom);
  c.closePath();
  c.fillStyle = INK;
  c.fill();

  for (const s of t.stretches) {
    if (s.to < v.left || s.from > right) continue;
    if (s.kind === "ice") {
      c.beginPath();
      for (let i = Math.round((s.from - t.x0) / CELL); i <= Math.round((s.to - t.x0) / CELL); i++) {
        if (t.mu[i]! > 0.5) continue;
        c.lineTo(X(t.x0 + i * CELL), Y(t.h[i]!) + 4);
      }
      c.lineWidth = 8;
      c.lineCap = "butt";
      c.strokeStyle = TIN;
      c.stroke();
    }
  }
  if (!opts.ruler) return;

  c.fillStyle = TIN;
  c.textAlign = "center";
  c.textBaseline = "top";
  const big = v.scale > 90 ? 18 : 15;
  c.font = `700 ${big}px "Sofia Sans Extra Condensed Variable", sans-serif`;
  const minor = v.scale > 45;
  for (let d = Math.ceil(Math.max(0, v.left) * 10); d <= right * 10; d++) {
    if (opts.finish !== undefined && d > opts.finish * 10) break;
    const x = d / 10;
    const y = Y(heightAt(t, x));
    const whole = d % 10 === 0;
    if (!whole && !minor) continue;
    c.globalAlpha = whole ? 1 : 0.55;
    c.fillRect(X(x) - (whole ? 1 : 0.5), y + 12, whole ? 2 : 1, whole ? 12 : d % 5 === 0 ? 8 : 5);
    if (whole && y + 24 + big < bottom) c.fillText(String(d / 10), X(x), y + 25);
  }
  c.globalAlpha = 1;
}
