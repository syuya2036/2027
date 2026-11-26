/**
 * 命令の名前で書いたプログラム（アセンブリ）と 2027 のソースとの相互変換。
 * アセンブリは人が書いて読むための補助で、言語仕様の一部ではない。
 *
 * アセンブリの書き方:
 *   - 命令は名前で書く（大文字小文字は問わない）。空白か改行で区切る
 *   - 整数 n は PUSH n になる。PUSH 5 と書いても 5 と書いてもよい
 *     負の数 -n は PUSH 0 PUSH n SUB に展開する（リテラルは 0 以上の整数しか表さないため）
 *   - 'c' はその文字の符号位置を積む。\n \t \r \0 \\ \' \" が使える
 *   - "text" は各文字を PUSH c OUTCHR で出力する列に展開する
 *   - # から行末まではコメント
 */

import { OP_INFO, Op, opByMnemonic, type OpCode } from "./code.ts";
import { parse, type Program } from "./decoder.ts";
import { encodeLiteral } from "./literal.ts";

export class AssemblyError extends Error {
  readonly line: number;
  constructor(message: string, line: number) {
    super(`${line} 行目: ${message}`);
    this.name = "AssemblyError";
    this.line = line;
  }
}

const TOKEN = /\s+|#[^\n]*|'(?:\\.|[^'\\])+'|"(?:\\.|[^"\\])*"|[^\s#]+/gy;

function unescape(body: string, line: number): string {
  return body.replace(/\\(.)/gu, (_, c: string) => {
    switch (c) {
      case "n":
        return "\n";
      case "t":
        return "\t";
      case "r":
        return "\r";
      case "0":
        return "\0";
      case "\\":
      case "'":
      case '"':
        return c;
      default:
        throw new AssemblyError(`知らないエスケープ \\${c}`, line);
    }
  });
}

function pushCode(n: bigint): string {
  if (n >= 0n) return OP_INFO[Op.PUSH]!.code + encodeLiteral(n);
  return pushCode(0n) + pushCode(-n) + OP_INFO[Op.SUB]!.code;
}

function codeOf(op: OpCode): string {
  return OP_INFO[op]!.code;
}

/** アセンブリを 2027 のソースに変換する。 */
export function assemble(text: string): string {
  let out = "";
  let line = 1;
  let expectValue = false;
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while (TOKEN.lastIndex < text.length && (m = TOKEN.exec(text)) !== null) {
    const tok = m[0];
    const tokLine = line;
    line += tok.split("\n").length - 1;
    if (/^\s/.test(tok) || tok.startsWith("#")) continue;
    if (/^[+-]?\d+$/.test(tok)) {
      out += pushCode(BigInt(tok));
      expectValue = false;
      continue;
    }
    if (tok.startsWith("'")) {
      const chars = Array.from(unescape(tok.slice(1, -1), tokLine));
      if (chars.length !== 1) throw new AssemblyError(`文字リテラル ${tok} は 1 文字でなければならない`, tokLine);
      out += pushCode(BigInt(chars[0]!.codePointAt(0)!));
      expectValue = false;
      continue;
    }
    if (expectValue) throw new AssemblyError(`PUSH の後に値がない（${tok}）`, tokLine);
    if (tok.startsWith('"')) {
      for (const ch of unescape(tok.slice(1, -1), tokLine)) {
        out += pushCode(BigInt(ch.codePointAt(0)!)) + codeOf(Op.OUTCHR);
      }
      continue;
    }
    const info = opByMnemonic(tok);
    if (info === undefined) throw new AssemblyError(`知らない命令 ${tok}`, tokLine);
    if (info.op === Op.PUSH) {
      expectValue = true;
      continue;
    }
    out += info.code;
  }
  if (expectValue) throw new AssemblyError("PUSH の後に値がない", line);
  return out;
}

export interface DisassembleOptions {
  /** 各行の右に符号を添える。 */
  showCode?: boolean;
  /** 字下げの幅。 */
  indent?: number;
}

/** 2027 のソース（または復号済みの命令列）をアセンブリに変換する。 */
export function disassemble(program: string | Program, options: DisassembleOptions = {}): string {
  const p = typeof program === "string" ? parse(program) : program;
  const indent = options.indent ?? 2;
  const lines: string[] = [];
  let depth = 0;
  for (const ins of p.instructions) {
    if (ins.op === Op.END) depth--;
    const name = ins.op === Op.PUSH ? ins.value.toString() : OP_INFO[ins.op]!.mnemonic;
    let text = " ".repeat(depth * indent) + name;
    if (options.showCode) text = text.padEnd(24) + " # " + p.source.slice(ins.start, ins.end);
    lines.push(text);
    if (ins.op === Op.IF || ins.op === Op.WHILE) depth++;
  }
  return lines.join("\n");
}
