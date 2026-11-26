import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { encodeLiteral } from "../src/index.ts";

/** 処理系に 2027 を出力するための細工がないことを確かめる。 */
test("処理系のコードに 2027 という値もその符号も出てこない", () => {
  const dir = new URL("../src/", import.meta.url);
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
    const code = readFileSync(new URL(name, dir), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "") // ブロックコメント
      .replace(/\/\/.*$/gm, ""); // 行コメント
    // 識別子の一部（Lang2027Error など）は除き、数としての 2027 を探す
    assert.doesNotMatch(code, /(?<![\w-])2027n?(?!\w)/, name);
    assert.ok(!code.includes(encodeLiteral(2027)), name);
    assert.ok(!code.includes((2027).toString(2)), name);
    assert.ok(!code.includes("0x7eb") && !code.includes("0x7EB"), name);
  }
});
