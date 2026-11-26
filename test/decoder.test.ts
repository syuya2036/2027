import { test } from "node:test";
import assert from "node:assert/strict";
import { Lang2027Error, OPS, Op, parse, tokenize, validate } from "../src/index.ts";

function kind(source: string): string | undefined {
  return validate(source)?.kind;
}

test("各命令を単独で復号できる", () => {
  for (const o of OPS) {
    if (o.op === Op.PUSH || o.op === Op.IF || o.op === Op.WHILE || o.op === Op.END) continue;
    const p = parse(o.code);
    assert.equal(p.instructions.length, 1);
    assert.equal(p.instructions[0]!.op, o.op);
  }
});

test("区切りなしの列を一意に復号する", () => {
  // PUSH 3, PUSH 4, ADD, OUTNUM
  const p = parse("00007" + "00027" + "20" + "770");
  assert.deepEqual(
    p.instructions.map((i) => [i.op, i.value, i.start, i.end]),
    [
      [Op.PUSH, 3n, 0, 5],
      [Op.PUSH, 4n, 5, 10],
      [Op.ADD, 0n, 10, 12],
      [Op.OUTNUM, 0n, 12, 15],
    ],
  );
});

test("ブロックの飛び先", () => {
  // 0: PUSH1 1: WHILE 2: PUSH0 3: IF 4: END 5: PUSH0 6: END
  const p = parse("0007" + "702" + "007" + "700" + "707" + "007" + "707");
  const t = p.instructions.map((i) => i.target);
  assert.deepEqual(t, [-1, 7, -1, 5, -1, -1, 1]);
});

test("構文エラーの種類と位置", () => {
  assert.equal(kind("0021"), "InvalidCharacter");
  assert.equal(validate("0021")!.position, 3);
  assert.equal(kind("77 7"), "InvalidCharacter");
  assert.equal(kind("770\n"), "InvalidCharacter");
  assert.equal(kind("2"), "IncompleteInstruction");
  assert.equal(kind("22"), "IncompleteInstruction");
  assert.equal(kind("0020"), "IncompleteInstruction");
  assert.equal(kind("707"), "UnmatchedEnd");
  assert.equal(kind("0007702"), "UnclosedBlock");
  assert.equal(validate("0007702")!.position, 4);
  assert.equal(kind(""), undefined);
  assert.ok(validate("2") instanceof Lang2027Error);
  assert.ok(validate("2")!.isSyntaxError);
});

test("長さ 10 以下の全ての文字列について、復号の結果を連結すると元に戻る", () => {
  const symbols = ["0", "2", "7"];
  let strings = [""];
  for (let len = 1; len <= 10; len++) {
    strings = strings.flatMap((s) => symbols.map((c) => s + c));
    for (const s of strings) {
      try {
        const ins = tokenize(s);
        assert.equal(ins.map((i) => s.slice(i.start, i.end)).join(""), s);
      } catch (e) {
        // 完全な符号なので、失敗するのは最後の命令が途中で終わるときだけ
        assert.ok(e instanceof Lang2027Error && e.kind === "IncompleteInstruction", s);
      }
    }
  }
});
