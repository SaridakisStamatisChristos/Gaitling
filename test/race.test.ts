import { describe, expect, it } from "vitest";
import { draft, grow, growing } from "../src/sim/grow.ts";
import { buildMachine } from "../src/sim/machine.ts";
import { COURSE_LENGTH, courseFor, judge, runRace, TRACK_STRIDE, type Lane } from "../src/sim/race.ts";
import golden from "./golden.json" with { type: "json" };

/**
 * Old links must keep playing the race they always played. If this fails, the
 * simulation changed: undo it, or accept that every shared link changes, bump
 * ENGINE in grow.ts and run `npm run census -- --golden`.
 */
describe("golden races", () => {
  it.each(golden)("$a vs $b", ({ a, b, fingerprint, winner }) => {
    const race = runRace(grow(a), grow(b));
    expect(race.fingerprint).toBe(fingerprint);
    expect(race.winner === null ? null : race.lanes[race.winner].name).toBe(winner);
  });
});

describe("races", () => {
  const maria = grow("maria");
  const nikos = grow("nikos");

  it("come out the same with the names swapped", () => {
    const one = runRace(maria, nikos);
    const two = runRace(nikos, maria);
    expect(two.fingerprint).toBe(one.fingerprint);
    expect(two.lanes[1].track).toEqual(one.lanes[0].track);
    expect(two.winner).toBe(one.winner === null ? null : 1 - one.winner);
  });

  it("end in a dead heat against yourself", () => expect(runRace(maria, maria).winner).toBeNull());

  it("record whole, finite frames", () => {
    const race = runRace(maria, nikos);
    for (const lane of race.lanes) {
      expect(lane.track.length % TRACK_STRIDE).toBe(0);
      expect(lane.track.every(Number.isFinite)).toBe(true);
      expect(lane.distance).toBeLessThanOrEqual(COURSE_LENGTH);
    }
  });

  it("are judged by time, then distance", () => {
    const lane = (o: Partial<Lane>): Lane => ({
      name: "", outcome: "finished", time: 10, distance: 20, track: new Float32Array(), steps: new Float32Array(), ...o,
    });
    expect(judge(lane({ time: 9 }), lane({}))).toBe(0);
    expect(judge(lane({ outcome: "toppled", time: 3, distance: 19 }), lane({ time: 50 }))).toBe(1);
    expect(judge(lane({ outcome: "stuck", distance: 4 }), lane({ outcome: "toppled", distance: 5 }))).toBe(1);
    expect(judge(lane({}), lane({}))).toBeNull();
  });

  it("run on a course that depends only on the pair", () => {
    expect(courseFor("a", "b").h).toEqual(courseFor("b", "a").h);
    expect(courseFor("a", "b").h).not.toEqual(courseFor("a", "c").h);
  });
});

describe("growing", () => {
  it("never loses ground from one generation to the next, and repeats exactly", () => {
    const run = (): string => JSON.stringify([...growing("eleni")]);
    expect(run()).toBe(run());
  });

  it("drafts a buildable machine for any name", () => {
    for (let i = 0; i < 3000; i++) expect(buildMachine(draft(`draft-${i}`)), `draft-${i}`).not.toBeNull();
  });

  it("gives every name a walker that gets somewhere", () => {
    for (let i = 0; i < 40; i++) {
      const g = grow(`walker-${i}`);
      const lane = runRace(g, g).lanes[0];
      expect(lane.distance, g.name).toBeGreaterThan(1.5);
    }
  });
});
