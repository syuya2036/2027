#!/usr/bin/env node
/**
 * コマンドラインから処理系を使う。
 *
 *   node bin/2027.ts run examples/hello.2027 [--input TEXT | --input-file FILE|-] [--max-steps N]
 *   node bin/2027.ts run -e 0022222022007770
 *   node bin/2027.ts asm examples/hello.asm      アセンブリを 2027 に変換する
 *   node bin/2027.ts disasm examples/hello.2027  2027 をアセンブリに変換する
 *   node bin/2027.ts encode 2027                 PUSH 2027 の符号を出す
 *
 * ファイルの末尾の改行 1 つはエディタが付けるものとみなし、読み込むときに取り除く。
 * 改行はプログラムの一部ではない。
 */

import { readFileSync } from "node:fs";
import { assemble, disassemble, encodeLiteral, Lang2027Error, OP_INFO, Op, run } from "../src/index.ts";

function usage(): never {
  console.error(
    [
      "使い方:",
      "  2027 run <file | -e CODE> [--input TEXT | --input-file FILE|-] [--max-steps N]",
      "  2027 asm <file.asm>",
      "  2027 disasm <file.2027 | -e CODE>",
      "  2027 encode <n>",
    ].join("\n"),
  );
  process.exit(2);
}

function readSource(args: string[]): string {
  const e = args.indexOf("-e");
  if (e >= 0) {
    const code = args[e + 1];
    if (code === undefined) usage();
    args.splice(e, 2);
    return code;
  }
  const file = args.shift();
  if (file === undefined) usage();
  return readFileSync(file, "utf8").replace(/\r?\n$/, "");
}

function option(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined) usage();
  args.splice(i, 2);
  return v;
}

// head などに出力をつないで、読み手が先に閉じたときは黙って終わる。
process.stdout.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code === "EPIPE") process.exit(0);
  throw e;
});

const [command, ...args] = process.argv.slice(2);
try {
  switch (command) {
    case "run": {
      const inputText = option(args, "--input");
      const inputFile = option(args, "--input-file");
      const maxSteps = option(args, "--max-steps");
      const source = readSource(args);
      // --input-file - なら標準入力を読む。何も指定しなければ入力は空。
      const input =
        inputText ?? (inputFile === undefined ? "" : readFileSync(inputFile === "-" ? 0 : inputFile, "utf8"));
      const result = run(source, {
        input,
        limits: maxSteps !== undefined ? { maxSteps: Number(maxSteps) } : {},
        onOutput: (s) => process.stdout.write(s),
      });
      if (result.error !== undefined) {
        console.error(`\n${result.error.kind}: ${result.error.message}`);
        process.exit(1);
      }
      break;
    }
    case "asm": {
      const file = args[0];
      if (file === undefined) usage();
      process.stdout.write(assemble(readFileSync(file, "utf8")) + "\n");
      break;
    }
    case "disasm":
      console.log(disassemble(readSource(args), { showCode: true }));
      break;
    case "encode": {
      const n = args[0];
      if (n === undefined) usage();
      console.log(OP_INFO[Op.PUSH]!.code + encodeLiteral(BigInt(n)));
      break;
    }
    default:
      usage();
  }
} catch (e) {
  if (e instanceof Lang2027Error || (e instanceof Error && e.name === "AssemblyError")) {
    console.error(`${e instanceof Lang2027Error ? e.kind + ": " : ""}${e.message}`);
    process.exit(1);
  }
  throw e;
}
