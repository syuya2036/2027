/**
 * Web Worker の入口。
 *
 * メインスレッドから { type: "run", id, source, input, limits } を受け取り、
 * 出力を { type: "output", id, chunk } で少しずつ送り、最後に { type: "done", id, result } を送る。
 * 実行中の Worker は止める手段を持たないので、止めたいときは呼ぶ側が Worker を terminate する。
 * worker-client.ts の createWorkerRunner がその手順をまとめている。
 */

import { Lang2027Error } from "./errors.ts";
import { Machine, resultOf, type Limits } from "./machine.ts";
import { serializeResult, type WorkerRequest, type WorkerResponse } from "./protocol.ts";

interface WorkerScope {
  onmessage: ((event: { data: WorkerRequest }) => void) | null;
  postMessage(message: WorkerResponse): void;
}

const scope = globalThis as unknown as WorkerScope;

/** 出力をまとめて送る間隔（命令数）。 */
const SLICE = 100_000;

scope.onmessage = (event) => {
  const req = event.data;
  if (req.type !== "run") return;
  const { id } = req;
  let pending = "";
  let machine: Machine;
  try {
    machine = new Machine(req.source, {
      input: req.input,
      limits: req.limits as Partial<Limits> | undefined,
      onOutput: (s) => {
        pending += s;
      },
    });
  } catch (e) {
    if (!(e instanceof Lang2027Error)) throw e;
    scope.postMessage({
      type: "done",
      id,
      result: serializeResult({ status: "error", output: "", stack: [], steps: 0, error: e, errorKind: e.kind }),
    });
    return;
  }
  while (!machine.done) {
    machine.run(SLICE);
    if (pending !== "") {
      scope.postMessage({ type: "output", id, chunk: pending });
      pending = "";
    }
  }
  scope.postMessage({ type: "done", id, result: serializeResult(resultOf(machine)) });
};
