import { test } from "node:test";
import assert from "node:assert/strict";
import { Machine, assemble, parse } from "../src/index.ts";
import { provesNoExit } from "../tools/abstract.ts";
import { bodiesOfLength } from "../tools/search-core.ts";

const compile = (src: string) => parse(src).instructions.map((i) => ({ op: i.op, value: i.value, target: i.target }));

test("抜けないと示せる例", () => {
  // 条件は -1, 1, 2, … と変わる。区間 [-1, ∞) は 0 を含むが、どれも 0 でないことは別の印で覚えている
  assert.equal(provesNoExit(compile(assemble("WHILE INCHR DEPTH END")), [-1n], true), true);
  // 深い位置の PICK（いちばん下の -1 を毎回写す）
  assert.equal(provesNoExit(compile(assemble("WHILE DEPTH DUP PICK END")), [-1n, -1n], true), true);
  // いちばん下が 0 なら、いつか 0 を写して抜けるかもしれない
  assert.equal(provesNoExit(compile(assemble("WHILE DEPTH DUP PICK END")), [0n, 1n], true), false);
  assert.equal(provesNoExit(compile(assemble("WHILE 1 ADD DUP END")), [1n, 1n], true), true);
  assert.equal(provesNoExit(compile(assemble("WHILE DUP DUP MUL END")), [3n, 1n], true), true);
  assert.equal(provesNoExit(compile(assemble("WHILE 1 SUB DUP END")), [5n, 1n], true), false);
});

/**
 * 健全性の確認: 長さ 9 以下の全ての本体と、いくつかの初期スタックについて、
 * 「抜けない」と判定したループを実際に回し、抜けないことを確かめる。
 */
test("「抜けない」と判定したループは、実際に回しても抜けない", () => {
  const stacks: bigint[][] = [[-1n], [1n], [0n, 1n], [2n, 3n], [-1n, -1n], [0n, 1n, 2n, 3n], [5n, -2n, 1n]];
  let proved = 0;
  for (let len = 0; len <= 9; len++) {
    for (const body of bodiesOfLength(len, () => true)) {
      const src = "702" + body + "707";
      const code = compile(src);
      for (const st of stacks) {
        if (!provesNoExit(code, st, true)) continue;
        proved++;
        // 同じスタックから実際に回す（スタックを積んでから、ループの命令列を実行する）
        const m = new Machine(src, { limits: { maxSteps: 20_000, maxStackDepth: 100_000, maxIntegerBits: 4096 } });
        m.stack.push(...st);
        m.run();
        assert.notEqual(m.status, "halted", `${src} [${st.join(" ")}] は抜けた`);
      }
    }
  }
  assert.ok(proved > 1000, `${proved}`);
});

test("区間の演算は具体的な値の結果を含む", async () => {
  const { intervalOps: o } = await import("../tools/abstract.ts");
  const { floorDiv, floorMod } = await import("../src/index.ts");
  const has = (iv: { lo: bigint | null; hi: bigint | null; nz: boolean }, v: bigint) =>
    (iv.lo === null || iv.lo <= v) && (iv.hi === null || v <= iv.hi) && !(iv.nz && v === 0n);
  const ranges: Array<[bigint | null, bigint | null]> = [];
  for (const lo of [null, -4n, -1n, 0n, 1n, 3n]) for (const hi of [-3n, -1n, 0n, 2n, 5n, null]) if (lo === null || hi === null || lo <= hi) ranges.push([lo, hi]);
  const sample = (r: [bigint | null, bigint | null]) => {
    const lo = r[0] ?? -9n, hi = r[1] ?? 9n;
    const out: bigint[] = [];
    for (let v = lo; v <= hi; v++) out.push(v);
    return out;
  };
  for (const ra of ranges) for (const rb of ranges) {
    const a = o.mk(ra[0], ra[1]);
    const b = o.mk(rb[0], rb[1]);
    const ops: Array<[string, (x: bigint, y: bigint) => bigint | undefined]> = [
      ["div", (x, y) => (y === 0n ? undefined : floorDiv(x, y))],
      ["mod", (x, y) => (y === 0n ? undefined : floorMod(x, y))],
      ["mul", (x, y) => x * y],
      ["add", (x, y) => x + y],
    ];
    for (const [name, f] of ops) {
      const r = name === "div" ? o.divResult(a, b) : name === "mod" ? o.modResult(b, a) : name === "mul" ? o.mulIv(a, b) : o.addIv(a, b);
      for (const x of sample(ra)) for (const y of sample(rb)) {
        const v = f(x, y);
        if (v !== undefined) assert.ok(has(r, v), `${name} ${ra} ${rb}: ${x},${y} -> ${v} not in ${r.lo}..${r.hi}`);
      }
    }
  }
});
