/**
 * スタックマシン。
 *
 * 値は任意精度の整数（BigInt）で、言語仕様の上では上限がない。
 * ただしブラウザを止めないために、この処理系は資源に上限を設ける（Limits）。
 * 上限に達したときは値を丸めたり折り返したりせず、必ずエラーで止める。
 */

import { Op } from "./code.ts";
import { parse, type Program } from "./decoder.ts";
import { Lang2027Error, type ErrorKind } from "./errors.ts";

export interface Limits {
  /** 実行する命令の総数の上限。 */
  maxSteps: number;
  /** スタックの深さの上限。 */
  maxStackDepth: number;
  /** 整数の大きさの上限。|v| < 2^maxIntegerBits でなければならない。 */
  maxIntegerBits: number;
  /** 出力の長さ（UTF-16 の符号単位）の上限。 */
  maxOutputLength: number;
}

export const DEFAULT_LIMITS: Readonly<Limits> = Object.freeze({
  maxSteps: 10_000_000,
  maxStackDepth: 1_000_000,
  maxIntegerBits: 65_536,
  maxOutputLength: 1_000_000,
});

export type Status =
  /** まだ 1 命令も実行していない。 */
  | "ready"
  /** 与えられた命令数を使い切って一時停止している。run() で再開できる。 */
  | "paused"
  /** プログラムの終わりに達して正常に停止した。 */
  | "halted"
  /** エラーで停止した。 */
  | "error";

export interface MachineOptions {
  /** 標準入力に当たる文字列。 */
  input?: string;
  limits?: Partial<Limits>;
  /** 出力が増えるたびに呼ばれる。 */
  onOutput?: (chunk: string) => void;
}

const WHITESPACE = new Set([0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20]);

/** 床除算の商。 */
export function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && (a < 0n) !== (b < 0n) ? q - 1n : q;
}

/** 床除算の剰余。結果の符号は除数 b に従い、a = b·floorDiv(a, b) + floorMod(a, b) が成り立つ。 */
export function floorMod(a: bigint, b: bigint): bigint {
  const r = a % b;
  return r !== 0n && (r < 0n) !== (b < 0n) ? r + b : r;
}

export class Machine {
  readonly program: Program;
  readonly limits: Readonly<Limits>;
  readonly stack: bigint[] = [];
  /** 次に実行する命令の添字。 */
  pc = 0;
  /** これまでに実行した命令の数。 */
  steps = 0;
  status: Status = "ready";
  error: Lang2027Error | undefined;

  private out = "";
  private readonly input: number[];
  private inputPos = 0;
  private readonly onOutput: ((chunk: string) => void) | undefined;
  private readonly intBound: bigint;

  constructor(program: Program | string, options: MachineOptions = {}) {
    this.program = typeof program === "string" ? parse(program) : program;
    this.limits = { ...DEFAULT_LIMITS, ...options.limits };
    this.input = Array.from(options.input ?? "", (c) => c.codePointAt(0)!);
    this.onOutput = options.onOutput;
    this.intBound = 1n << BigInt(this.limits.maxIntegerBits);
    if (this.program.instructions.length === 0) this.status = "halted";
  }

  get output(): string {
    return this.out;
  }

  /** 入力のうちまだ読んでいない部分。 */
  get remainingInput(): string {
    return String.fromCodePoint(...this.input.slice(this.inputPos));
  }

  get done(): boolean {
    return this.status === "halted" || this.status === "error";
  }

  /** 1 命令だけ実行する。 */
  step(): Status {
    return this.run(1);
  }

  /**
   * 最大 budget 命令を実行する。
   * 停止すれば "halted" か "error"、命令数を使い切れば "paused" を返す。
   */
  run(budget = Number.POSITIVE_INFINITY): Status {
    if (this.done) return this.status;
    const code = this.program.instructions;
    const n = code.length;
    const st = this.stack;
    const limits = this.limits;
    let pc = this.pc;
    let executed = 0;
    const stepRoom = limits.maxSteps - this.steps;
    const quota = Math.min(budget, stepRoom);
    try {
      while (pc < n) {
        if (executed >= quota) {
          if (executed >= stepRoom) {
            throw new Lang2027Error("StepLimit", `実行した命令が上限 ${limits.maxSteps} に達した`);
          }
          this.status = "paused";
          return this.status;
        }
        const ins = code[pc]!;
        executed++;
        switch (ins.op) {
          case Op.PUSH:
            this.room(1);
            st.push(this.checked(ins.value));
            pc++;
            break;
          case Op.DUP: {
            this.need(1);
            this.room(1);
            st.push(st[st.length - 1]!);
            pc++;
            break;
          }
          case Op.OVER: {
            this.need(2);
            this.room(1);
            st.push(st[st.length - 2]!);
            pc++;
            break;
          }
          case Op.PICK: {
            this.need(1);
            const k = this.index(st.pop()!);
            this.need(k + 1);
            st.push(st[st.length - 1 - k]!);
            pc++;
            break;
          }
          case Op.INNUM:
            this.room(1);
            st.push(this.readNumber());
            pc++;
            break;
          case Op.INCHR:
            this.room(1);
            st.push(this.inputPos < this.input.length ? BigInt(this.input[this.inputPos++]!) : -1n);
            pc++;
            break;
          case Op.DEPTH:
            this.room(1);
            st.push(BigInt(st.length));
            pc++;
            break;
          case Op.ADD: {
            this.need(2);
            const b = st.pop()!;
            st[st.length - 1] = this.checked(st[st.length - 1]! + b);
            pc++;
            break;
          }
          case Op.SUB: {
            this.need(2);
            const b = st.pop()!;
            st[st.length - 1] = this.checked(st[st.length - 1]! - b);
            pc++;
            break;
          }
          case Op.MUL: {
            this.need(2);
            const b = st.pop()!;
            const a = st[st.length - 1]!;
            // 積のビット長は両辺のビット長の和を超えない。計算する前に見積もって、巨大な積を作らない。
            if (a !== 0n && b !== 0n && bitLength(a) + bitLength(b) > limits.maxIntegerBits + 1) {
              throw new Lang2027Error("IntegerLimit", `整数の大きさが上限 2^${limits.maxIntegerBits} を超える`);
            }
            st[st.length - 1] = this.checked(a * b);
            pc++;
            break;
          }
          case Op.DIV:
          case Op.MOD: {
            this.need(2);
            const b = st.pop()!;
            if (b === 0n) throw new Lang2027Error("DivisionByZero", "0 で割ろうとした");
            const a = st[st.length - 1]!;
            st[st.length - 1] = ins.op === Op.DIV ? floorDiv(a, b) : floorMod(a, b);
            pc++;
            break;
          }
          case Op.EQ: {
            this.need(2);
            const b = st.pop()!;
            st[st.length - 1] = st[st.length - 1] === b ? 1n : 0n;
            pc++;
            break;
          }
          case Op.LT: {
            this.need(2);
            const b = st.pop()!;
            st[st.length - 1] = st[st.length - 1]! < b ? 1n : 0n;
            pc++;
            break;
          }
          case Op.IF:
          case Op.WHILE:
            this.need(1);
            pc = st.pop()! !== 0n ? pc + 1 : ins.target;
            break;
          case Op.END:
            pc = ins.target >= 0 ? ins.target : pc + 1;
            break;
          case Op.SWAP: {
            this.need(2);
            const t = st.length - 1;
            const x = st[t]!;
            st[t] = st[t - 1]!;
            st[t - 1] = x;
            pc++;
            break;
          }
          case Op.ROT: {
            this.need(3);
            st.push(st.splice(st.length - 3, 1)[0]!);
            pc++;
            break;
          }
          case Op.ROLL: {
            this.need(1);
            const k = this.index(st.pop()!);
            this.need(k + 1);
            if (k > 0) st.push(st.splice(st.length - 1 - k, 1)[0]!);
            pc++;
            break;
          }
          case Op.OUTNUM:
            this.need(1);
            this.emit(st.pop()!.toString());
            pc++;
            break;
          case Op.OUTCHR: {
            this.need(1);
            const c = st.pop()!;
            if (c < 0n || c > 0x10ffffn || (c >= 0xd800n && c <= 0xdfffn)) {
              throw new Lang2027Error("InvalidCodePoint", `${c} は Unicode のスカラー値でない`);
            }
            this.emit(String.fromCodePoint(Number(c)));
            pc++;
            break;
          }
          case Op.DROP:
            this.need(1);
            st.pop();
            pc++;
            break;
        }
      }
      this.status = "halted";
      return this.status;
    } catch (e) {
      if (!(e instanceof Lang2027Error)) throw e;
      // エラーを起こした命令は実行し終えていないので、数えない。
      if (e.kind !== "StepLimit") executed--;
      const ins = code[pc];
      this.error =
        e.position === undefined && ins !== undefined
          ? new Lang2027Error(e.kind, e.message, ins.start, pc)
          : e;
      this.status = "error";
      return this.status;
    } finally {
      this.pc = pc;
      this.steps += executed;
    }
  }

  private need(k: number): void {
    if (this.stack.length < k) {
      throw new Lang2027Error("StackUnderflow", `スタックに ${k} 個の値が要るが ${this.stack.length} 個しかない`);
    }
  }

  private room(k: number): void {
    if (this.stack.length + k > this.limits.maxStackDepth) {
      throw new Lang2027Error("StackLimit", `スタックの深さが上限 ${this.limits.maxStackDepth} を超える`);
    }
  }

  private index(v: bigint): number {
    if (v < 0n) throw new Lang2027Error("NegativeIndex", `深さに負の値 ${v} を指定した`);
    // 深さがスタックより大きければ、そのあとの need() が StackUnderflow にする。
    return v > BigInt(this.stack.length) ? this.stack.length : Number(v);
  }

  private checked(v: bigint): bigint {
    if (v >= this.intBound || v <= -this.intBound) {
      throw new Lang2027Error("IntegerLimit", `整数の大きさが上限 2^${this.limits.maxIntegerBits} を超える`);
    }
    return v;
  }

  private emit(s: string): void {
    if (this.out.length + s.length > this.limits.maxOutputLength) {
      throw new Lang2027Error("OutputLimit", `出力の長さが上限 ${this.limits.maxOutputLength} を超える`);
    }
    this.out += s;
    this.onOutput?.(s);
  }

  private readNumber(): bigint {
    const input = this.input;
    let p = this.inputPos;
    while (p < input.length && WHITESPACE.has(input[p]!)) p++;
    let negative = false;
    if (p < input.length && (input[p] === 0x2b /* + */ || input[p] === 0x2d) /* - */) {
      negative = input[p] === 0x2d;
      p++;
    }
    const digitsStart = p;
    while (p < input.length && input[p]! >= 0x30 && input[p]! <= 0x39) p++;
    if (p === digitsStart) {
      this.inputPos = p;
      throw new Lang2027Error(
        "InvalidNumberInput",
        digitsStart >= input.length ? "INNUM: 入力が尽きている" : "INNUM: 入力が十進整数で始まっていない",
      );
    }
    const digits = String.fromCodePoint(...input.slice(digitsStart, p));
    this.inputPos = p;
    const v = BigInt(digits);
    return this.checked(negative ? -v : v);
  }
}

/** |v| の 2 進表記の桁数。0 なら 0。 */
export function bitLength(v: bigint): number {
  if (v < 0n) v = -v;
  if (v === 0n) return 0;
  const hex = v.toString(16);
  return (hex.length - 1) * 4 + (32 - Math.clz32(parseInt(hex[0]!, 16)));
}

export interface RunResult {
  status: "halted" | "error";
  output: string;
  stack: bigint[];
  steps: number;
  error: Lang2027Error | undefined;
  /** エラーの種類。正常に停止したなら undefined。 */
  errorKind: ErrorKind | undefined;
}

export interface RunOptions extends MachineOptions {}

/** プログラムを最後まで同期的に実行する。構文エラーもエラーの結果として返す。 */
export function run(source: string | Program, options: RunOptions = {}): RunResult {
  let machine: Machine;
  try {
    machine = new Machine(source, options);
  } catch (e) {
    if (!(e instanceof Lang2027Error)) throw e;
    return { status: "error", output: "", stack: [], steps: 0, error: e, errorKind: e.kind };
  }
  machine.run();
  return resultOf(machine);
}

export function resultOf(machine: Machine): RunResult {
  if (!machine.done) throw new Error("まだ停止していない");
  return {
    status: machine.status as "halted" | "error",
    output: machine.output,
    stack: [...machine.stack],
    steps: machine.steps,
    error: machine.error,
    errorKind: machine.error?.kind,
  };
}
