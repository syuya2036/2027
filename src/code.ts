/**
 * 命令表と、その符号（三進語頭符号）。
 *
 * 符号の木は 3 つの群に分かれる。1 文字目が群を決める。
 *
 *   0  値を作る命令   00 PUSH n | 02x 複製 (DUP OVER PICK) | 07x 外から読む (INNUM INCHR DEPTH)
 *   2  二項演算       20 ADD    | 22x 乗法 (MUL DIV MOD)    | 27x 比較 (SUB EQ LT)
 *   7  消費・制御     70x 制御 (IF WHILE END) | 72x 並べ替え (SWAP ROT ROLL) | 77x 外へ出す (OUTNUM OUTCHR DROP)
 *
 * 設計の根拠は docs/design.md にある。
 */

/** ソースに現れてよい文字。添字がそのまま三進数の 1 桁（trit）の値になる。 */
export const SYMBOLS = ["0", "2", "7"] as const;
export type Symbol2027 = (typeof SYMBOLS)[number];

/** 文字を trit（0, 1, 2）に写す。使えない文字なら -1。 */
export function tritOf(ch: string): number {
  switch (ch) {
    case "0":
      return 0;
    case "2":
      return 1;
    case "7":
      return 2;
    default:
      return -1;
  }
}

/**
 * 命令番号。仮想機械は数値で分岐する。
 * TypeScript の enum は型を消すだけでは動かないので、定数オブジェクトで書く。
 */
export const Op = {
  PUSH: 0,
  DUP: 1,
  OVER: 2,
  PICK: 3,
  INNUM: 4,
  INCHR: 5,
  DEPTH: 6,
  ADD: 7,
  MUL: 8,
  DIV: 9,
  MOD: 10,
  SUB: 11,
  EQ: 12,
  LT: 13,
  IF: 14,
  WHILE: 15,
  END: 16,
  SWAP: 17,
  ROT: 18,
  ROLL: 19,
  OUTNUM: 20,
  OUTCHR: 21,
  DROP: 22,
} as const;

export type Mnemonic = keyof typeof Op;
export type OpCode = (typeof Op)[Mnemonic];

export type Group = "source" | "binary" | "sink-control";

export interface OpInfo {
  readonly op: OpCode;
  readonly mnemonic: Mnemonic;
  /** 命令の符号。PUSH はこの後に数値リテラルが続く。 */
  readonly code: string;
  readonly group: Group;
  /** スタック効果の表記（Forth 風）。 */
  readonly effect: string;
  readonly summary: string;
}

export const OPS: readonly OpInfo[] = [
  // 0: 値を作る
  { op: Op.PUSH, mnemonic: "PUSH", code: "00", group: "source", effect: "( -- n )", summary: "直後の数値リテラル n を積む" },
  { op: Op.DUP, mnemonic: "DUP", code: "020", group: "source", effect: "( a -- a a )", summary: "先頭を複製する" },
  { op: Op.OVER, mnemonic: "OVER", code: "022", group: "source", effect: "( a b -- a b a )", summary: "2 番目を複製する" },
  { op: Op.PICK, mnemonic: "PICK", code: "027", group: "source", effect: "( xn … x0 n -- xn … x0 xn )", summary: "深さ n の値を複製する" },
  { op: Op.INNUM, mnemonic: "INNUM", code: "070", group: "source", effect: "( -- n )", summary: "入力から十進整数を 1 つ読む" },
  { op: Op.INCHR, mnemonic: "INCHR", code: "072", group: "source", effect: "( -- c )", summary: "入力から 1 文字読み、符号位置を積む（終端なら -1）" },
  { op: Op.DEPTH, mnemonic: "DEPTH", code: "077", group: "source", effect: "( -- d )", summary: "積む前のスタックの深さを積む" },
  // 2: 二項演算
  { op: Op.ADD, mnemonic: "ADD", code: "20", group: "binary", effect: "( a b -- a+b )", summary: "和" },
  { op: Op.MUL, mnemonic: "MUL", code: "220", group: "binary", effect: "( a b -- a*b )", summary: "積" },
  { op: Op.DIV, mnemonic: "DIV", code: "222", group: "binary", effect: "( a b -- ⌊a/b⌋ )", summary: "床除算の商" },
  { op: Op.MOD, mnemonic: "MOD", code: "227", group: "binary", effect: "( a b -- a-b⌊a/b⌋ )", summary: "床除算の剰余（符号は b に従う）" },
  { op: Op.SUB, mnemonic: "SUB", code: "270", group: "binary", effect: "( a b -- a-b )", summary: "差" },
  { op: Op.EQ, mnemonic: "EQ", code: "272", group: "binary", effect: "( a b -- [a=b] )", summary: "等しければ 1、そうでなければ 0" },
  { op: Op.LT, mnemonic: "LT", code: "277", group: "binary", effect: "( a b -- [a<b] )", summary: "a<b なら 1、そうでなければ 0" },
  // 7: 消費・制御
  { op: Op.IF, mnemonic: "IF", code: "700", group: "sink-control", effect: "( c -- )", summary: "c が 0 なら対応する END の後へ飛ぶ" },
  { op: Op.WHILE, mnemonic: "WHILE", code: "702", group: "sink-control", effect: "( c -- )", summary: "c が 0 なら対応する END の後へ飛ぶ。END から戻ってくる" },
  { op: Op.END, mnemonic: "END", code: "707", group: "sink-control", effect: "( -- )", summary: "ブロックの終わり。WHILE のブロックなら WHILE へ戻る" },
  { op: Op.SWAP, mnemonic: "SWAP", code: "720", group: "sink-control", effect: "( a b -- b a )", summary: "上の 2 つを入れ替える" },
  { op: Op.ROT, mnemonic: "ROT", code: "722", group: "sink-control", effect: "( a b c -- b c a )", summary: "3 番目を先頭へ移す" },
  { op: Op.ROLL, mnemonic: "ROLL", code: "727", group: "sink-control", effect: "( xn … x0 n -- xn-1 … x0 xn )", summary: "深さ n の値を先頭へ移す" },
  { op: Op.OUTNUM, mnemonic: "OUTNUM", code: "770", group: "sink-control", effect: "( n -- )", summary: "十進で出力する" },
  { op: Op.OUTCHR, mnemonic: "OUTCHR", code: "772", group: "sink-control", effect: "( c -- )", summary: "符号位置 c の文字を出力する" },
  { op: Op.DROP, mnemonic: "DROP", code: "777", group: "sink-control", effect: "( a -- )", summary: "先頭を捨てる" },
];

/** 命令番号から命令の情報を引く表。 */
export const OP_INFO: readonly OpInfo[] = (() => {
  const table: OpInfo[] = [];
  for (const info of OPS) table[info.op] = info;
  return table;
})();

const BY_MNEMONIC = new Map<string, OpInfo>(OPS.map((info) => [info.mnemonic, info]));

export function opByMnemonic(name: string): OpInfo | undefined {
  return BY_MNEMONIC.get(name.toUpperCase());
}

/**
 * 三分木（Trie）の節。children は trit で引く。葉は op を持つ。
 * 符号が語頭符号なので、op を持つ節は子を持たない。
 */
export interface TrieNode {
  readonly children: [TrieNode | undefined, TrieNode | undefined, TrieNode | undefined];
  op: OpCode | undefined;
}

function newNode(): TrieNode {
  return { children: [undefined, undefined, undefined], op: undefined };
}

/**
 * 命令表から三分木を組み立てる。
 * 語頭符号でない表（ある符号が別の符号の接頭辞になる表）を渡すと例外を投げる。
 */
export function buildTrie(ops: readonly OpInfo[] = OPS): TrieNode {
  const root = newNode();
  for (const info of ops) {
    let node = root;
    for (let i = 0; i < info.code.length; i++) {
      if (node.op !== undefined) {
        throw new Error(`${OP_INFO[node.op]!.mnemonic} の符号が ${info.mnemonic} の符号の接頭辞になっている`);
      }
      const t = tritOf(info.code[i]!);
      if (t < 0) throw new Error(`${info.mnemonic} の符号に使えない文字がある: ${info.code}`);
      node = node.children[t] ??= newNode();
    }
    if (node.op !== undefined || node.children.some((c) => c !== undefined)) {
      throw new Error(`${info.mnemonic} の符号 ${info.code} が他の符号と衝突する`);
    }
    node.op = info.op;
  }
  return root;
}

export const TRIE: TrieNode = buildTrie();
