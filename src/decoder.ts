/**
 * ソースを命令列に復号する。
 *
 * 三分木（Trie）を根から 1 文字ずつ辿り、葉に着いたら命令を 1 つ出して根に戻る。
 * 符号が語頭符号なので、葉に着いた時点で命令が確定し、先読みは要らない。
 * PUSH の葉に着いたら、続けて数値リテラルを終端の 7 まで読む。
 */

import { Op, OP_INFO, TRIE, tritOf, type OpCode, type TrieNode } from "./code.ts";
import { Lang2027Error } from "./errors.ts";
import { decodeLiteral } from "./literal.ts";

export interface Instruction {
  readonly op: OpCode;
  /** PUSH の値。 */
  readonly value: bigint;
  /** ソース中の開始位置と終了位置（終了位置は含まない）。 */
  readonly start: number;
  readonly end: number;
  /**
   * IF / WHILE: 対応する END の次の命令の添字（条件が 0 のときの飛び先）。
   * END: WHILE を閉じるならその WHILE の添字、IF を閉じるなら -1。
   * それ以外: -1。
   */
  target: number;
}

export interface Program {
  readonly source: string;
  readonly instructions: readonly Instruction[];
}

/** 命令の区切りだけを求める。ブロックの対応は調べない。 */
export function tokenize(source: string): Instruction[] {
  const instructions: Instruction[] = [];
  let i = 0;
  while (i < source.length) {
    const start = i;
    let node: TrieNode = TRIE;
    while (node.op === undefined) {
      if (i >= source.length) {
        throw new Lang2027Error("IncompleteInstruction", "最後の命令の符号が途中で終わっている", start);
      }
      const ch = source[i]!;
      const t = tritOf(ch);
      if (t < 0) throw new Lang2027Error("InvalidCharacter", `使えない文字 ${JSON.stringify(ch)} がある`, i);
      // 符号の木は完全（全ての内部節が 3 つの子を持つ）なので、子は必ずある。
      node = node.children[t]!;
      i++;
    }
    let value = 0n;
    if (node.op === Op.PUSH) {
      const lit = decodeLiteral(source, i);
      if (!lit.ok) {
        if (lit.reason === "incomplete") {
          throw new Lang2027Error("IncompleteInstruction", "数値リテラルが終端の 7 の前で終わっている", start);
        }
        const ch = source[lit.position]!;
        throw new Lang2027Error("InvalidCharacter", `使えない文字 ${JSON.stringify(ch)} がある`, lit.position);
      }
      value = lit.value;
      i = lit.end;
    }
    instructions.push({ op: node.op, value, start, end: i, target: -1 });
  }
  return instructions;
}

/** ソースを復号し、ブロックの対応を解決した命令列を返す。構文エラーなら Lang2027Error を投げる。 */
export function parse(source: string): Program {
  const instructions = tokenize(source);
  const open: number[] = [];
  for (let k = 0; k < instructions.length; k++) {
    const ins = instructions[k]!;
    if (ins.op === Op.IF || ins.op === Op.WHILE) {
      open.push(k);
    } else if (ins.op === Op.END) {
      const opener = open.pop();
      if (opener === undefined) {
        throw new Lang2027Error("UnmatchedEnd", "対応する IF / WHILE のない END がある", ins.start);
      }
      const head = instructions[opener]!;
      head.target = k + 1;
      ins.target = head.op === Op.WHILE ? opener : -1;
    }
  }
  if (open.length > 0) {
    const head = instructions[open[open.length - 1]!]!;
    throw new Lang2027Error(
      "UnclosedBlock",
      `${OP_INFO[head.op]!.mnemonic} が END で閉じられていない`,
      head.start,
    );
  }
  return { source, instructions };
}

/** 構文エラーがなければ undefined、あればそのエラーを返す。 */
export function validate(source: string): Lang2027Error | undefined {
  try {
    parse(source);
    return undefined;
  } catch (e) {
    if (e instanceof Lang2027Error) return e;
    throw e;
  }
}
