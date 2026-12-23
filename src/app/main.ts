import { FAMILIES } from "../sim/legs.ts";
import type { Machine } from "../sim/machine.ts";
import { canonicalName, displayName, parseRoute, routeHash, type Route } from "../sim/names.ts";
import type { Race } from "../sim/race.ts";
import { Client } from "./client.ts";
import { LEAD_IN, sample, Scene } from "./scene.ts";
import type { Reply } from "./service.ts";
import { Sound } from "./sound.ts";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("scene");
const caption = $("caption");
const facts = $("facts");
const verdictLine = $("verdict");
const playback = $("playback");
const playButton = $<HTMLButtonElement>("play");
const scrub = $<HTMLInputElement>("scrub");
const clock = $<HTMLOutputElement>("clock");
const inputs = [$<HTMLInputElement>("name-a"), $<HTMLInputElement>("name-b")] as const;

const SHOWPIECE = "gaitling";
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const scene = new Scene(canvas);
const sound = new Sound();
scene.onStep = (lane, foot) => sound.step(lane, foot);
const client = new Client(receive);

let route: Route | null = null;
let machines: (Machine | null)[] = [];
let race: Race | null = null;
let time = 0;
let playing = false;
let speed = 1;
let walking = !calm.matches;
let announced = false;
/** Distance from the crank to the front of each chassis, which is what crosses the line. */
let noses: number[] = [];

// ---------------------------------------------------------------- routes

function same(a: Route | null, b: Route): boolean {
  return a !== null && a.kind === b.kind && routeHash(a) === routeHash(b);
}

function namesOf(r: Route): string[] {
  return r.kind === "race" ? [r.a, r.b] : [r.kind === "machine" ? r.name : SHOWPIECE];
}

/** Show a route. The address follows, so what you see is always what the link opens. */
function show(next: Route, address: "push" | "replace" | "keep"): void {
  if (address !== "keep") {
    const url = routeHash(next) || "#";
    if (address === "push") location.hash = url;
    else location.replace(url);
  }
  if (same(route, next)) return;
  route = next;
  const names = namesOf(next);
  inputs.forEach((input, i) => {
    const name = next.kind === "home" ? "" : (names[i] ?? "");
    // Keep what the person typed when it already means this name (accents, capitals).
    if (canonicalName(input.value) !== name && !(i === 1 && next.kind !== "race")) input.value = displayName(name);
  });
  machines = [];
  race = null;
  playing = false;
  announced = false;
  playback.hidden = verdictLine.hidden = true;
  facts.textContent = "";
  const title = names.map(displayName).join(" vs ");
  document.title = next.kind === "home" ? "Gaitling" : `${title} | Gaitling`;
  canvas.setAttribute("aria-label", next.kind === "race" ? `Race between ${names.map(displayName).join(" and ")}` : `A walking machine named ${title}`);
  say(next.kind === "home" ? "Type a name and a walking machine grows from it." : `Growing ${displayName(names[0]!)}.`);
  scene.cast(names);
  client.ask(names);
}

function say(text: string): void {
  caption.textContent = text;
}

/** The line above the race controls: who leads, then who won. Only the result is read aloud. */
function report(text: string, final: boolean): void {
  if (verdictLine.textContent === text) return;
  verdictLine.setAttribute("aria-live", final ? "polite" : "off");
  verdictLine.classList.toggle("final", final);
  verdictLine.textContent = text;
}

function standing(r: Race, t: number): string {
  if (t <= 0) return "On the start line.";
  const [a, b] = r.lanes.map((l) => sample(l, t).x + noses[r.lanes.indexOf(l)]!) as [number, number];
  const gap = Math.abs(a - b);
  if (gap < 0.05) return "Neck and neck.";
  return `${displayName(r.lanes[a > b ? 0 : 1].name)} leads by ${gap.toFixed(1)} m.`;
}

// ---------------------------------------------------------------- engine replies

function receive(reply: Reply): void {
  if (!route) return;
  const names = namesOf(route);
  switch (reply.type) {
    case "growing":
      scene.setGenome(reply.lane, reply.genome);
      if (route.kind !== "home") say(`Growing ${displayName(names[reply.lane]!)}. ${reply.trials} practice walks, ${tumbles(reply.falls)}.`);
      break;
    case "grown": {
      const machine = scene.setGenome(reply.lane, reply.genome);
      machines[reply.lane] = machine;
      if (route.kind === "race" || !machine) break;
      scene.release();
      const family = FAMILIES[machine.genome.family];
      say(route.kind === "home" ? "Type a name and a walking machine grows from it." : "Tap the machine to give it a shove.");
      facts.textContent =
        `${family.title}. ${family.about} ${sizes(machine)} ` +
        `Tuned over ${reply.trials} practice walks with ${tumbles(reply.falls)}.`;
      break;
    }
    case "raced":
      race = scene.race = reply.race;
      time = -LEAD_IN;
      playing = !calm.matches;
      scrub.max = String(Math.round(race.duration * 60));
      noses = machines.map((m) => m!.genome.hullX * m!.genome.scale);
      playback.hidden = verdictLine.hidden = false;
      say(calm.matches ? "Press play to start the race." : "");
      facts.textContent = machines
        .map((m, i) => `${displayName(names[i]!)}: ${FAMILIES[m!.genome.family].title}, ${m!.legs.length} feet, ${m!.mass.toFixed(0)} kg.`)
        .join(" ");
      paintControls();
      setTime(time);
      break;
    case "failed":
      say("This machine could not be built. Try another name.");
      console.error(reply.message);
      break;
  }
}

function tumbles(n: number): string {
  return n === 0 ? "no falls" : n === 1 ? "1 fall" : `${n} falls`;
}

function sizes(m: Machine): string {
  return `${m.legs.length} feet, ${m.rodCount} rods, ${m.mass.toFixed(1)} kg, all on one crank.`;
}

function verdict(r: Race): string {
  const [a, b] = r.lanes;
  if (r.winner === null) return a.outcome === "finished" ? "Dead heat." : "Nobody made it, and nobody got further.";
  const win = r.lanes[r.winner]!;
  const lose = r.winner === 0 ? b : a;
  const w = displayName(win.name);
  const l = displayName(lose.name);
  if (win.outcome !== "finished") return `Neither finished. ${w} got ${(win.distance - lose.distance).toFixed(2)} m further.`;
  if (lose.outcome === "finished") {
    const gap = lose.time - win.time;
    return `${w} wins by ${gap < 0.01 ? "less than a hundredth of a second" : `${gap.toFixed(2)} s`}.`;
  }
  const at = `${lose.distance.toFixed(1)} m`;
  const how = { toppled: `fell over at ${at}`, stuck: `got stuck at ${at}`, unwound: `wound down at ${at}`, timeout: `ran out of time at ${at}`, finished: "" };
  return `${w} wins. ${l} ${how[lose.outcome]}.`;
}

// ---------------------------------------------------------------- playback

function paintControls(): void {
  $("play-icon").setAttribute("d", playing ? "M6 4h4v16H6zM14 4h4v16h-4z" : "M7 4l14 8-14 8z");
  playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
}

function setTime(t: number): void {
  if (!race) return;
  const before = time;
  time = Math.min(t, race.duration);
  if (playing && time > before && time - before < 0.2) {
    race.lanes.forEach((lane, i) => {
      for (let k = 0; k < lane.steps.length; k++) if (lane.steps[k]! > before && lane.steps[k]! <= time) scene.onStep(i, k);
    });
  }
  const shown = Math.max(0, time);
  scrub.value = String(Math.round(shown * 60));
  clock.textContent = `${shown.toFixed(1)} s`;
  scrub.setAttribute("aria-valuetext", `${shown.toFixed(1)} seconds`);

  const decided = Math.max(...race.lanes.map((l) => l.time));
  if (time >= decided && !announced) {
    announced = true;
    facts.textContent = `This link always plays this exact race. If a friend sees the same number, you saw the same thing: ${race.fingerprint}.`;
  } else if (time < decided && announced) {
    announced = false;
  }
  report(announced ? verdict(race) : standing(race, time), announced);
  if (time >= race.duration && playing) {
    playing = false;
    paintControls();
  }
}

playButton.addEventListener("click", () => {
  if (!race) return;
  if (!playing && time >= race.duration) setTime(-LEAD_IN);
  playing = !playing;
  if (playing) say("");
  paintControls();
});
scrub.addEventListener("input", () => {
  playing = false;
  paintControls();
  setTime(Number(scrub.value) / 60);
});
$("slow").addEventListener("click", (e) => {
  speed = speed === 1 ? 0.2 : 1;
  (e.currentTarget as HTMLElement).setAttribute("aria-pressed", String(speed !== 1));
});

let then = performance.now();
function frame(now: number): void {
  const dt = Math.min((now - then) / 1000, 0.1);
  then = now;
  if (race) {
    if (playing) setTime(time + dt * speed);
  } else if (walking) scene.live(dt);
  scene.draw(time);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- controls

let typing = 0;
inputs[0].addEventListener("input", () => {
  clearTimeout(typing);
  typing = window.setTimeout(() => {
    const name = canonicalName(inputs[0].value);
    show(name ? { kind: "machine", name } : { kind: "home" }, "replace");
  }, 350);
});

$<HTMLFormElement>("names").addEventListener("submit", (e) => {
  e.preventDefault();
  clearTimeout(typing);
  const [a, b] = inputs.map((i) => canonicalName(i.value)) as [string, string];
  if (!a || !b) {
    const missing = inputs[a ? 1 : 0];
    if (a) show({ kind: "machine", name: a }, "push");
    if (missing.value.trim()) say("That name needs at least one letter or number.");
    missing.focus();
    return;
  }
  (document.activeElement as HTMLElement | null)?.blur();
  const next: Route = { kind: "race", a, b };
  if (same(route, next) && race) {
    setTime(-LEAD_IN);
    playing = true;
    paintControls();
  } else show(next, "push");
});

$("sound").addEventListener("click", (e) => {
  (e.currentTarget as HTMLElement).setAttribute("aria-pressed", String(sound.toggle()));
});

let copied = 0;
$("copy").addEventListener("click", async (e) => {
  const button = e.currentTarget as HTMLElement;
  const base = import.meta.env.VITE_SHARE_BASE || location.href.replace(/#.*$/, "");
  const link = base + (route ? routeHash(route) : "");
  try {
    await navigator.clipboard.writeText(link);
    button.textContent = "Copied";
    clearTimeout(copied);
    copied = window.setTimeout(() => (button.textContent = "Copy link"), 1600);
  } catch {
    facts.textContent = link; // no clipboard here: put it where it can be selected
  }
});

canvas.addEventListener("pointerdown", (e) => {
  walking = true;
  scene.shove(e.clientX);
});
$("brand").addEventListener("click", (e) => {
  e.preventDefault();
  inputs.forEach((i) => (i.value = ""));
  show({ kind: "home" }, "push");
});
window.addEventListener("hashchange", () => show(parseRoute(location.hash), "keep"));

show(parseRoute(location.hash), "keep");
requestAnimationFrame(frame);
