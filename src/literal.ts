/**
 * 数値リテラルの符号。
 *
 * リテラルは {0,2}* の列 w と、それを閉じる 7 からなる。
 * w を 0→0, 2→1 の 2 進数字列と読み、先頭に 1 を補った数を m = (1w)₂ とすると、
 * リテラルが表す値は n = m - 1 である。これは全単射 2 進記数法（桁 1, 2）と同じものである。
 *
 *   n   リテラル
 *   0   7
 *   1   07
 *   2   27
 *   3   007
 *   4   027
 *   5   207
 *   6   227
 *   7   0007
 *
 * 長さ k の w はちょうど 2^k 個あり、2^k - 1 から 2^(k+1) - 2 までの値を順に表す。
 * したがって {0,2}*7 と自然数 ℕ のあいだの全単射になり、どの値にも符号がちょうど 1 つある。
 */

/** 自然数 n のリテラル（終端の 7 を含む）を返す。 */
export function encodeLiteral(n: bigint | number): string {
  const v = BigInt(n);
  if (v < 0n) throw new RangeError("リテラルで表せるのは 0 以上の整数だけである");
  // n + 1 の 2 進表記から先頭の 1 を除いたものが w になる。
  const bits = (v + 1n).toString(2).slice(1);
  let w = "";
  for (const b of bits) w += b === "0" ? "0" : "2";
  return w + "7";
}

/** リテラル（終端の 7 を含む）の長さ。⌊log₂(n+1)⌋ + 1 に等しい。 */
export function literalLength(n: bigint | number): number {
  const v = BigInt(n);
  if (v < 0n) throw new RangeError("リテラルで表せるのは 0 以上の整数だけである");
  return (v + 1n).toString(2).length;
}

export type DecodedLiteral =
  /** end は終端の 7 の直後の位置。 */
  | { ok: true; value: bigint; end: number }
  /** 終端の 7 に届く前に文字列が尽きた。 */
  | { ok: false; reason: "incomplete" }
  /** position に使えない文字がある。 */
  | { ok: false; reason: "invalid"; position: number };

/** source の start から始まるリテラルを読む。 */
export function decodeLiteral(source: string, start = 0): DecodedLiteral {
  // 短いリテラルは Number で数え、安全な範囲を超えたら BigInt に切り替える。
  let small = 1;
  let big: bigint | undefined;
  for (let i = start; i < source.length; i++) {
    const ch = source.charCodeAt(i);
    if (ch === 0x37 /* 7 */) {
      return { ok: true, value: big !== undefined ? big - 1n : BigInt(small - 1), end: i + 1 };
    }
    let bit: number;
    if (ch === 0x30 /* 0 */) bit = 0;
    else if (ch === 0x32 /* 2 */) bit = 1;
    else return { ok: false, reason: "invalid", position: i };
    if (big === undefined) {
      if (small < 2 ** 50) {
        small = small * 2 + bit;
        continue;
      }
      big = BigInt(small);
    }
    big = big * 2n + BigInt(bit);
  }
  return { ok: false, reason: "incomplete" };
}
