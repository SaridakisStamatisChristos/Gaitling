import { describe, expect, it } from "vitest";
import { canonicalName, displayName, MAX_NAME, parseRoute, routeHash } from "../src/sim/names.ts";

describe("names", () => {
  it.each([
    ["Stamatis", "stamatis"],
    ["  Mary   Ann ", "mary-ann"],
    ["José", "jose"],
    ["Σταμάτης", "σταματησ"],
    ["ΣΤΑΜΑΤΗΣ", "σταματησ"],
    ["O'Brien!", "o-brien"],
    ["R2-D2", "r2-d2"],
    ["🦀", ""],
    ["", ""],
    ["---", ""],
    ["batman vs superman", "batman-superman"],
    ["vs", ""],
  ])("%j becomes %j", (raw, want) => expect(canonicalName(raw)).toBe(want));

  it("settles after one pass, whatever is thrown at it", () => {
    const odd = ["ǅ x", "İstanbul", "ﬁsh", "a\u0301\u0301", "x".repeat(99), `${"a".repeat(MAX_NAME - 1)} b`, "%%%", "<b>hi</b>", "한국어", "नमस्ते", "a-vsvs"];
    for (const raw of odd) {
      const once = canonicalName(raw);
      expect(canonicalName(once)).toBe(once);
      expect(Array.from(once).length).toBeLessThanOrEqual(MAX_NAME);
    }
  });

  it("shows a final sigma", () => expect(displayName("σταματησ")).toBe("Σταματης"));
});

describe("links", () => {
  it("reads one name, two names, or none", () => {
    expect(parseRoute("")).toEqual({ kind: "home" });
    expect(parseRoute("#maria")).toEqual({ kind: "machine", name: "maria" });
    expect(parseRoute("#stamatis-vs-maria")).toEqual({ kind: "race", a: "stamatis", b: "maria" });
    expect(parseRoute("#Mary%20Ann%20vs%20JOS%C3%89")).toEqual({ kind: "race", a: "mary-ann", b: "jose" });
  });

  it("copes with broken links", () => {
    expect(parseRoute("#%E0%A4%A")).toMatchObject({ kind: "machine" });
    expect(parseRoute("#-vs-maria")).toEqual({ kind: "machine", name: "maria" });
    expect(parseRoute("#vs")).toEqual({ kind: "home" });
    expect(parseRoute("#a-vs-b-vs-c")).toEqual({ kind: "race", a: "a", b: "b-c" });
  });

  it("round-trips", () => {
    for (const hash of ["#maria", "#stamatis-vs-maria", "#mary-ann-vs-r2-d2", `#${encodeURIComponent("σταματησ")}-vs-maria`]) {
      expect(routeHash(parseRoute(hash))).toBe(hash);
    }
  });
});
