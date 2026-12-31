/**
 * メインスレッドを止めずに実行する。
 *
 * 機械を数ミリ秒ずつ動かし、そのたびにイベントループへ制御を返す。
 * 無限ループでも画面は固まらず、AbortSignal でいつでも止められる。
 * 計算をメインスレッドから完全に切り離したいときは worker.ts を使う。
 */

import { Lang2027Error } from "./errors.ts";
import { Machine, resultOf, type MachineOptions, type RunResult } from "./machine.ts";
import type { Program } from "./decoder.ts";

export interface RunAsyncOptions extends MachineOptions {
  /** これを中断すると、実行を止めて signal.reason で reject する。 */
  signal?: AbortSignal;
  /** 1 回に機械を動かす時間（ミリ秒）。既定は 8。 */
  sliceMs?: number;
}

const now: () => number =
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? () => performance.now()
    : () => Date.now();

/** イベントループに 1 度制御を返す。setTimeout(0) の 4ms の下限を避けるため MessageChannel を使う。 */
export function yieldToEventLoop(): Promise<void> {
  if (typeof MessageChannel === "undefined") {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new Error("中断された");
}

/** プログラムを、イベントループを塞がずに最後まで実行する。 */
export async function runAsync(source: string | Program, options: RunAsyncOptions = {}): Promise<RunResult> {
  const { signal, sliceMs = 8 } = options;
  let machine: Machine;
  try {
    machine = new Machine(source, options);
  } catch (e) {
    if (!(e instanceof Lang2027Error)) throw e;
    return { status: "error", output: "", stack: [], steps: 0, error: e, errorKind: e.kind };
  }
  const chunk = 4096;
  while (!machine.done) {
    if (signal?.aborted) throw abortReason(signal);
    const start = now();
    do {
      machine.run(chunk);
    } while (!machine.done && now() - start < sliceMs);
    if (!machine.done) await yieldToEventLoop();
  }
  return resultOf(machine);
}
