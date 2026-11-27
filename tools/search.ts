/**
 * 目標の文字列を出力して正常に停止する最短のプログラムを探す。
 *
 *   node tools/search.ts [--target 2027] [--max 16] [--input TEXT] [--no-input] [--json FILE]
 *
 * 見つけた解は全て、探索とは別に書いた参照処理系（src/）で実行し直して確かめる。
 */
import { writeFileSync } from "node:fs";
import { disassemble, run } from "../src/index.ts";
import { search } from "./search-core.ts";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const target = arg("--target") ?? "2027";
const maxLength = Number(arg("--max") ?? "16");
const input = arg("--input") ?? "";
const noInput = process.argv.includes("--no-input");
const forbid = (arg("--forbid") ?? "").split(",").filter(Boolean);
const noLoops = process.argv.includes("--no-loops");
const loopStepLimit = arg("--loop-steps") === undefined ? undefined : Number(arg("--loop-steps"));
const maxLoopBody = arg("--max-loop-body") === undefined ? undefined : Number(arg("--max-loop-body"));
const json = arg("--json");

console.log(`目標 ${JSON.stringify(target)}、長さ ${maxLength} 以下、入力 ${JSON.stringify(input)}${noInput ? "、入力命令なし" : ""}${forbid.length ? `、使わない命令 ${forbid.join(" ")}` : ""}${noLoops ? "、ループなし" : maxLoopBody !== undefined ? `、ループの本体は ${maxLoopBody} 文字以下` : ""}`);
const result = search({ target, maxLength, input, noInput, forbid, noLoops, maxLoopBody, loopStepLimit, onProgress: (m) => console.log("  " + m) });

console.log(`\n状態の数（費用ごと）: ${result.statesByCost.join(" ")}`);
console.log(`状態の総数: ${result.statesByCost.reduce((a, b) => a + b, 0)}`);
console.log(`評価したループ: ${JSON.stringify(result.loops)}、上限から除いたループ: ${result.loopsSkipped}`);
console.log(`経過: ${(result.elapsedMs / 1000).toFixed(1)} 秒`);

// 命令やループを制限したときは、結論もその範囲のものである。
const scope = noLoops ? "ループを使わない範囲で、" : maxLoopBody !== undefined ? `ループの本体が ${maxLoopBody} 文字以下の範囲で、` : "";

if (result.unresolved.length > 0) {
  console.log(`\n未解決のループ ${result.unresolved.length} 個:`);
  for (const u of result.unresolved.slice(0, 20)) console.log(`  ${u.prefix} + ${u.loop}  stack=[${u.stack}] out=${JSON.stringify(u.out)}  これを通る解は ${u.lowerBound} 文字以上`);
}

if (result.shortest === undefined) {
  console.log(`\n${scope}長さ ${maxLength} 以下の解はない${result.complete ? "（証明済み）" : "（未解決のループがあるので確定しない）"}`);
} else {
  console.log(`\n${scope}最短の長さ: ${result.shortest}${result.complete ? "（これより短い解はなく、この長さの解は以下で全て）" : "（未解決のループがあるので確定しない）"}`);
  console.log(`最短の解: ${result.solutions.length} 個`);
  for (const p of result.solutions) {
    const r = run(p, { input });
    const ok = r.status === "halted" && r.output === target;
    console.log(`  ${p}  ${ok ? "OK" : "NG"}  ${disassemble(p).split("\n").map((l) => l.trim()).join(" ")}`);
    if (!ok) process.exitCode = 1;
  }
}

if (json !== undefined) {
  writeFileSync(json, JSON.stringify(result, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");
}
