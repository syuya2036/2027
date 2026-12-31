/**
 * 符号の性質を数値で確かめ、サンプルプログラムでの命令の頻度と比べる。
 *
 *   node tools/analyze.ts
 *
 * 1. クラフトの和（命令の符号、数値リテラル、PUSH n を含む全体）
 * 2. 長さ L の文字列のうち、命令の列としてちょうど区切れるものの数
 * 3. サンプル（examples/*.asm、2027 を除く）での命令の出現頻度と、
 *    その頻度に対する三進ハフマン符号の平均符号長との比較
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OPS, OP_INFO, Op, parse, tokenize, Lang2027Error } from "../src/index.ts";

// ---------- 1. クラフトの和 ----------
const L = Math.max(...OPS.map((o) => o.code.length));
const opsNum = OPS.reduce((acc, o) => acc + 3 ** (L - o.code.length), 0);
console.log("1. クラフトの和");
console.log(`   命令の符号:   Σ 3^-|c| = ${opsNum}/${3 ** L} = ${opsNum / 3 ** L}`);
// リテラル {0,2}^k 7 は長さ k+1 のものが 2^k 個ある: Σ 2^k 3^-(k+1) = (1/3)/(1-2/3) = 1
let lit = 0;
for (let k = 0; k < 200; k++) lit += 2 ** k / 3 ** (k + 1);
console.log(`   数値リテラル: Σ 2^k 3^-(k+1) = ${lit.toFixed(15)}（解析的には 1）`);
console.log(`   PUSH n を含む全体: 1/9·1 + (1 - 1/9) = 1`);

// ---------- 2. 区切れる文字列の数 ----------
console.log("\n2. 長さ L の文字列のうち、命令の列としてちょうど区切れるものの数 a(L) と 3^L");
// 母関数 C(x) = x^2 + 21x^3 + x^3/(1-2x) から a(L) = Σ_c a(L-|c|) を数える
const maxL = 16;
const cw: number[] = new Array(maxL + 1).fill(0); // 長さ ℓ の符号語の数
for (const o of OPS) if (o.op !== Op.PUSH) cw[o.code.length]!++;
for (let k = 0; 2 + k + 1 <= maxL; k++) cw[2 + k + 1]! += 2 ** k;
const a: number[] = [1];
for (let n = 1; n <= maxL; n++) {
  let s = 0;
  for (let l = 1; l <= n; l++) s += cw[l]! * a[n - l]!;
  a.push(s);
}
// 小さい L では実際に数えて確かめる
const counted: number[] = [1];
let strings = [""];
for (let n = 1; n <= 9; n++) {
  strings = strings.flatMap((s) => ["0", "2", "7"].map((c) => s + c));
  counted.push(
    strings.filter((s) => {
      try {
        tokenize(s);
        return true;
      } catch (e) {
        if (e instanceof Lang2027Error) return false;
        throw e;
      }
    }).length,
  );
}
for (let n = 1; n <= maxL; n++) {
  const check = n < counted.length ? (counted[n] === a[n] ? "（総当たりと一致）" : `（総当たり ${counted[n]} と不一致）`) : "";
  console.log(`   L=${String(n).padStart(2)}: a(L) = ${String(a[n]).padStart(9)}  3^L = ${String(3 ** n).padStart(9)}  比 ${(a[n]! / 3 ** n).toFixed(4)} ${check}`);
}

// ---------- 3. 頻度とハフマン符号 ----------
const dir = new URL("../examples/", import.meta.url).pathname;
const freq = new Map<number, number>();
let files = 0;
for (const name of readdirSync(dir).filter((f) => f.endsWith(".2027") && f !== "2027.2027")) {
  files++;
  for (const ins of parse(readFileSync(join(dir, name), "utf8")).instructions) {
    freq.set(ins.op, (freq.get(ins.op) ?? 0) + 1);
  }
}
const total = [...freq.values()].reduce((x, y) => x + y, 0);

/** 三進ハフマン符号の各記号の符号長。 */
function ternaryHuffman(weights: number[]): number[] {
  type T = { w: number; leaves: number[] };
  const nodes: T[] = weights.map((w, i) => ({ w, leaves: [i] }));
  // 葉の数が奇数になるように重み 0 の葉を足す（三分木が完全になる条件）
  while ((nodes.length - 1) % 2 !== 0) nodes.push({ w: 0, leaves: [] });
  const depth = new Array<number>(weights.length).fill(0);
  while (nodes.length > 1) {
    nodes.sort((x, y) => x.w - y.w);
    const take = nodes.splice(0, 3);
    for (const t of take) for (const leaf of t.leaves) depth[leaf]!++;
    nodes.push({ w: take.reduce((s, t) => s + t.w, 0), leaves: take.flatMap((t) => t.leaves) });
  }
  return depth;
}

const ops = OPS.map((o) => o.op);
const weights = ops.map((op) => freq.get(op) ?? 0);
const huff = ternaryHuffman(weights);
const ours = ops.map((op) => OP_INFO[op]!.code.length);
const avg = (lengths: number[]) => lengths.reduce((s, l, i) => s + l * weights[i]!, 0) / total;
const entropy = -weights.filter((w) => w > 0).reduce((s, w) => s + (w / total) * Math.log(w / total), 0) / Math.log(3);

console.log(`\n3. サンプル ${files} 本（2027 を除く）の命令 ${total} 個の頻度`);
console.log("   命令     回数   割合   この言語の符号長  ハフマン符号長");
const order = ops.map((op, i) => i).sort((i, j) => weights[j]! - weights[i]!);
for (const i of order) {
  const info = OP_INFO[ops[i]!]!;
  console.log(
    `   ${info.mnemonic.padEnd(7)} ${String(weights[i]).padStart(5)}  ${((100 * weights[i]!) / total).toFixed(1).padStart(5)}%  ${String(ours[i]).padStart(8)}          ${String(huff[i]).padStart(4)}`,
  );
}
console.log(`\n   平均符号長（PUSH の後のリテラルは除く）`);
console.log(`     この言語:            ${avg(ours).toFixed(4)} 文字/命令`);
console.log(`     三進ハフマン符号:    ${avg(huff).toFixed(4)} 文字/命令（この頻度に対する最適な語頭符号）`);
console.log(`     エントロピー H/log 3: ${entropy.toFixed(4)} 文字/命令（下限）`);
console.log(`     この言語のハフマン符号に対する比: ${(avg(ours) / avg(huff)).toFixed(4)}`);
