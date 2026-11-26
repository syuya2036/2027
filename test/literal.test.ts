import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeLiteral, encodeLiteral, literalLength } from "../src/index.ts";

test("小さな値の符号", () => {
  const table: Array<[number, string]> = [
    [0, "7"],
    [1, "07"],
    [2, "27"],
    [3, "007"],
    [4, "027"],
    [5, "207"],
    [6, "227"],
    [7, "0007"],
    [2027, "22222022007"],
  ];
  for (const [n, code] of table) {
    assert.equal(encodeLiteral(n), code);
    assert.deepEqual(decodeLiteral(code), { ok: true, value: BigInt(n), end: code.length });
  }
});

test("{0,2}^k 7 と 2^k-1 … 2^(k+1)-2 の値が一対一に対応する（k ≤ 12）", () => {
  for (let k = 0; k <= 12; k++) {
    const values = new Set<bigint>();
    for (let x = 0; x < 2 ** k; x++) {
      const w = x.toString(2).padStart(k, "0").replace(/1/g, "2").slice(0, k);
      const r = decodeLiteral((k === 0 ? "" : w) + "7");
      assert.ok(r.ok);
      values.add(r.value);
      assert.equal(encodeLiteral(r.value), (k === 0 ? "" : w) + "7");
    }
    assert.equal(values.size, 2 ** k);
    assert.equal(Math.min(...[...values].map(Number)), 2 ** k - 1);
    assert.equal(Math.max(...[...values].map(Number)), 2 ** (k + 1) - 2);
  }
});

test("往復: decode(encode(n)) = n、長さは ⌊log2(n+1)⌋ + 1", () => {
  for (let n = 0; n < 5000; n++) {
    const code = encodeLiteral(n);
    assert.equal(code.length, Math.floor(Math.log2(n + 1)) + 1);
    assert.equal(literalLength(n), code.length);
    const r = decodeLiteral(code);
    assert.ok(r.ok && r.value === BigInt(n));
  }
  const big = 3n ** 200n;
  const r = decodeLiteral(encodeLiteral(big));
  assert.ok(r.ok && r.value === big);
});

test("自己区切り: 連結しても区切りが一意に復元できる", () => {
  const values = [0n, 5n, 2027n, 1n, 123456789012345678901234567890n, 0n];
  const s = values.map(encodeLiteral).join("");
  let pos = 0;
  const got: bigint[] = [];
  while (pos < s.length) {
    const r = decodeLiteral(s, pos);
    assert.ok(r.ok);
    got.push(r.value);
    pos = r.end;
  }
  assert.deepEqual(got, values);
});

test("終端がない・使えない文字がある", () => {
  assert.deepEqual(decodeLiteral("0220"), { ok: false, reason: "incomplete" });
  assert.deepEqual(decodeLiteral(""), { ok: false, reason: "incomplete" });
  assert.deepEqual(decodeLiteral("02x7"), { ok: false, reason: "invalid", position: 2 });
});

test("負の数は符号化できない", () => {
  assert.throws(() => encodeLiteral(-1));
});
