/**
 * ミンスキー機械（カウンタ機械）を 2027 に翻訳する。チューリング完全性の証明に使う構成である（docs/proofs.md）。
 *
 * k 本のカウンタ r0 … r(k-1) と命令の列からなり、命令は次の 3 種類である。
 *   inc r, j         : r を 1 増やし、命令 j へ
 *   decjz r, j, z    : r が 0 でなければ 1 減らして命令 j へ、0 なら命令 z へ
 *   halt             : 停止する
 * 命令の番号は 0 から数え、範囲外の番号へ飛ぶと停止する。
 * k = 2 でもチューリング完全である（Minsky 1967）。
 *
 * 翻訳の方針: スタックを [r0 … r(k-1) s] とし、s は「次に実行する命令の番号 + 1」（0 なら停止）を表す。
 *
 *   PUSH r0 … PUSH r(k-1) PUSH 1
 *   DUP WHILE
 *     DUP 1 EQ IF DROP <命令 0 の本体> END
 *     DUP 2 EQ IF DROP <命令 1 の本体> END
 *     …
 *     DUP
 *   END
 *   DROP
 *   <カウンタを空白区切りで出力>
 *
 * 各本体はカウンタを書き換え、次の s を積む。
 */

import { assemble } from "../src/index.ts";

export type MinskyInstruction =
  | { op: "inc"; reg: number; next: number }
  | { op: "decjz"; reg: number; next: number; zero: number }
  | { op: "halt" };

export interface MinskyMachine {
  registers: number;
  program: MinskyInstruction[];
}

/** 深さ d の値を先頭へ持ってくる。 */
const raise = (d: number) => (d === 0 ? "" : `${d} ROLL`);
/** 先頭の値を深さ d へ沈める。d ROLL を d 回行うと、上の d+1 個の巡回が逆向きに 1 つ進む。 */
const bury = (d: number) => Array.from({ length: d }, () => `${d} ROLL`).join(" ");

/** 状態番号。命令 i は i + 1、範囲外（停止）は 0。 */
function stateOf(m: MinskyMachine, index: number): number {
  return index >= 0 && index < m.program.length ? index + 1 : 0;
}

/** 機械をアセンブリに翻訳する。initial は各カウンタの初期値。 */
export function minskyToAssembly(m: MinskyMachine, initial: readonly (number | bigint)[]): string {
  const k = m.registers;
  if (k < 1) throw new Error("カウンタは 1 本以上要る");
  if (initial.length !== k) throw new Error(`初期値が ${k} 個要る`);
  const lines: string[] = [];
  lines.push(`# ミンスキー機械（カウンタ ${k} 本、命令 ${m.program.length} 個）`);
  lines.push(initial.map((v) => String(v)).join(" ") + ` ${stateOf(m, 0)}`);
  lines.push("DUP WHILE");
  m.program.forEach((ins, i) => {
    let body: string;
    if (ins.op === "halt") {
      body = "0";
    } else {
      if (ins.reg < 0 || ins.reg >= k) throw new Error(`命令 ${i}: カウンタ ${ins.reg} はない`);
      const d = k - 1 - ins.reg; // カウンタの深さ（s を DROP した後）
      if (ins.op === "inc") {
        body = [raise(d), "1 ADD", bury(d), String(stateOf(m, ins.next))].filter(Boolean).join(" ");
      } else {
        const j = stateOf(m, ins.next);
        const z = stateOf(m, ins.zero);
        body = [
          raise(d),
          "DUP 0 EQ 0 EQ", //          … c nz    （nz = [c ≠ 0]）
          "SWAP OVER SUB SWAP", //     … c-nz nz
          `${j - z} MUL ${z} ADD`, //  … c' s'   （s' = z + nz·(j − z)）
          "SWAP", //                   … s' c'
          bury(d + 1), //              c' を元の深さへ戻す
        ]
          .filter(Boolean)
          .join(" ");
      }
    }
    lines.push(`  DUP ${i + 1} EQ IF DROP ${body} END   # ${i}: ${describe(ins)}`);
  });
  lines.push("  DUP");
  lines.push("END");
  lines.push("DROP");
  // r0 から順に出力する。残りが k-r 本のとき r は一番下（深さ k-r-1）にある。
  for (let r = 0; r < k; r++) {
    lines.push(`${raise(k - r - 1)} OUTNUM${r < k - 1 ? " ' ' OUTCHR" : ""}`.trim());
  }
  return lines.join("\n") + "\n";
}

export function compileMinsky(m: MinskyMachine, initial: readonly (number | bigint)[]): string {
  return assemble(minskyToAssembly(m, initial));
}

function describe(ins: MinskyInstruction): string {
  switch (ins.op) {
    case "inc":
      return `inc r${ins.reg}, ${ins.next}`;
    case "decjz":
      return `decjz r${ins.reg}, ${ins.next}, ${ins.zero}`;
    case "halt":
      return "halt";
  }
}

/** ミンスキー機械をそのまま動かす（翻訳の検算用）。maxSteps 以内に停止しなければ undefined。 */
export function simulateMinsky(
  m: MinskyMachine,
  initial: readonly (number | bigint)[],
  maxSteps: number,
): bigint[] | undefined {
  const regs = initial.map((v) => BigInt(v));
  let pc = 0;
  for (let step = 0; step < maxSteps; step++) {
    const ins = m.program[pc];
    if (ins === undefined || ins.op === "halt") return regs;
    if (ins.op === "inc") {
      regs[ins.reg]!++;
      pc = ins.next;
    } else if (regs[ins.reg]! > 0n) {
      regs[ins.reg]!--;
      pc = ins.next;
    } else {
      pc = ins.zero;
    }
  }
  return m.program[pc] === undefined || m.program[pc]!.op === "halt" ? regs : undefined;
}

/** 例: r0 ← r0 + r1 */
export const ADDITION: MinskyMachine = {
  registers: 2,
  program: [
    { op: "decjz", reg: 1, next: 1, zero: 2 },
    { op: "inc", reg: 0, next: 0 },
    { op: "halt" },
  ],
};

/** 例: r2 ← r0 × r1（r3 を作業用に使い、r1 は保つ。r0 は 0 になる） */
export const MULTIPLICATION: MinskyMachine = {
  registers: 4,
  program: [
    { op: "decjz", reg: 0, next: 1, zero: 7 }, // 0: r0 が尽きたら終わり
    { op: "decjz", reg: 1, next: 2, zero: 4 }, // 1: r1 を r2 と r3 へ移す
    { op: "inc", reg: 2, next: 3 }, //            2
    { op: "inc", reg: 3, next: 1 }, //            3
    { op: "decjz", reg: 3, next: 5, zero: 0 }, // 4: r3 を r1 へ戻す
    { op: "inc", reg: 1, next: 4 }, //            5
    { op: "halt" }, //                            6（使わない）
    { op: "halt" }, //                            7
  ],
};

if (import.meta.url === `file://${process.argv[1]}`) {
  // node tools/minsky.ts で、掛け算の機械を翻訳したアセンブリを出す。
  process.stdout.write(minskyToAssembly(MULTIPLICATION, [6, 7, 0, 0]));
}
