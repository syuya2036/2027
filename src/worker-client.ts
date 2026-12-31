/**
 * Worker で実行するための、メインスレッド側の窓口。
 *
 *   const runner = createWorkerRunner(
 *     () => new Worker(new URL("lang-2027/worker", import.meta.url), { type: "module" }),
 *   );
 *   const result = await runner.run(source, { input: "", timeoutMs: 5000, onOutput: console.log });
 *   runner.cancel(); // 実行中なら Worker ごと止める
 *
 * Worker を作る関数を受け取るのは、Worker のスクリプトの URL の書き方がバンドラごとに違うためである。
 */

import type { Limits } from "./machine.ts";
import type { SerializedResult, WorkerRequest, WorkerResponse } from "./protocol.ts";

/** Worker のうち、ここで使う部分。 */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
  onmessage: ((event: { data: WorkerResponse }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export interface WorkerRunOptions {
  input?: string;
  limits?: Partial<Limits>;
  /** この時間（ミリ秒）を過ぎたら Worker を止めて reject する。 */
  timeoutMs?: number;
  onOutput?: (chunk: string) => void;
  signal?: AbortSignal;
}

export interface WorkerRunner {
  run(source: string, options?: WorkerRunOptions): Promise<SerializedResult>;
  /** 実行中のものがあれば Worker ごと止める。次の run で新しい Worker を作る。 */
  cancel(reason?: unknown): void;
  dispose(): void;
}

export class RunCancelledError extends Error {
  constructor(message = "実行を止めた") {
    super(message);
    this.name = "RunCancelledError";
  }
}

export function createWorkerRunner(spawn: () => WorkerLike): WorkerRunner {
  let worker: WorkerLike | undefined;
  let nextId = 1;
  let current:
    | {
        id: number;
        resolve: (r: SerializedResult) => void;
        reject: (e: unknown) => void;
        cleanup: () => void;
        onOutput?: (chunk: string) => void;
      }
    | undefined;

  function ensureWorker(): WorkerLike {
    if (worker !== undefined) return worker;
    const w = spawn();
    w.onmessage = (event) => {
      const msg = event.data;
      if (current === undefined || msg.id !== current.id) return;
      if (msg.type === "output") {
        current.onOutput?.(msg.chunk);
      } else {
        const c = current;
        current = undefined;
        c.cleanup();
        c.resolve(msg.result);
      }
    };
    w.onerror = (event) => {
      const c = current;
      current = undefined;
      kill();
      if (c !== undefined) {
        c.cleanup();
        c.reject(event);
      }
    };
    worker = w;
    return w;
  }

  function kill(): void {
    worker?.terminate();
    worker = undefined;
  }

  function cancel(reason: unknown = new RunCancelledError()): void {
    const c = current;
    current = undefined;
    if (c === undefined) return;
    kill();
    c.cleanup();
    c.reject(reason);
  }

  return {
    run(source, options = {}) {
      cancel();
      const w = ensureWorker();
      const id = nextId++;
      return new Promise<SerializedResult>((resolve, reject) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const onAbort = () => cancel(options.signal?.reason ?? new RunCancelledError());
        const cleanup = () => {
          if (timer !== undefined) clearTimeout(timer);
          options.signal?.removeEventListener("abort", onAbort);
        };
        current = { id, resolve, reject, cleanup, onOutput: options.onOutput };
        if (options.signal?.aborted) {
          onAbort();
          return;
        }
        options.signal?.addEventListener("abort", onAbort);
        if (options.timeoutMs !== undefined) {
          timer = setTimeout(
            () => cancel(new RunCancelledError(`${options.timeoutMs}ms を過ぎたので止めた`)),
            options.timeoutMs,
          );
        }
        w.postMessage({ type: "run", id, source, input: options.input, limits: options.limits });
      });
    },
    cancel,
    dispose() {
      cancel();
      kill();
    },
  };
}
