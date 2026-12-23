# Gaitling

Type a name and get a walking machine. Type a friend's name too and the two machines race.

**[Play it](https://saridakisstamatischristos.github.io/Gaitling/)**, or watch [Stamatis race Maria](https://saridakisstamatischristos.github.io/Gaitling/#stamatis-vs-maria).

![Two machines racing: Ada leads Eleni over washboard ground](docs/race.png)

Every machine is a clockwork toy with legs made of rods and joints, all driven by one crank. It walks because its feet push on the ground, so it can slip on ice, trip on a kerb, wind down or fall over.

A link holds the names and nothing else. `#maria` is Maria's machine. `#stamatis-vs-maria` is a race, and it plays out exactly the same for everyone who opens it. There is no server.

## Run it

Needs Node 22.18 or newer.

```sh
npm install
npm run dev                        # the page, on http://localhost:5173
npm run race -- stamatis maria     # a race in the terminal
npm run census -- 200              # how 200 names fare on the course
npm test                           # physics, names, links, golden races
npm run build                      # static site in dist/, works from any folder
npx playwright install && npm run e2e   # browser tests against dist/
```

## Put it online

Every push to `main` is tested and then published to https://saridakisstamatischristos.github.io/Gaitling/ by the **Publish site** workflow. In a fork, first set **Settings > Pages > Source** to "GitHub Actions".

The build is a folder of static files, so any other host works too.

## How it works

**The legs** (`linkage.ts`, `legs.ts`). A leg is a short list of joints, each found from earlier ones by intersecting circles, starting at the crank pin. Its position, speed and acceleration all follow exactly from the crank angle, so rods never stretch and nothing has to be iterated. There are four families: Jansen, Klann, a plain four-bar, and a rod through a swivelling sleeve.

**The physics** (`walker.ts`). Because the crank decides every joint, a machine with 80 rods has only four degrees of freedom: chassis x, y and tilt, and the crank angle. The equations of motion are written in those four, with the mass of every rod included. Feet and chassis corners touch the ground through contact impulses with Coulomb friction, 480 times a second. A wound spring with a governor turns the crank, and a ratchet stops it running backwards.

**Growing** (`grow.ts`). The name picks a family, a size, the number of legs and a random stretch of every rod. Six generations of a small evolution strategy then tune the rods by walking about 55 candidates over a practice track. The finalists walk a longer course they have not seen, and the best one gets the name.

**The same race everywhere** (`dmath.ts`, `rng.ts`). Browsers may round `Math.sin` and similar functions differently, and one different bit can change a winner. The simulation uses only operations that JavaScript defines exactly, plus its own sine and cosine, and a test rejects anything else. The tuning budget is a count of trials, never a time limit. Each race ends with a fingerprint of its final state, and CI checks the same eight races in Chromium, Firefox and WebKit.

## What to know before changing it

- Any change under `src/sim` that alters a result changes every link people have shared. The golden races in `test/golden.json` fail when that happens. If you mean it, bump `ENGINE` in `grow.ts` and run `npm run census -- --golden`.
- Names are folded: capitals, accents and punctuation do not matter, so José and jose share a machine. `vs` on its own is reserved as the separator.
- Not every machine finishes. In a census of 500 names, 448 crossed the line. Sleeve legs fall most often.
- The world is flat: it is a side view, so machines cannot topple sideways, and the two lanes do not touch.
- Rods do not collide with each other or with the ground. Only feet and the chassis do.

## Credits

The Jansen leg uses the proportions Theo Jansen published for his Strandbeest. The Klann leg follows Joe Klann's linkage, with proportions found by search. Sine and cosine coefficients come from fdlibm (Sun Microsystems). Type is Sofia Sans, under the SIL Open Font License.

MIT licensed.
