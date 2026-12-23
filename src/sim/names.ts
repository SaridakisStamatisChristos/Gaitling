/** Names and links. A link holds one name (#stamatis) or two (#stamatis-vs-maria). */
export const MAX_NAME = 24;

export type Route = { kind: "home" } | { kind: "machine"; name: string } | { kind: "race"; a: string; b: string };

/**
 * The one spelling of a name that decides its machine: lower case, no accents,
 * only letters, digits and single hyphens. "Σταμάτης " and "ΣΤΑΜΑΤΗΣ" are the
 * same walker. Returns "" when nothing usable is left.
 */
export function canonicalName(raw: string): string {
  const folded = raw
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/ς/g, "σ")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, "-");
  const cut = Array.from(folded.replace(/^-+/, "")).slice(0, MAX_NAME).join("");
  // "vs" on its own is the separator in race links, so it cannot be a word in a name.
  return cut
    .split("-")
    .filter((word) => word !== "" && word !== "vs")
    .join("-");
}

export function parseRoute(hash: string): Route {
  let text = hash.replace(/^#/, "");
  try {
    text = decodeURIComponent(text);
  } catch {
    // A stray % is not worth an error page: use the text as it came.
  }
  const words = text.normalize("NFKD").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u);
  const at = words.indexOf("vs");
  if (at >= 0) {
    const a = canonicalName(words.slice(0, at).join("-"));
    const b = canonicalName(words.slice(at + 1).join("-"));
    if (a && b) return { kind: "race", a, b };
    if (a || b) return { kind: "machine", name: a || b };
    return { kind: "home" };
  }
  const name = canonicalName(text);
  return name ? { kind: "machine", name } : { kind: "home" };
}

export function routeHash(route: Route): string {
  switch (route.kind) {
    case "home":
      return "";
    case "machine":
      return `#${encodeURIComponent(route.name)}`;
    case "race":
      return `#${encodeURIComponent(route.a)}-vs-${encodeURIComponent(route.b)}`;
  }
}

/** How a name is shown: words capitalised, hyphens as spaces, final sigma restored. */
export function displayName(name: string): string {
  return name
    .split("-")
    .map((w) => {
      const [head = "", ...rest] = Array.from(w);
      return head.toUpperCase() + rest.join("").replace(/σ$/, "ς");
    })
    .join(" ");
}
