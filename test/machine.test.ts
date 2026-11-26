import { test } from "node:test";
import assert from "node:assert/strict";
import { Machine, assemble, floorDiv, floorMod, run, bitLength } from "../src/index.ts";

/** アセンブリを実行して、スタックと出力を返す。 */
function exec(asm: string, input = "") {
  return run(assemble(asm), { input });
}
function stack(asm: string, input = ""): bigint[] {
  const r = exec(asm, input);
  assert.equal(r.status, "halted", r.error?.message);
  return r.stack;
}
function errorOf(asm: string, input = "") {
  const r = exec(asm, input);
  assert.equal(r.status, "error");
  return r.errorKind;
}

test("スタック操作", () => {
  assert.deepEqual(stack("1 2 DUP"), [1n, 2n, 2n]);
  assert.deepEqual(stack("1 2 OVER"), [1n, 2n, 1n]);
  assert.deepEqual(stack("1 2 SWAP"), [2n, 1n]);
  assert.deepEqual(stack("1 2 3 ROT"), [2n, 3n, 1n]);
  assert.deepEqual(stack("1 2 DROP"), [1n]);
  assert.deepEqual(stack("10 11 12 13 0 PICK"), [10n, 11n, 12n, 13n, 13n]);
  assert.deepEqual(stack("10 11 12 13 3 PICK"), [10n, 11n, 12n, 13n, 10n]);
  assert.deepEqual(stack("10 11 12 13 0 ROLL"), [10n, 11n, 12n, 13n]);
  assert.deepEqual(stack("10 11 12 13 1 ROLL"), [10n, 11n, 13n, 12n]);
  assert.deepEqual(stack("10 11 12 13 3 ROLL"), [11n, 12n, 13n, 10n]);
  assert.deepEqual(stack("DEPTH 5 DEPTH"), [0n, 5n, 2n]);
});

test("PICK と ROLL は DUP, OVER, SWAP, ROT を一般化する", () => {
  assert.deepEqual(stack("1 2 3 0 PICK"), stack("1 2 3 DUP"));
  assert.deepEqual(stack("1 2 3 1 PICK"), stack("1 2 3 OVER"));
  assert.deepEqual(stack("1 2 3 1 ROLL"), stack("1 2 3 SWAP"));
  assert.deepEqual(stack("1 2 3 2 ROLL"), stack("1 2 3 ROT"));
});

test("四則演算と剰余（床除算）", () => {
  assert.deepEqual(stack("7 5 ADD 7 5 SUB 7 5 MUL"), [12n, 2n, 35n]);
  assert.deepEqual(stack("7 2 DIV 7 2 MOD"), [3n, 1n]);
  assert.deepEqual(stack("-7 2 DIV -7 2 MOD"), [-4n, 1n]);
  assert.deepEqual(stack("7 -2 DIV 7 -2 MOD"), [-4n, -1n]);
  assert.deepEqual(stack("-7 -2 DIV -7 -2 MOD"), [3n, -1n]);
  for (let a = -20n; a <= 20n; a++) {
    for (const b of [-7n, -3n, -1n, 1n, 2n, 5n]) {
      const q = floorDiv(a, b);
      const r = floorMod(a, b);
      assert.equal(b * q + r, a);
      if (b > 0n) assert.ok(r >= 0n && r < b);
      else assert.ok(r <= 0n && r > b);
      assert.equal(Number(q), Math.floor(Number(a) / Number(b)) + 0);
    }
  }
});

test("比較", () => {
  assert.deepEqual(stack("3 3 EQ 3 4 EQ 3 4 LT 4 3 LT 3 3 LT"), [1n, 0n, 1n, 0n, 0n]);
  assert.deepEqual(stack("-5 2 LT"), [1n]);
});

test("任意精度の整数", () => {
  const r = exec("1 200 DUP WHILE SWAP 3 MUL SWAP 1 SUB DUP END DROP OUTNUM");
  assert.equal(r.output, (3n ** 200n).toString());
});

test("IF: 0 なら飛ばす、0 でなければ実行する。条件は取り除かれる", () => {
  assert.deepEqual(stack("5 1 IF 6 END 7"), [5n, 6n, 7n]);
  assert.deepEqual(stack("5 0 IF 6 END 7"), [5n, 7n]);
  assert.deepEqual(stack("5 -3 IF 6 END"), [5n, 6n]);
  assert.deepEqual(stack("1 IF 0 IF 9 END 8 END"), [8n]);
});

test("WHILE: 条件を取り除き、0 になるまで回す", () => {
  assert.deepEqual(stack("0 WHILE 9 END"), []);
  assert.equal(exec("3 DUP WHILE DUP OUTNUM 1 SUB DUP END DROP").output, "321");
  // 入れ子
  assert.equal(
    exec("2 DUP WHILE 2 DUP WHILE '*' OUTCHR 1 SUB DUP END DROP 1 SUB DUP END DROP").output,
    "****",
  );
});

test("入出力", () => {
  assert.equal(exec("72 OUTCHR 105 OUTCHR 128512 OUTCHR").output, "Hi😀");
  assert.equal(exec("-42 OUTNUM 0 OUTNUM").output, "-420");
  assert.deepEqual(stack("INCHR INCHR INCHR", "a😀"), [97n, 128512n, -1n]);
  assert.deepEqual(stack("INNUM INNUM INNUM INCHR", "  12\n-3 +7x"), [12n, -3n, 7n, 120n]);
  assert.deepEqual(stack("INNUM", "123456789012345678901234567890"), [123456789012345678901234567890n]);
});

test("実行時エラー", () => {
  assert.equal(errorOf("DUP"), "StackUnderflow");
  assert.equal(errorOf("1 ADD"), "StackUnderflow");
  assert.equal(errorOf("1 2 ROT"), "StackUnderflow");
  assert.equal(errorOf("1 1 PICK"), "StackUnderflow");
  assert.equal(errorOf("1 5 ROLL"), "StackUnderflow");
  assert.equal(errorOf("1 -1 PICK"), "NegativeIndex");
  assert.equal(errorOf("1 -1 ROLL"), "NegativeIndex");
  assert.equal(errorOf("IF END"), "StackUnderflow");
  assert.equal(errorOf("1 0 DIV"), "DivisionByZero");
  assert.equal(errorOf("1 0 MOD"), "DivisionByZero");
  assert.equal(errorOf("-1 OUTCHR"), "InvalidCodePoint");
  assert.equal(errorOf("55296 OUTCHR"), "InvalidCodePoint");
  assert.equal(errorOf("1114112 OUTCHR"), "InvalidCodePoint");
  assert.equal(errorOf("INNUM"), "InvalidNumberInput");
  assert.equal(errorOf("INNUM", "abc"), "InvalidNumberInput");
  assert.equal(errorOf("INNUM", " - 3"), "InvalidNumberInput");
});

test("エラーの位置と、エラーまでの出力", () => {
  const src = assemble("1 OUTNUM DUP");
  const r = run(src);
  assert.equal(r.output, "1");
  assert.equal(r.errorKind, "StackUnderflow");
  assert.equal(r.error!.instruction, 2);
  assert.equal(r.error!.position, src.length - 3);
  assert.equal(r.steps, 2);
});

test("構文エラーは実行結果のエラーとして返る", () => {
  const r = run("0021");
  assert.equal(r.status, "error");
  assert.equal(r.errorKind, "InvalidCharacter");
});

test("資源の上限: 値を丸めず、エラーで止める", () => {
  const forever = assemble("1 WHILE 1 END");
  assert.equal(run(forever, { limits: { maxSteps: 1000 } }).errorKind, "StepLimit");
  assert.equal(run(forever, { limits: { maxSteps: 1000 } }).steps, 1000);
  const grow = assemble("1 WHILE 1 1 END");
  assert.equal(run(grow, { limits: { maxStackDepth: 100 } }).errorKind, "StackLimit");
  const square = assemble("2 1 WHILE DUP MUL 1 END");
  assert.equal(run(square, { limits: { maxIntegerBits: 1000 } }).errorKind, "IntegerLimit");
  assert.equal(run(assemble("1 1000 DUP WHILE SWAP 2 MUL SWAP 1 SUB DUP END"), { limits: { maxIntegerBits: 1000 } }).errorKind, "IntegerLimit");
  assert.equal(run(assemble("1 999 DUP WHILE SWAP 2 MUL SWAP 1 SUB DUP END"), { limits: { maxIntegerBits: 1000 } }).status, "halted");
  const shout = assemble("1 WHILE 65 OUTCHR 1 END");
  const r = run(shout, { limits: { maxOutputLength: 10 } });
  assert.equal(r.errorKind, "OutputLimit");
  assert.equal(r.output, "AAAAAAAAAA");
  assert.ok(r.error!.isLimit);
});

test("一時停止と再開", () => {
  const m = new Machine(assemble("10 DUP WHILE DUP OUTNUM 1 SUB DUP END DROP"));
  assert.equal(m.status, "ready");
  let rounds = 0;
  while (m.run(5) === "paused") rounds++;
  assert.equal(m.status, "halted");
  assert.equal(m.output, "10987654321");
  assert.ok(rounds > 5);
  const single = new Machine(assemble("1 2 ADD"));
  assert.equal(single.step(), "paused");
  assert.deepEqual(single.stack, [1n]);
  single.step();
  single.step();
  assert.equal(single.step(), "halted");
  assert.deepEqual(single.stack, [3n]);
});

test("onOutput は出力のたびに呼ばれる", () => {
  const chunks: string[] = [];
  run(assemble("1 OUTNUM 'x' OUTCHR 23 OUTNUM"), { onOutput: (s) => chunks.push(s) });
  assert.deepEqual(chunks, ["1", "x", "23"]);
});

test("空のプログラムはすぐに停止する", () => {
  const r = run("");
  assert.equal(r.status, "halted");
  assert.equal(r.steps, 0);
});

test("bitLength", () => {
  for (const [v, n] of [[0n, 0], [1n, 1], [-1n, 1], [2n, 2], [255n, 8], [256n, 9], [-(2n ** 100n), 101]] as const) {
    assert.equal(bitLength(v), n);
  }
});
