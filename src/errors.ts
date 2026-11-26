/**
 * 処理系が報告するエラー。
 *
 * - 構文エラー: 実行前、復号の段階で見つかるもの
 * - 実行時エラー: 言語仕様が定める失敗（スタックの不足、ゼロ除算など）
 * - 資源制限: 言語仕様ではなく、この処理系が設けた上限に達したもの
 */

export type SyntaxErrorKind =
  /** 0, 2, 7 以外の文字がある。 */
  | "InvalidCharacter"
  /** 最後の命令の符号、または数値リテラルが途中で終わっている。 */
  | "IncompleteInstruction"
  /** 対応する IF / WHILE のない END がある。 */
  | "UnmatchedEnd"
  /** END で閉じられていない IF / WHILE がある。 */
  | "UnclosedBlock";

export type RuntimeErrorKind =
  /** スタックの要素が足りない。 */
  | "StackUnderflow"
  /** DIV / MOD の除数が 0。 */
  | "DivisionByZero"
  /** PICK / ROLL の深さが負。 */
  | "NegativeIndex"
  /** OUTCHR の値が Unicode のスカラー値でない。 */
  | "InvalidCodePoint"
  /** INNUM が整数を読めなかった。 */
  | "InvalidNumberInput";

export type LimitKind =
  | "StepLimit"
  | "StackLimit"
  | "IntegerLimit"
  | "OutputLimit";

export type ErrorKind = SyntaxErrorKind | RuntimeErrorKind | LimitKind;

export const SYNTAX_ERROR_KINDS: readonly SyntaxErrorKind[] = [
  "InvalidCharacter",
  "IncompleteInstruction",
  "UnmatchedEnd",
  "UnclosedBlock",
];

export const LIMIT_KINDS: readonly LimitKind[] = ["StepLimit", "StackLimit", "IntegerLimit", "OutputLimit"];

export class Lang2027Error extends Error {
  readonly kind: ErrorKind;
  /** ソース中の位置（文字の添字）。 */
  readonly position: number | undefined;
  /** 命令列の中の位置。実行時エラーのときだけ入る。 */
  readonly instruction: number | undefined;

  constructor(kind: ErrorKind, message: string, position?: number, instruction?: number) {
    super(position === undefined ? message : `${message}（位置 ${position}）`);
    this.name = "Lang2027Error";
    this.kind = kind;
    this.position = position;
    this.instruction = instruction;
  }

  get isSyntaxError(): boolean {
    return (SYNTAX_ERROR_KINDS as readonly string[]).includes(this.kind);
  }

  get isLimit(): boolean {
    return (LIMIT_KINDS as readonly string[]).includes(this.kind);
  }
}
