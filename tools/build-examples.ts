/**
 * examples/*.asm を 2027 のソースに変換して examples/*.2027 に書く。
 * .2027 には末尾の改行を付けない（改行はプログラムに使えない文字なので）。
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { assemble } from "../src/index.ts";

const dir = new URL("../examples/", import.meta.url).pathname;
for (const name of readdirSync(dir).filter((f) => f.endsWith(".asm")).sort()) {
  const code = assemble(readFileSync(join(dir, name), "utf8"));
  const out = name.replace(/\.asm$/, ".2027");
  writeFileSync(join(dir, out), code);
  console.log(`${out.padEnd(18)} ${String(code.length).padStart(5)} 文字`);
}
