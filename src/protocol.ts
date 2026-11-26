/** Worker とメインスレッドのあいだでやりとりするメッセージ。 */

import type { ErrorKind } from "./errors.ts";
import type { Limits, RunResult } from "./machine.ts";

export interface WorkerRunRequest {
  type: "run";
  id: number;
  source: string;
  input?: string;
  limits?: Partial<Limits>;
}

export type WorkerRequest = WorkerRunRequest;

/** 構造化複製で送れる形にしたエラー。 */
export interface SerializedError {
  kind: ErrorKind;
  message: string;
  position: number | undefined;
  instruction: number | undefined;
}

export interface SerializedResult {
  status: "halted" | "error";
  output: string;
  /** BigInt は構造化複製でそのまま送れる。 */
  stack: bigint[];
  steps: number;
  error: SerializedError | undefined;
}

export type WorkerResponse =
  | { type: "output"; id: number; chunk: string }
  | { type: "done"; id: number; result: SerializedResult };

export function serializeResult(r: RunResult): SerializedResult {
  return {
    status: r.status,
    output: r.output,
    stack: r.stack,
    steps: r.steps,
    error:
      r.error === undefined
        ? undefined
        : { kind: r.error.kind, message: r.error.message, position: r.error.position, instruction: r.error.instruction },
  };
}
