import { test } from "node:test";
import assert from "node:assert/strict";
import { OPS, Op, OP_INFO, TRIE, buildTrie, tritOf, type TrieNode } from "../src/index.ts";

/** 有理数 Σ 3^-|c| を分子/分母で厳密に計算する。 */
function kraftSum(codes: string[]): { num: bigint; den: bigint } {
  const L = Math.max(...codes.map((c) => c.length));
  const den = 3n ** BigInt(L);
  let num = 0n;
  for (const c of codes) num += 3n ** BigInt(L - c.length);
  return { num, den };
}

test("命令は 23 個で、符号はすべて 0, 2, 7 だけからなる", () => {
  assert.equal(OPS.length, 23);
  for (const o of OPS) assert.match(o.code, /^[027]+$/);
  assert.equal(new Set(OPS.map((o) => o.code)).size, 23);
  assert.equal(new Set(OPS.map((o) => o.mnemonic)).size, 23);
});

test("語頭符号である: どの符号も他の符号の接頭辞でない", () => {
  for (const a of OPS) {
    for (const b of OPS) {
      if (a !== b) assert.ok(!b.code.startsWith(a.code), `${a.code} は ${b.code} の接頭辞`);
    }
  }
});

test("クラフトの不等式を等号で満たす（Σ 3^-|c| = 1）", () => {
  const { num, den } = kraftSum(OPS.map((o) => o.code));
  assert.equal(num, den);
});

test("三分木は完全で、葉の数が命令の数に等しい", () => {
  let leaves = 0;
  let internal = 0;
  const walk = (n: TrieNode) => {
    if (n.op !== undefined) {
      leaves++;
      assert.ok(n.children.every((c) => c === undefined));
      return;
    }
    internal++;
    for (const c of n.children) {
      assert.ok(c !== undefined, "内部節の子が欠けている");
      walk(c);
    }
  };
  walk(TRIE);
  assert.equal(leaves, OPS.length);
  // 完全な三分木では 葉 = 2·内部節 + 1
  assert.equal(leaves, 2 * internal + 1);
});

test("符号の長さの分布: 2 文字が 2 個、3 文字が 21 個", () => {
  const counts = new Map<number, number>();
  for (const o of OPS) counts.set(o.code.length, (counts.get(o.code.length) ?? 0) + 1);
  assert.deepEqual([...counts.entries()].sort(), [
    [2, 2],
    [3, 21],
  ]);
});

test("1 文字目が群を表す", () => {
  for (const o of OPS) {
    const expected = { source: "0", binary: "2", "sink-control": "7" }[o.group];
    assert.equal(o.code[0], expected, o.mnemonic);
  }
});

test("鏡像の対応: 0 群と 7 群は 2 文字目以降が同じ位置に対になる命令を置く", () => {
  const pairs: Array<[string, string]> = [
    ["DUP", "SWAP"],
    ["OVER", "ROT"],
    ["PICK", "ROLL"],
    ["INNUM", "OUTNUM"],
    ["INCHR", "OUTCHR"],
    ["DEPTH", "DROP"],
  ];
  const code = (m: string) => OPS.find((o) => o.mnemonic === m)!.code;
  for (const [a, b] of pairs) {
    assert.equal(code(a)[0], "0");
    assert.equal(code(b)[0], "7");
    assert.equal(code(a).slice(1), code(b).slice(1), `${a} と ${b}`);
  }
});

test("OP_INFO は命令番号で引ける", () => {
  for (const o of OPS) assert.equal(OP_INFO[o.op], o);
  assert.equal(OP_INFO[Op.PUSH]!.code, "00");
  assert.equal(OP_INFO[Op.ADD]!.code, "20");
});

test("tritOf", () => {
  assert.deepEqual(["0", "2", "7", "1", "a", ""].map(tritOf), [0, 1, 2, -1, -1, -1]);
});

test("buildTrie は語頭符号でない表を拒む", () => {
  const bad = [
    { ...OPS[0]!, code: "0" },
    { ...OPS[1]!, code: "02" },
  ];
  assert.throws(() => buildTrie(bad));
  assert.throws(() => buildTrie([{ ...OPS[0]!, code: "02" }, { ...OPS[1]!, code: "02" }]));
});
