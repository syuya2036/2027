import { test } from "node:test";
import assert from "node:assert/strict";
import { AssemblyError, assemble, disassemble, run } from "../src/index.ts";

test("整数・文字・文字列のリテラル", () => {
  assert.equal(assemble("2027 OUTNUM"), "0022222022007770");
  assert.equal(assemble("PUSH 2027 outnum"), "0022222022007770");
  assert.equal(assemble("'A'"), assemble("65"));
  assert.equal(assemble("'\\n'"), assemble("10"));
  assert.equal(assemble("' '"), assemble("32"));
  assert.equal(run(assemble('"Hi\\n"')).output, "Hi\n");
  assert.deepEqual(run(assemble("-5")).stack, [-5n]);
});

test("コメントと空白", () => {
  assert.equal(assemble("# comment\n  1   2 # x\nADD\n"), assemble("1 2 ADD"));
});

test("エラー", () => {
  assert.throws(() => assemble("FOO"), AssemblyError);
  assert.throws(() => assemble("PUSH"), AssemblyError);
  assert.throws(() => assemble("PUSH ADD"), AssemblyError);
  assert.throws(() => assemble("'ab'"), AssemblyError);
  assert.throws(() => assemble("'\\q'"), AssemblyError);
  try {
    assemble("1\n2\nBAD");
  } catch (e) {
    assert.ok(e instanceof AssemblyError);
    assert.equal(e.line, 3);
  }
});

test("逆アセンブルして再びアセンブルすると元に戻る", () => {
  const src = assemble("5 DUP WHILE DUP 2 MOD IF 'o' OUTCHR END 1 SUB DUP END DROP");
  const asm = disassemble(src);
  assert.match(asm, /^5\nDUP\nWHILE\n  DUP\n/);
  assert.equal(assemble(asm), src);
  assert.match(disassemble("0022222022007770", { showCode: true }), /2027 +# 0022222022007/);
});
