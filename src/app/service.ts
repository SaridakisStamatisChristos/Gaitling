/** The slow work: growing machines and running races. Runs in a worker when there is one. */
import type { Genome } from "../sim/machine.ts";
import { growing, type Gaitling } from "../sim/grow.ts";
import { runRace, type Race } from "../sim/race.ts";

export type Request = { id: number; names: [string] | [string, string] };

export type Reply =
  | { id: number; type: "growing"; lane: number; genome: Genome; trials: number; falls: number }
  | { id: number; type: "grown"; lane: number; genome: Genome; trials: number; falls: number }
  | { id: number; type: "raced"; race: Race }
  | { id: number; type: "failed"; message: string };

const CACHE_SIZE = 60;

export class Service {
  private readonly cache = new Map<string, Gaitling>();
  private latest = 0;
  private readonly post: (reply: Reply) => void;

  constructor(post: (reply: Reply) => void) {
    this.post = post;
  }

  /** Only the newest request matters: older ones stop at their next generation. */
  async handle({ id, names }: Request): Promise<void> {
    this.latest = Math.max(this.latest, id);
    try {
      const grown: Gaitling[] = [];
      for (const [lane, name] of names.entries()) {
        let g = this.cache.get(name);
        if (!g) {
          const it = growing(name);
          for (;;) {
            const r = it.next();
            if (r.done) {
              g = r.value;
              break;
            }
            const { best, trials, falls } = r.value;
            this.post({ id, type: "growing", lane, genome: best, trials, falls });
            await new Promise((ok) => setTimeout(ok, 0));
            if (id !== this.latest) return;
          }
          if (this.cache.size >= CACHE_SIZE) this.cache.delete(this.cache.keys().next().value!);
          this.cache.set(name, g);
        }
        const last = g.history[g.history.length - 1]!;
        this.post({ id, type: "grown", lane, genome: g.genome, trials: last.trials, falls: last.falls });
        grown.push(g);
      }
      if (grown.length === 2) this.post({ id, type: "raced", race: runRace(grown[0]!, grown[1]!) });
    } catch (e) {
      this.post({ id, type: "failed", message: e instanceof Error ? e.message : String(e) });
    }
  }
}
