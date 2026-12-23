/** Everything on the canvas: one walker in the workshop, or two in a race. */
import { TOPPLED } from "../sim/grow.ts";
import type { Genome, Machine } from "../sim/machine.ts";
import { buildMachine } from "../sim/machine.ts";
import { displayName } from "../sim/names.ts";
import { COURSE_LENGTH, FRAME_HZ, TRACK_STRIDE, type Lane, type Race } from "../sim/race.ts";
import { CELL, flatTerrain, heightAt, type Terrain } from "../sim/terrain.ts";
import { STEP_HZ, Walker } from "../sim/walker.ts";
import { drawGround, Sprite, type Placement, type View } from "./draw.ts";
import { INK, liveryFor, SKY, TIN, YELLOW, type Livery } from "./livery.ts";

const FIELDS = [
  { paint: YELLOW, shade: "#e9b10f" },
  { paint: SKY, shade: "#74b8da" },
];

/** Seconds on the start line before the first step. */
export const LEAD_IN = 0.8;
const LOOP = 40;

interface Actor {
  name: string;
  livery: Livery;
  sprite: Sprite | null;
}

export class Scene {
  private readonly canvas: HTMLCanvasElement;
  private readonly c: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private actors: Actor[] = [];
  private walker: Walker | null = null;
  private owed = 0;
  private fallenFor = 0;
  private clock = 0;
  private feetDown: boolean[] = [];
  private readonly practice = practiceGround();
  race: Race | null = null;
  onStep: (lane: number, foot: number) => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.c = canvas.getContext("2d")!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.c.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  /** Clear the stage for one or two names. A sprite that is already there stays. */
  cast(names: string[]): void {
    const old = this.actors;
    this.actors = names.map((name) => old.find((a) => a.name === name) ?? { name, livery: liveryFor(name), sprite: null });
    this.walker = null;
    this.race = null;
  }

  setGenome(lane: number, genome: Genome): Machine | null {
    const actor = this.actors[lane];
    const machine = buildMachine(genome);
    if (!actor || !machine) return null;
    actor.sprite = new Sprite(machine, actor.livery);
    return machine;
  }

  /** Let the grown machine loose on the practice ground. */
  release(): void {
    const machine = this.actors[0]?.sprite?.machine;
    if (!machine) return;
    this.walker = new Walker(machine, this.practice);
    this.walker.endless = true;
    this.owed = 0;
    this.fallenFor = 0;
    this.feetDown = machine.legs.map(() => true);
  }

  shove(clientX: number): void {
    const w = this.walker;
    if (!w) return;
    const side = clientX - this.canvas.getBoundingClientRect().left < this.width / 2 ? 1 : -1;
    w.shove(side * 1.1, 1.3, -side * 1.5);
  }

  /** Advance the workshop by dt seconds of real time. */
  live(dt: number): void {
    this.clock += dt;
    const w = this.walker;
    if (!w) return;
    this.owed = Math.min(this.owed + dt, 0.1);
    while (this.owed >= 1 / STEP_HZ) {
      this.owed -= 1 / STEP_HZ;
      w.step();
      for (let f = 0; f < this.feetDown.length; f++) {
        const down = w.contacts[f]!.fn > 0;
        if (down && !this.feetDown[f]) this.onStep(0, f);
        this.feetDown[f] = down;
      }
    }
    if (w.x > LOOP * 1.5) w.x -= LOOP;
    if (w.x < LOOP * -0.5) w.x += LOOP;
    this.fallenFor = Math.abs(w.tilt) > TOPPLED ? this.fallenFor + dt : 0;
    if (this.fallenFor > 1.6) this.release(); // somebody picks it up
  }

  draw(time: number): void {
    if (!this.width || !this.height) return;
    const race = this.race;
    const n = this.actors.length;
    const laneHeight = this.height / Math.max(1, n);
    const spots = this.actors.map((a, i) => (race ? sample(race.lanes[i]!, time) : this.standing(a)));

    // Both lanes share one scale, set by the bigger machine.
    const room = n === 1 ? laneHeight - 96 : laneHeight - 62;
    const sprites = this.actors.map((a) => a.sprite).filter((s) => s !== null);
    const tall = Math.max(1.35, ...sprites.map((s) => s.tall)) + (n === 1 ? 0.05 : 0.2);
    const wide = Math.max(1.3, ...sprites.map((s) => s.wide)) * (n === 1 ? 1.25 : 1.75);
    const scale = Math.min(room / tall, this.width / wide);

    for (let i = 0; i < n; i++) {
      const actor = this.actors[i]!;
      const spot = spots[i];
      const top = i * laneHeight;
      let focus = spot?.x ?? 0;
      let terrain = this.practice;
      if (race) {
        terrain = race.course;
        const lead = Math.max(spots[0]!.x, spots[1]!.x);
        const gap = Math.abs(spots[0]!.x - spots[1]!.x);
        // Both in view while they are close; then stay with the leader.
        const reach = this.width / scale;
        focus = lead - Math.min(gap / 2, reach * 0.24) + reach * 0.04;
      }
      const left = focus - this.width / scale / 2;
      let level = 0;
      for (let k = -4; k <= 4; k++) level += heightAt(terrain, focus + k * 0.35) / 9;
      const view: View = { left, base: level, scale, top, width: this.width, height: laneHeight, ground: top + laneHeight - 50 - (n === 1 ? 0 : 0.1 * scale) };
      const lane = race?.lanes[i];
      const won = !!lane && lane.outcome === "finished" && time >= lane.time && (race.winner === i || race.winner === null);
      this.lane(i, actor, view, terrain, spot, won);
    }
  }

  private standing(a: Actor): Placement | undefined {
    const w = this.walker;
    if (w) return { x: w.x, y: w.y, tilt: w.tilt, crank: w.crank, wound: 1 };
    if (!a.sprite) return undefined;
    // Still growing: march on the spot.
    const crank = this.clock * 7;
    return { x: 0, y: a.sprite.standing(crank), tilt: 0, crank, wound: 1 };
  }

  private lane(i: number, a: Actor, v: View, terrain: Terrain, at: Placement | undefined, won: boolean): void {
    const c = this.c;
    const field = FIELDS[i]!;
    c.save();
    c.beginPath();
    c.rect(0, v.top, v.width, v.height);
    c.clip();
    c.fillStyle = field.paint;
    c.fillRect(0, v.top, v.width, v.height);

    // The name, as large as the lane allows, standing on the ground behind the machine.
    const text = displayName(a.name).toUpperCase();
    const face = (px: number): string => `900 ${px}px "Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif`;
    c.font = face(100);
    const wide = c.measureText(text).width / 100;
    const px = Math.min((v.width * 0.94) / wide, (v.ground - v.top) * 1.15);
    c.font = face(px);
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    c.fillStyle = won ? TIN : field.shade;
    c.fillText(text, v.width / 2, v.ground - 0.06 * v.scale);

    const inRace = this.race !== null;
    drawGround(c, v, terrain, inRace ? { ruler: true, finish: COURSE_LENGTH } : { ruler: false });
    if (at && a.sprite) {
      a.sprite.draw(c, v, at, !inRace);
      const x = (at.x - v.left) * v.scale;
      if (x < -0.35 * v.scale) this.tag(displayName(a.name), v);
    }
    c.restore();
  }

  private tag(name: string, v: View): void {
    const c = this.c;
    c.font = `800 24px "Sofia Sans Extra Condensed Variable", sans-serif`;
    c.textAlign = "left";
    c.textBaseline = "middle";
    const y = v.ground - v.height * 0.2;
    const label = `${name} is behind`;
    const w = c.measureText(label).width;
    c.fillStyle = INK;
    c.beginPath();
    c.moveTo(6, y);
    c.lineTo(22, y - 18);
    c.lineTo(34 + w, y - 18);
    c.lineTo(34 + w, y + 18);
    c.lineTo(22, y + 18);
    c.closePath();
    c.fill();
    c.fillStyle = TIN;
    c.fillText(label, 25, y + 1);
  }
}

/** Where a recorded walker is at this moment, between frames. */
export function sample(lane: Lane, time: number): Placement {
  const last = lane.track.length / TRACK_STRIDE - 1;
  const f = Math.min(Math.max(time, 0) * FRAME_HZ, last);
  const i = Math.min(Math.floor(f), Math.max(0, last - 1));
  const u = f - i;
  const get = (k: number): number => {
    const a = lane.track[i * TRACK_STRIDE + k]!;
    const b = lane.track[Math.min(i + 1, last) * TRACK_STRIDE + k]!;
    return a + (b - a) * u;
  };
  return { x: get(0), y: get(1), tilt: get(2), crank: get(3), wound: get(4) };
}

/** Rolling ground that repeats every 40 m, so the workshop walk never ends. */
function practiceGround(): Terrain {
  const t = flatTerrain(-LOOP, 2 * LOOP);
  const k = (Math.PI * 2) / LOOP;
  for (let i = 0; i < t.h.length; i++) {
    const x = t.x0 + i * CELL;
    t.h[i] = 0.035 * (Math.sin(9 * k * x) + 0.6 * Math.sin(23 * k * x + 1));
  }
  return t;
}
