import { Service, type Reply, type Request } from "./service.ts";

const scope = self as unknown as { postMessage(m: Reply): void; onmessage: ((e: MessageEvent<Request>) => void) | null };
const service = new Service((reply) => scope.postMessage(reply));
scope.onmessage = (e) => void service.handle(e.data);
