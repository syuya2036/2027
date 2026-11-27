import { test } from "node:test";
import assert from "node:assert/strict";
import { assemble, parse } from "../src/index.ts";
import { execute, search } from "../tools/search-core.ts";
import { classify } from "../tools/bruteforce-core.ts";

function bruteForceShortest(target: string, max: number): { length: number | undefined; solutions: string[] } {
  let strings = [""];
  for (let len = 1; len <= max; len++) {
    strings = strings.flatMap((s) => ["0", "2", "7"].map((c) => s + c));
    const solutions = strings.filter((s) => classify(s, target) === "solution");
    if (solutions.length > 0) return { length: len, solutions: solutions.sort() };
  }
  return { length: undefined, solutions: [] };
}

test("2027 の最短は 16 文字で、解は 1 つだけ", () => {
  const r = search({ target: "2027", maxLength: 16 });
  assert.equal(r.shortest, 16);
  assert.deepEqual(r.solutions, ["0022222022007770"]);
  assert.equal(r.complete, true);
  assert.equal(r.unresolved.length, 0);
});

test("小さな目標では、探索と総当たりの結果が一致する", () => {
  for (const target of ["0", "-1", "1", "2", "3", "00", "-2", "4", "01", "2027"]) {
    const bf = bruteForceShortest(target, 10);
    const r = search({ target, maxLength: 10 });
    assert.equal(r.complete, true, target);
    assert.equal(r.shortest, bf.length, target);
    assert.deepEqual(r.solutions, bf.solutions, target);
  }
});

test("入力命令を使わない場合", () => {
  const r = search({ target: "-1", maxLength: 12, noInput: true });
  assert.ok(r.shortest! > 6);
  for (const s of r.solutions) assert.ok(!parse(s).instructions.some((i) => i.op === 4 || i.op === 5));
  const withInput = search({ target: "-1", maxLength: 12 });
  assert.deepEqual(withInput.solutions, [assemble("INCHR OUTNUM")]);
});

test("ループの停止しない判定", () => {
  const compile = (asm: string) => parse(assemble(asm)).instructions.map((i) => ({ op: i.op, value: i.value, target: i.target }));
  const st = (stack: bigint[]) => ({ stack, out: "", inPos: 0 });
  // 完全な繰り返し
  assert.equal(execute(compile("WHILE 1 END"), st([1n]), [], "x", 1000), "cycle");
  // スタックが伸び続ける（平行移動した繰り返し）
  assert.equal(execute(compile("WHILE 5 1 END"), st([1n]), [], "x", 1000), "translated");
  assert.equal(execute(compile("WHILE DUP DUP END"), st([7n, 1n]), [], "x", 1000), "translated");
  // 値が増え続けるものは、どちらの方法でも示せない
  assert.equal(execute(compile("WHILE 1 ADD DUP END"), st([1n, 1n]), [], "x", 1000), "unresolved");
  // 止まるもの
  assert.equal(execute(compile("WHILE 1 SUB DUP END"), st([5n, 1n]), [], "x", 1000), "exit");
  assert.equal(execute(compile("WHILE ADD END"), st([1n]), [], "x", 1000), "error");
  assert.equal(execute(compile("WHILE 9 OUTNUM 1 END"), st([1n]), [], "2027", 1000), "pruned");
});

test("命令を禁じて探せる", () => {
  const r = search({ target: "0", maxLength: 8, forbid: ["PUSH"] });
  assert.deepEqual(r.solutions, [assemble("DEPTH OUTNUM")]);
});
