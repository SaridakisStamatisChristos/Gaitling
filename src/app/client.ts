import EngineWorker from "./worker.ts?worker&inline";
import { Service, type Reply } from "./service.ts";

/** Talks to the worker, or does the work on this thread where workers are not allowed. */
export class Client {
  private worker: Worker | null = null;
  private local: Service | null = null;
  private id = 0;
  private pending: string[] = [];
  private readonly onReply: (reply: Reply) => void;

  constructor(onReply: (reply: Reply) => void) {
    this.onReply = onReply;
    try {
      this.worker = new EngineWorker();
      this.worker.onmessage = (e: MessageEvent<Reply>) => this.receive(e.data);
      this.worker.onerror = () => this.fallBack();
    } catch {
      this.fallBack();
    }
  }

  ask(names: string[]): void {
    this.id++;
    this.pending = names;
    this.send();
  }

  private send(): void {
    const request = { id: this.id, names: this.pending as [string] };
    if (this.worker) this.worker.postMessage(request);
    else void this.local?.handle(request);
  }

  private receive(reply: Reply): void {
    if (reply.id === this.id) this.onReply(reply);
  }

  private fallBack(): void {
    if (this.local) return;
    this.worker?.terminate();
    this.worker = null;
    this.local = new Service((reply) => this.receive(reply));
    if (this.pending.length) this.send();
  }
}
