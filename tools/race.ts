/** npm run race -- stamatis maria */
import { canonicalName, displayName } from "../src/sim/names.ts";
import { grow } from "../src/sim/grow.ts";
import { FAMILIES } from "../src/sim/legs.ts";
import { runRace } from "../src/sim/race.ts";

const [a, b] = process.argv.slice(2).map(canonicalName);
if (!a || !b) {
  console.error("Usage: npm run race -- <name> <name>");
  process.exit(1);
}
const walkers = [grow(a), grow(b)] as const;
const race = runRace(...walkers);
for (const [i, lane] of race.lanes.entries()) {
  const w = walkers[i]!;
  console.log(
    `${displayName(lane.name).padEnd(20)} ${FAMILIES[w.genome.family].title.padEnd(13)} ${w.machine.legs.length} feet  ` +
      `${w.machine.mass.toFixed(1).padStart(4)} kg  ${lane.outcome.padEnd(8)} ${lane.distance.toFixed(2)} m  ${lane.time.toFixed(3)} s`,
  );
}
console.log(race.winner === null ? "Dead heat" : `Winner: ${displayName(race.lanes[race.winner].name)}`);
console.log(`Course: ${race.course.stretches.map((s) => s.kind).join(", ")}`);
console.log(`Fingerprint: ${race.fingerprint}`);
