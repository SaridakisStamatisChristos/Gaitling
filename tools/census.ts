/**
 * npm run census -- [count]    how a crowd of names fares on the race course
 * npm run census -- --golden   rewrite test/golden.json from the current engine
 */
import { writeFileSync } from "node:fs";
import { grow, type Gaitling } from "../src/sim/grow.ts";
import { runRace, type Outcome } from "../src/sim/race.ts";

interface Row {
  n: number;
  times: number[];
  outcomes: Map<Outcome, number>;
  shortest: number;
}

if (process.argv.includes("--golden")) {
  const pairs = [["stamatis", "maria"], ["ada", "grace"], ["σταματησ", "ελενη"], ["mary-ann", "r2-d2"], ["n7", "n49"], ["x", "y"], ["linus", "marie"], ["yuki", "omar"]];
  const rows = pairs.map(([a, b]) => {
    const race = runRace(grow(a!), grow(b!));
    return { a, b, fingerprint: race.fingerprint, winner: race.winner === null ? null : race.lanes[race.winner].name };
  });
  writeFileSync(new URL("../test/golden.json", import.meta.url), JSON.stringify(rows, null, 2) + "\n");
  console.log(`Wrote ${rows.length} golden races.`);
} else {
  const count = Math.max(1, Number(process.argv[2]) || 200);
  const table = new Map<string, Row>();
  for (let i = 0; i < count; i++) {
    const g: Gaitling = grow(`census-${i}`);
    // Its own rival, so each name meets its own course.
    const lane = runRace(g, g).lanes[0];
    const id = g.genome.family;
    const row: Row = table.get(id) ?? { n: 0, times: [], outcomes: new Map(), shortest: 99 };
    row.n++;
    row.outcomes.set(lane.outcome, (row.outcomes.get(lane.outcome) ?? 0) + 1);
    row.shortest = Math.min(row.shortest, lane.distance);
    if (lane.outcome === "finished") row.times.push(lane.time);
    table.set(id, row);
  }
  for (const [id, row] of table) {
    const t = row.times.sort((a, b) => a - b);
    const at = (q: number): string => (t.length ? t[Math.min(t.length - 1, Math.floor(q * t.length))]!.toFixed(1) : "-");
    const outcomes = [...row.outcomes].map(([k, v]) => `${k} ${v}`).join(", ");
    console.log(`${id.padEnd(8)} ${String(row.n).padStart(4)}  ${outcomes}  time ${at(0)} / ${at(0.5)} / ${at(1)} s  shortest ${row.shortest.toFixed(1)} m`);
  }
}
