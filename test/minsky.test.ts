import { test } from "node:test";
import assert from "node:assert/strict";
import { run } from "../src/index.ts";
import { ADDITION, MULTIPLICATION, compileMinsky, simulateMinsky, type MinskyInstruction, type MinskyMachine } from "../tools/minsky.ts";

function compiled(m: MinskyMachine, init: number[]) {
  const r = run(compileMinsky(m, init), { limits: { maxSteps: 50_000_000 } });
  assert.equal(r.status, "halted", r.error?.message);
  return r.output.split(" ").map(BigInt);
}

test("足し算の機械", () => {
  for (const [a, b] of [[0, 0], [3, 4], [10, 0], [0, 7]]) {
    assert.deepEqual(compiled(ADDITION, [a!, b!]), [BigInt(a! + b!), 0n]);
  }
});

test("掛け算の機械", () => {
  for (const [a, b] of [[0, 5], [6, 7], [5, 0], [12, 11]]) {
    assert.deepEqual(compiled(MULTIPLICATION, [a!, b!, 0, 0]), [0n, BigInt(b!), BigInt(a! * b!), 0n]);
  }
});

test("でたらめな機械でも、直接動かした結果と一致する", () => {
  // 線形合同法で決定的に作る
  let seed = 2027;
  const rand = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed % n;
  };
  let checked = 0;
  for (let trial = 0; trial < 2000; trial++) {
    const k = 1 + rand(3);
    const n = 1 + rand(6);
    const program: MinskyInstruction[] = Array.from({ length: n }, () => {
      const kind = rand(5);
      if (kind === 0) return { op: "halt" };
      if (kind <= 2) return { op: "inc", reg: rand(k), next: rand(n + 1) };
      return { op: "decjz", reg: rand(k), next: rand(n + 1), zero: rand(n + 1) };
    });
    const m: MinskyMachine = { registers: k, program };
    const init = Array.from({ length: k }, () => rand(4));
    const expected = simulateMinsky(m, init, 2000);
    // 2000 歩で止まらない機械は比べない
    if (expected === undefined) continue;
    const r = run(compileMinsky(m, init), { limits: { maxSteps: 5_000_000 } });
    assert.equal(r.status, "halted", JSON.stringify(m));
    assert.deepEqual(r.output.split(" ").map(BigInt), expected, JSON.stringify({ m, init }));
    checked++;
  }
  assert.ok(checked >= 300, `${checked}`);
});
