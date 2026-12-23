/** A race: two walkers, two identical lanes, recorded once and then only played back. */
import { ENGINE, TOPPLED, type Gaitling } from "./grow.ts";
import { makeRng } from "./rng.ts";
import { layCourse, type StretchKind, type Terrain } from "./terrain.ts";
import { STEP_HZ, Walker } from "./walker.ts";

export const COURSE_LENGTH = 20;
export const FRAME_HZ = 60;
const STEPS_PER_FRAME = STEP_HZ / FRAME_HZ;
const TIME_LIMIT = 60;
const EPILOGUE = 2.5;

export type Outcome = "finished" | "toppled" | "stuck" | "unwound" | "timeout";

export interface Lane {
  name: string;
  outcome: Outcome;
  /** Seconds at which the outcome was decided. */
  time: number;
  /** Metres covered by the nose, capped at the finish line. */
  distance: number;
  /** x, y, tilt, crank, wound for every frame. */
  track: Float32Array;
  /** Seconds at which a foot struck the ground. */
  steps: Float32Array;
}

export interface Race {
  course: Terrain;
  lanes: [Lane, Lane];
  /** 0, 1, or null for a dead heat. */
  winner: 0 | 1 | null;
  frames: number;
  duration: number;
  /** Digest of every bit of the final state. Equal digests mean the same race. */
  fingerprint: string;
}

export const TRACK_STRIDE = 5;

/** The course belongs to the pair, whichever way round the names are written. */
export function courseFor(a: string, b: string): Terrain {
  const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
  const rng = makeRng(`${ENGINE}/course/${pair}`);
  const bag: StretchKind[] = ["hills", "gravel", "kerbs", "washboard", "ice", "climb", "flat"];
  const kinds: StretchKind[] = [];
  while (kinds.length < 5) kinds.push(bag.splice(rng.int(bag.length), 1)[0]!);
  return layCourse(rng, kinds, COURSE_LENGTH, 6, 14);
}

function runLane(g: Gaitling, course: Terrain): Lane & { digest: number[] } {
  const nose = g.genome.hullX * g.genome.scale;
  const w = new Walker(g.machine, course, -nose);
  const track: number[] = [];
  const steps: number[] = [];
  const wasOn = g.machine.legs.map(() => true);
  const lastStep = g.machine.legs.map(() => -1);
  let outcome: Outcome = "timeout";
  let time = TIME_LIMIT;
  let distance = 0;
  let decidedAt = -1;
  let checkpoint = w.x;

  const total = TIME_LIMIT * STEP_HZ;
  for (let n = 0; n <= total; n++) {
    if (n % STEPS_PER_FRAME === 0) track.push(w.x, w.y, w.tilt, w.crank, w.wound);
    const t = n / STEP_HZ;
    if (decidedAt < 0) {
      const at = w.x + nose;
      if (at > distance) distance = at;
      if (at >= COURSE_LENGTH) {
        outcome = "finished";
        // Time of the crossing itself, between two physics steps.
        time = w.vx > 0 ? t - Math.min(1 / STEP_HZ, (at - COURSE_LENGTH) / w.vx) : t;
        distance = COURSE_LENGTH;
        decidedAt = t;
      } else if (Math.abs(w.tilt) > TOPPLED) {
        outcome = "toppled";
        time = decidedAt = t;
      } else if (n > 0 && n % (6 * STEP_HZ) === 0) {
        if (w.x - checkpoint < 0.1) {
          outcome = w.wound > 0 ? "stuck" : "unwound";
          time = decidedAt = t;
        }
        checkpoint = w.x;
      }
    } else if (t - decidedAt > EPILOGUE) break;

    w.step();
    for (let f = 0; f < wasOn.length; f++) {
      const on = w.contacts[f]!.fn > 0;
      if (on && !wasOn[f] && t - lastStep[f]! > 0.12) {
        steps.push(t);
        lastStep[f] = t;
      }
      wasOn[f] = on;
    }
  }
  return {
    name: g.name,
    outcome,
    time,
    distance,
    track: Float32Array.from(track),
    steps: Float32Array.from(steps),
    digest: [time, distance, w.x, w.y, w.tilt, w.crank, w.vx, w.vy, w.spin, w.crankRate],
  };
}

export function runRace(a: Gaitling, b: Gaitling): Race {
  const course = courseFor(a.name, b.name);
  const la = runLane(a, course);
  const lb = runLane(b, course);
  const longest = Math.max(la.track.length, lb.track.length) / TRACK_STRIDE;
  const { digest: da, ...laneA } = la;
  const { digest: db, ...laneB } = lb;
  // Names are put in order first, so that both spellings of a race share a fingerprint.
  const digest = a.name < b.name ? [...da, ...db] : [...db, ...da];
  return {
    course,
    lanes: [laneA, laneB],
    winner: judge(la, lb),
    frames: longest,
    duration: (longest - 1) / FRAME_HZ,
    fingerprint: fnv(digest),
  };
}

/** Finishers beat non-finishers; then time decides, or distance if nobody arrived. */
export function judge(a: Lane, b: Lane): 0 | 1 | null {
  const fa = a.outcome === "finished";
  const fb = b.outcome === "finished";
  if (fa !== fb) return fa ? 0 : 1;
  const d = fa ? b.time - a.time : a.distance - b.distance;
  return d > 0 ? 0 : d < 0 ? 1 : null;
}

function fnv(values: number[]): string {
  const view = new DataView(new ArrayBuffer(8));
  let h1 = 0x811c9dc5;
  let h2 = 0x9dc5811c;
  for (const v of values) {
    view.setFloat64(0, v);
    for (let i = 0; i < 8; i++) {
      h1 = Math.imul(h1 ^ view.getUint8(i), 0x01000193);
      h2 = Math.imul(h2 ^ view.getUint8(7 - i), 0x01000193);
    }
  }
  const hex = (h: number): string => (h >>> 0).toString(16).padStart(8, "0");
  return hex(h1) + hex(h2);
}
