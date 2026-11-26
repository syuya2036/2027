import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { assemble, run } from "../src/index.ts";

const dir = new URL("../examples/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), "utf8");

function runExample(name: string, input = "") {
  const r = run(read(`${name}.2027`), { input });
  assert.equal(r.status, "halted", r.error?.message);
  return r.output;
}

test(".2027 は .asm をアセンブルしたものと一致する", () => {
  const names = readdirSync(dir).filter((f) => f.endsWith(".asm"));
  assert.ok(names.length >= 10);
  for (const name of names) {
    const code = read(name.replace(/\.asm$/, ".2027"));
    assert.equal(code, assemble(read(name)), name);
    assert.match(code, /^[027]*$/, name);
  }
});

test("2027", () => {
  assert.equal(read("2027.2027"), "0022222022007770");
  assert.equal(runExample("2027"), "2027");
});

test("hello", () => assert.equal(runExample("hello"), "Hello, world!\n"));
test("cat", () => assert.equal(runExample("cat", "日本語\nand 😀"), "日本語\nand 😀"));
test("reverse", () => assert.equal(runExample("reverse", "stressed"), "desserts"));
test("factorial", () => {
  assert.equal(runExample("factorial", "0"), "1\n");
  assert.equal(runExample("factorial", "20"), "2432902008176640000\n");
  let f = 1n;
  for (let i = 1n; i <= 100n; i++) f *= i;
  assert.equal(runExample("factorial", "100"), `${f}\n`);
});
test("fibonacci", () => assert.equal(runExample("fibonacci", "10"), "0\n1\n1\n2\n3\n5\n8\n13\n21\n34\n"));
test("fizzbuzz", () => {
  const expected = Array.from({ length: 100 }, (_, k) => {
    const i = k + 1;
    return i % 15 === 0 ? "FizzBuzz" : i % 3 === 0 ? "Fizz" : i % 5 === 0 ? "Buzz" : String(i);
  });
  assert.equal(runExample("fizzbuzz"), expected.join("\n") + "\n");
});
test("primes", () => {
  const ps = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
  assert.equal(runExample("primes", "100"), ps.join("\n") + "\n");
  assert.equal(runExample("primes", "1"), "");
});
test("gcd", () => {
  assert.equal(runExample("gcd", "1071 462"), "21\n");
  assert.equal(runExample("gcd", "17 5"), "1\n");
});
test("sum", () => assert.equal(runExample("sum", "5\n1 2 3 4 -5"), "5\n"));
test("collatz", () => assert.equal(runExample("collatz", "6"), "6 3 10 5 16 8 4 2 1\n"));
test("power", () => assert.equal(runExample("power"), `${2n ** 256n}\n`));
