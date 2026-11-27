/**
 * ループが正常に抜けないことを、区間による抽象解釈で示す。
 *
 * 繰り返しの先頭（WHILE が条件を下ろす直前）の状態を、次の形の抽象状態で覆う。
 *   - 上から W 個の値: それぞれ区間 [lo, hi]
 *   - それより下の値: 個数の区間と、全ての値を含む 1 つの区間
 * 本体を抽象的に実行して先頭の状態に合併し、拡大（widening）を使って不動点を求める。
 * 不動点の先頭の値（WHILE が下ろす条件）の区間が 0 を含まなければ、どの繰り返しでも条件は 0 にならず、
 * ループは正常に抜けない（停止しないか、どこかで実行時エラーになる）。
 *
 * 抽象化は常に具体的な状態を含む側に取る（健全）。調べきれない命令（入れ子の WHILE、深さの決まらない PICK や
 * ROLL など）に当たったら、何も主張しない。
 */

import { Op, type OpCode } from "../src/index.ts";

/**
 * 区間。null は無限大（lo なら −∞、hi なら +∞）。
 * nz は「0 ではない」ことが分かっている印である。区間は 0 を挟んでいても、値は 0 でないことがある
 * （たとえば -1 と正の数が混ざったもの）。区間だけではこれを表せないので、別に持つ。
 */
interface Iv {
  lo: bigint | null;
  hi: bigint | null;
  nz: boolean;
}

const contains0 = (a: { lo: bigint | null; hi: bigint | null }) =>
  (a.lo === null || a.lo <= 0n) && (a.hi === null || a.hi >= 0n);

/** 区間を作る。区間が 0 を含まなければ nz を立てる。 */
function mk(lo: bigint | null, hi: bigint | null, nz = false): Iv {
  return { lo, hi, nz: nz || !contains0({ lo, hi }) };
}

/** 値が 0 でありうるか。 */
const mayBeZero = (a: Iv) => contains0(a) && !a.nz;

const TOP: Iv = mk(null, null);
const exact = (v: bigint): Iv => mk(v, v);
const BOOL: Iv = mk(0n, 1n);

function joinIv(a: Iv, b: Iv): Iv {
  return mk(
    a.lo === null || b.lo === null ? null : a.lo < b.lo ? a.lo : b.lo,
    a.hi === null || b.hi === null ? null : a.hi > b.hi ? a.hi : b.hi,
    a.nz && b.nz,
  );
}

/** old ⊑ next のとき、広がった端を無限大へ飛ばす。 */
function widenIv(old: Iv, next: Iv): Iv {
  return mk(
    old.lo === null || next.lo === null || next.lo < old.lo ? null : old.lo,
    old.hi === null || next.hi === null || next.hi > old.hi ? null : old.hi,
    old.nz && next.nz,
  );
}

const eqIv = (a: Iv, b: Iv) => a.lo === b.lo && a.hi === b.hi && a.nz === b.nz;

function addIv(a: Iv, b: Iv): Iv {
  return mk(a.lo === null || b.lo === null ? null : a.lo + b.lo, a.hi === null || b.hi === null ? null : a.hi + b.hi);
}

function negIv(a: Iv): Iv {
  return mk(a.hi === null ? null : -a.hi, a.lo === null ? null : -a.lo, a.nz);
}

/** 区間の端。無限大を符号付きで持つ。 */
type End = bigint | "-inf" | "+inf";

function mulEnd(x: End, y: End): End {
  if (typeof x === "bigint" && typeof y === "bigint") return x * y;
  // 区間の端が 0 なら、もう一方が無限大でも積の端は 0 でよい（区間の積の定義）
  if (x === 0n || y === 0n) return 0n;
  const sign = (e: End) => (e === "-inf" ? -1 : e === "+inf" ? 1 : e < 0n ? -1 : 1);
  return sign(x) * sign(y) > 0 ? "+inf" : "-inf";
}

const lessEnd = (x: End, y: End) =>
  x === y ? false : x === "-inf" || y === "+inf" ? true : x === "+inf" || y === "-inf" ? false : x < y;

function mulIv(a: Iv, b: Iv): Iv {
  const ends = (v: Iv): [End, End] => [v.lo ?? "-inf", v.hi ?? "+inf"];
  const [a0, a1] = ends(a);
  const [b0, b1] = ends(b);
  const p = [mulEnd(a0, b0), mulEnd(a0, b1), mulEnd(a1, b0), mulEnd(a1, b1)];
  const lo = p.reduce((x, y) => (lessEnd(y, x) ? y : x));
  const hi = p.reduce((x, y) => (lessEnd(x, y) ? y : x));
  // 下端が +∞ や上端が −∞ になるのは空の区間のときだけで、ここでは起きない。
  // 0 でない数どうしの積は 0 でない。
  return mk(typeof lo === "bigint" ? lo : null, typeof hi === "bigint" ? hi : null, a.nz && b.nz);
}

/** ⌊x/y⌋（床除算）。 */
function fdiv(x: bigint, y: bigint): bigint {
  const q = x / y;
  return x % y !== 0n && (x < 0n) !== (y < 0n) ? q - 1n : q;
}

/** 除数が正の区間 b（b.lo ≥ 1）のときの ⌊a/b⌋ の区間。 */
function divPositive(a: Iv, b: Iv): Iv {
  const bl = b.lo!;
  if (a.lo !== null && a.lo >= 0n) {
    // 0 以上を正の数で割ると 0 以上で、大きい除数ほど小さい
    return mk(b.hi === null ? 0n : fdiv(a.lo, b.hi), a.hi === null ? null : fdiv(a.hi, bl));
  }
  if (a.hi !== null && a.hi < 0n) {
    // 負の数を正の数で割った床は -1 以下
    const hi = b.hi === null ? -1n : fdiv(a.hi, b.hi);
    return mk(a.lo === null ? null : fdiv(a.lo, bl), hi < -1n ? hi : -1n);
  }
  return mk(a.lo === null ? null : fdiv(a.lo, bl), a.hi === null ? null : fdiv(a.hi, bl));
}

function divResult(a: Iv, b: Iv): Iv {
  if (b.lo !== null && b.lo > 0n) return divPositive(a, b);
  // 除数が負なら ⌊a/b⌋ = ⌊(−a)/(−b)⌋
  if (b.hi !== null && b.hi < 0n) return divPositive(negIv(a), negIv(b));
  return TOP; // 除数が 0 を含む（0 のときはエラーなので、それ以外の場合を全て含めばよい）
}

function eqResult(a: Iv, b: Iv): Iv {
  if (a.lo !== null && a.lo === a.hi && b.lo !== null && b.lo === b.hi) return exact(a.lo === b.lo ? 1n : 0n);
  const disjoint =
    (a.hi !== null && b.lo !== null && a.hi < b.lo) ||
    (b.hi !== null && a.lo !== null && b.hi < a.lo) ||
    (a.nz && b.lo === 0n && b.hi === 0n) ||
    (b.nz && a.lo === 0n && a.hi === 0n);
  return disjoint ? exact(0n) : BOOL;
}

function ltResult(a: Iv, b: Iv): Iv {
  if (a.hi !== null && b.lo !== null && a.hi < b.lo) return exact(1n);
  if (a.lo !== null && b.hi !== null && a.lo >= b.hi) return exact(0n);
  return BOOL;
}

function modResult(b: Iv, a: Iv = TOP): Iv {
  if (b.lo !== null && b.lo > 0n) {
    // 0 ≤ a < b なら a のまま。−b ≤ a < 0 なら a + b
    if (a.lo !== null && a.lo >= 0n && a.hi !== null && a.hi < b.lo) return a;
    if (a.lo !== null && a.lo >= -b.lo && a.hi !== null && a.hi < 0n) return addIv(a, b);
  }
  // 床除算の剰余は除数と同じ符号で、絶対値は除数より小さい
  if (b.lo !== null && b.lo > 0n) return mk(0n, b.hi === null ? null : b.hi - 1n);
  if (b.hi !== null && b.hi < 0n) return mk(b.lo === null ? null : b.lo + 1n, 0n);
  return TOP;
}

/**
 * 抽象的な値。値の区間 iv と、関係の区間 off を持つ。
 * off は「（この値）−（自分が置かれているスタックの添字。いちばん下を 0 とする）」の区間を表す。分からなければ全体。
 * DEPTH が積む値は、積まれた位置の添字に等しい（off = [0, 0]）。この関係は値を動かしても、
 * 動かした距離だけ off をずらせば保てる。PICK の深さの off が 1 点なら、取り出す位置の添字が定数に決まる。
 * 値の区間は、iv と「添字の区間 + off」の共通部分になる。
 */
type AVal = { iv: Iv; off: Iv };

const ivVal = (iv: Iv): AVal => ({ iv, off: TOP });
const isPoint = (v: Iv): v is Iv & { lo: bigint; hi: bigint } => v.lo !== null && v.lo === v.hi;

/** 2 つの区間の共通部分。空なら a を返す（空になるのは到達しない場合だけなので、それで健全）。 */
function meetIv(a: Iv, b: Iv): Iv {
  const lo = a.lo === null ? b.lo : b.lo === null ? a.lo : a.lo > b.lo ? a.lo : b.lo;
  const hi = a.hi === null ? b.hi : b.hi === null ? a.hi : a.hi < b.hi ? a.hi : b.hi;
  if (lo !== null && hi !== null && lo > hi) return a;
  return mk(lo, hi, a.nz || b.nz);
}

/**
 * 抽象的なスタック。下から順に
 *   base:   ループに入った時点のスタックの下の部分。具体的な値のまま持ち、一度も動かさない
 *   middle: 個数が区間 midCount の値の並び。全ての値が mid を満たす
 *   window: 上から W 個までの値。最後が先頭
 * base まで下ろす操作に当たったら調べるのをやめる。
 */
interface AStack {
  base: readonly bigint[];
  midCount: Iv;
  mid: AVal | null;
  window: AVal[];
}

const W = 8;
const DEBUG = typeof process !== "undefined" && process.env.ABS_DEBUG === "1";

class GiveUp extends Error {
  constructor() {
    super("give up");
  }
}

const add = (a: Iv, n: number | bigint) => addIv(a, exact(BigInt(n)));

/** window の j 番目（下から数える）の値の添字。 */
function slotIndex(s: AStack, j: number): Iv {
  return add(s.midCount, s.base.length + j);
}

/** 添字 index にある値 v の区間。 */
function valueAt(v: AVal, index: Iv): Iv {
  return meetIv(v.iv, addIv(index, v.off));
}

/** middle の値の添字の範囲。 */
function midIndex(s: AStack): Iv {
  const hi = s.midCount.hi === null ? null : BigInt(s.base.length) + s.midCount.hi - 1n;
  return mk(BigInt(s.base.length), hi);
}

/** 添字 from にあった値を添字 to へ動かしたもの（from − to は定数）。 */
function moved(v: AVal, delta: bigint): AVal {
  return { iv: v.iv, off: add(v.off, delta) };
}

function joinVal(a: AVal, ia: Iv, b: AVal, ib: Iv): AVal {
  return { iv: joinIv(valueAt(a, ia), valueAt(b, ib)), off: joinIv(a.off, b.off) };
}

function cloneStack(s: AStack): AStack {
  return { base: s.base, midCount: s.midCount, mid: s.mid, window: [...s.window] };
}

function push(s: AStack, v: AVal): void {
  // 位置が決まっている所に定数を積むときは、関係の形で持つ（精度は落ちず、値を動かしても関係が保てる）
  if (isPoint(v.iv)) {
    const index = slotIndex(s, s.window.length);
    if (isPoint(index)) v = { iv: v.iv, off: meetIv(v.off, exact(v.iv.lo - index.lo)) };
  }
  s.window.push(v);
  if (s.window.length > W) {
    const index = slotIndex(s, 0);
    const v0 = s.window.shift()!;
    const hadMid = s.mid !== null && !(s.midCount.lo === 0n && s.midCount.hi === 0n);
    s.mid = hadMid ? joinVal(s.mid!, midIndex(s), v0, index) : v0;
    s.midCount = add(s.midCount, 1);
  }
}

/** 先頭を下ろして、その区間を返す。必ずエラーになるなら undefined。 */
function popIv(s: AStack): Iv | undefined {
  const j = s.window.length - 1;
  if (j >= 0) {
    const index = slotIndex(s, j);
    return valueAt(s.window.pop()!, index);
  }
  if (s.mid === null || (s.midCount.hi !== null && s.midCount.hi <= 0n)) {
    // middle が空なら base を崩すことになる。base が空ならエラー
    if (s.base.length === 0) return undefined;
    throw new GiveUp();
  }
  if (s.midCount.lo === null || s.midCount.lo < 1n) throw new GiveUp(); // middle が空かもしれない
  const top = add(s.midCount, s.base.length - 1);
  const v = valueAt(s.mid, top);
  s.midCount = add(s.midCount, -1);
  if (s.midCount.lo === 0n && s.midCount.hi === 0n) s.mid = null;
  return v;
}

/**
 * 添字 t（いちばん下を 0 とする）にある値の区間。どこにあるか決められなければ undefined。
 * middle の値は全て mid を満たすので、添字が決まれば mid が関係を持つとき値も 1 つに決まる。
 */
function valueAtIndex(s: AStack, t: bigint): Iv | undefined {
  const b = BigInt(s.base.length);
  if (t < b) return exact(s.base[Number(t)]!);
  const lo = s.midCount.lo ?? 0n;
  if (s.mid !== null && t < b + lo) return valueAt(s.mid, exact(t));
  if (s.midCount.lo !== null && s.midCount.lo === s.midCount.hi) {
    const j = t - b - s.midCount.lo;
    if (j >= 0n && j < BigInt(s.window.length)) return valueAt(s.window[Number(j)]!, exact(t));
  }
  return undefined;
}

/**
 * 深さ d の値を、いまの高さの位置（すぐ上）へ写したもの。なければ undefined。
 */
function peekVal(s: AStack, d: number): AVal | undefined {
  const L = s.window.length;
  if (d < L) return moved(s.window[L - 1 - d]!, -BigInt(d + 1));
  // 確かに middle の中にあるなら、middle の関係をそのまま写せる
  if (s.mid !== null && s.midCount.lo !== null && s.midCount.lo >= BigInt(d - L + 1)) return moved(s.mid, -BigInt(d + 1));
  // 高さが決まっていれば添字が決まる
  if (s.midCount.lo !== null && s.midCount.lo === s.midCount.hi) {
    const t = BigInt(s.base.length) + s.midCount.lo + BigInt(L) - 1n - BigInt(d);
    if (t < 0n) return undefined;
    const v = valueAtIndex(s, t);
    if (v !== undefined) return ivVal(v);
  }
  const v = peekIv(s, d);
  return v === undefined ? undefined : ivVal(v);
}

/** 深さ d の値の区間（スタックは変えない）。なければ undefined。 */
function peekIv(s: AStack, d: number): Iv | undefined {
  const j = s.window.length - 1 - d;
  if (j >= 0) return valueAt(s.window[j]!, slotIndex(s, j));
  // window より下: middle か base のどこか
  let r: Iv | null = null;
  if (s.mid !== null) r = valueAt(s.mid, midIndex(s));
  for (const b of s.base) r = r === null ? exact(b) : joinIv(r, exact(b));
  return r ?? undefined;
}

/** 深さの区間 k のどこかにある値を全て合わせた区間。 */
function peekRange(s: AStack, k: Iv): Iv | undefined {
  let r: Iv | null = null;
  const lo = k.lo === null || k.lo < 0n ? 0 : Number(k.lo > 100000n ? 100000n : k.lo);
  for (let d = lo; d < s.window.length && (k.hi === null || BigInt(d) <= k.hi); d++) {
    const j = s.window.length - 1 - d;
    const v = valueAt(s.window[j]!, slotIndex(s, j));
    r = r === null ? v : joinIv(r, v);
  }
  if (k.hi === null || k.hi >= BigInt(s.window.length)) {
    const below = peekIv(s, s.window.length);
    if (below !== undefined) r = r === null ? below : joinIv(r, below);
  }
  return r ?? undefined;
}

/**
 * base を下から n 個だけ残し、それより上の base の値を middle の下の端に移す。
 * base はどれも同じ具体的なスタックの下の部分なので、短いほうは長いほうの接頭辞になっている。
 */
function shrinkBase(s: AStack, n: number): AStack {
  if (s.base.length <= n) return s;
  const movedVals = s.base.slice(n);
  let lo: bigint | null = null;
  let hi: bigint | null = null;
  let nz = true;
  let off: Iv | undefined;
  movedVals.forEach((v, i) => {
    lo = lo === null || v < lo ? v : lo;
    hi = hi === null || v > hi ? v : hi;
    if (v === 0n) nz = false;
    const o = v - BigInt(n + i);
    off = off === undefined ? exact(o) : joinIv(off, exact(o));
  });
  let iv = mk(lo, hi, nz);
  const hadMid = s.mid !== null && !(s.midCount.lo === 0n && s.midCount.hi === 0n);
  if (hadMid) {
    iv = joinIv(iv, valueAt(s.mid!, midIndex(s)));
    off = off === undefined ? s.mid!.off : joinIv(off, s.mid!.off);
  }
  return {
    base: s.base.slice(0, n),
    midCount: add(s.midCount, movedVals.length),
    mid: { iv, off: off ?? TOP },
    window: [...s.window],
  };
}

/** スタック全体を 1 つの middle にまとめる（どこの値が抜かれるか分からない ROLL のため）。 */
function collapse(s: AStack): AStack {
  const t = shrinkBase(s, 0);
  while (t.window.length > 0) {
    const index = slotIndex(t, 0);
    const v0 = t.window.shift()!;
    const hadMid = t.mid !== null && !(t.midCount.lo === 0n && t.midCount.hi === 0n);
    t.mid = hadMid ? joinVal(t.mid!, midIndex(t), v0, index) : v0;
    t.midCount = add(t.midCount, 1);
  }
  return t;
}

/** どこかの値を 1 つ抜いて先頭に積む（ROLL の深さが分からないとき）。必ずエラーなら null。 */
function rollSomewhere(s: AStack): AStack | null {
  const t = collapse(s);
  if (t.mid === null || (t.midCount.hi !== null && t.midCount.hi < 1n)) return null;
  const v = valueAt(t.mid, midIndex(t));
  const lo = t.midCount.lo === null || t.midCount.lo <= 1n ? 0n : t.midCount.lo - 1n;
  t.midCount = mk(lo, t.midCount.hi === null ? null : t.midCount.hi - 1n);
  if (t.midCount.hi === 0n) t.mid = null;
  push(t, ivVal(v));
  return t;
}

function joinStack(a: AStack | null, b: AStack | null): AStack | null {
  if (a === null) return b;
  if (b === null) return a;
  if (a.base.length !== b.base.length) {
    const nb = Math.min(a.base.length, b.base.length);
    a = shrinkBase(a, nb);
    b = shrinkBase(b, nb);
  }
  const n = Math.min(a.window.length, b.window.length);
  // 長いほうの window の下の部分を middle に移す
  const fold = (s: AStack) => {
    const t = cloneStack(s);
    while (t.window.length > n) {
      const index = slotIndex(t, 0);
      const v0 = t.window.shift()!;
      const hadMid = t.mid !== null && !(t.midCount.lo === 0n && t.midCount.hi === 0n);
      t.mid = hadMid ? joinVal(t.mid!, midIndex(t), v0, index) : v0;
      t.midCount = add(t.midCount, 1);
    }
    return t;
  };
  const fa = fold(a);
  const fb = fold(b);
  let mid: AVal | null;
  if (fa.mid === null) mid = fb.mid;
  else if (fb.mid === null) mid = fa.mid;
  else mid = joinVal(fa.mid, midIndex(fa), fb.mid, midIndex(fb));
  return {
    base: a.base,
    midCount: joinIv(fa.midCount, fb.midCount),
    mid,
    window: fa.window.map((v, j) => joinVal(v, slotIndex(fa, j), fb.window[j]!, slotIndex(fb, j))),
  };
}

function widenVal(old: AVal, next: AVal): AVal {
  return { iv: widenIv(old.iv, next.iv), off: widenIv(old.off, next.off) };
}

function widenStack(old: AStack, next: AStack): AStack {
  if (old.base.length > next.base.length) old = shrinkBase(old, next.base.length);
  const n = next.window.length;
  const top = old.window.slice(old.window.length - n);
  return {
    base: next.base,
    midCount: widenIv(old.midCount, next.midCount),
    mid: next.mid === null ? null : old.mid === null ? next.mid : widenVal(old.mid, next.mid),
    window: next.window.map((v, j) => (top[j] === undefined ? v : widenVal(top[j]!, v))),
  };
}

const sameVal = (a: AVal, b: AVal) => eqIv(a.iv, b.iv) && eqIv(a.off, b.off);

function sameStack(a: AStack, b: AStack): boolean {
  if (a.base.length !== b.base.length) return false;
  if (a.window.length !== b.window.length || !eqIv(a.midCount, b.midCount)) return false;
  if ((a.mid === null) !== (b.mid === null)) return false;
  if (a.mid !== null && !sameVal(a.mid, b.mid!)) return false;
  return a.window.every((v, i) => sameVal(v, b.window[i]!));
}

interface Code {
  op: OpCode;
  value: bigint;
  target: number;
}

/** 先頭の値の区間。スタックが空なら undefined。 */
function topValue(s: AStack): Iv | undefined {
  const j = s.window.length - 1;
  return j >= 0 ? valueAt(s.window[j]!, slotIndex(s, j)) : peekIv(s, 0);
}

function topSlots(s: AStack, k: number): boolean {
  return s.window.length >= k;
}

/** code[from, to) を抽象的に実行する。 */
function run(code: Code[], from: number, to: number, start: AStack | null, inputEmpty: boolean): AStack | null {
  let s = start;
  let pc = from;
  while (pc < to && s !== null) {
    const ins = code[pc]!;
    const st: AStack = s;
    const w = st.window;
    let dead = false;
    switch (ins.op) {
      case Op.PUSH:
        push(st, ivVal(exact(ins.value)));
        break;
      case Op.DEPTH:
        // 積まれる値は積む前の高さで、それは積まれる位置の添字に等しい
        push(st, { iv: slotIndex(st, st.window.length), off: exact(0n) });
        break;
      case Op.INCHR:
        push(st, ivVal(inputEmpty ? exact(-1n) : mk(-1n, 0x10ffffn)));
        break;
      case Op.INNUM:
        if (inputEmpty) dead = true;
        else push(st, ivVal(TOP));
        break;
      case Op.DUP:
      case Op.OVER: {
        const v = peekVal(st, ins.op === Op.DUP ? 0 : 1);
        if (v === undefined) dead = true;
        else push(st, v);
        break;
      }
      case Op.DROP:
      case Op.OUTNUM:
      case Op.OUTCHR:
        if (popIv(st) === undefined) dead = true;
        break;
      case Op.SWAP:
      case Op.ROT: {
        const k = ins.op === Op.SWAP ? 2 : 3;
        if (!topSlots(st, k)) {
          const vals: Iv[] = [];
          for (let i = 0; i < k; i++) {
            const v = popIv(st);
            if (v === undefined) {
              dead = true;
              break;
            }
            vals.push(v);
          }
          if (dead) break;
          // vals[0] が先頭。SWAP: a b → b a、ROT: a b c → b c a
          const order = k === 2 ? [0, 1] : [1, 0, 2];
          for (const i of order) push(st, ivVal(vals[i]!));
          break;
        }
        const n = w.length;
        if (k === 2) {
          const a = w[n - 2]!;
          const b = w[n - 1]!;
          w[n - 2] = moved(b, 1n);
          w[n - 1] = moved(a, -1n);
        } else {
          const a = w[n - 3]!;
          const b = w[n - 2]!;
          const c = w[n - 1]!;
          w[n - 3] = moved(b, 1n);
          w[n - 2] = moved(c, 1n);
          w[n - 1] = moved(a, -2n);
        }
        break;
      }
      case Op.PICK:
      case Op.ROLL: {
        const top = w[w.length - 1];
        if (top !== undefined && isPoint(top.off)) {
          // 深さの値は（下ろした後の高さ h）+ off なので、取り出す位置の添字は h − 1 − (h + off) = −1 − off
          w.pop();
          const t = -1n - top.off.lo;
          if (t < 0n) {
            dead = true;
            break;
          }
          if (ins.op === Op.ROLL) {
            s = rollSomewhere(st);
            pc++;
            continue;
          }
          const v = valueAtIndex(st, t);
          if (v === undefined) throw new GiveUp();
          push(st, ivVal(v));
          break;
        }
        const k = popIv(st);
        if (k === undefined) {
          dead = true;
          break;
        }
        if (ins.op === Op.PICK && !(k.lo !== null && k.lo === k.hi)) {
          const v = peekRange(st, k);
          if (v === undefined) dead = true;
          else push(st, ivVal(v));
          break;
        }
        if (k.lo === null || k.lo !== k.hi || k.lo < 0n) {
          if (ins.op === Op.PICK) throw new GiveUp();
          s = rollSomewhere(st);
          pc++;
          continue;
        }
        if (k.lo >= BigInt(Number.MAX_SAFE_INTEGER)) {
          dead = true;
          break;
        }
        const d = Number(k.lo);
        if (d < w.length) {
          const j = w.length - 1 - d;
          if (ins.op === Op.PICK) {
            push(st, moved(w[j]!, -BigInt(d + 1)));
          } else {
            const [v] = w.splice(j, 1);
            for (let i = j; i < w.length; i++) w[i] = moved(w[i]!, 1n); // 上の値は 1 つずつ下がる
            w.push(moved(v!, -BigInt(d)));
          }
        } else if (ins.op === Op.PICK) {
          const v = peekVal(st, d);
          if (v === undefined) dead = true;
          else push(st, v);
        } else {
          // window より下の値を抜くと middle と base の並びが崩れるので、全体を 1 つにまとめてから扱う
          s = rollSomewhere(st);
          pc++;
          continue;
        }
        break;
      }
      case Op.IF: {
        const c = popIv(st);
        if (c === undefined) {
          dead = true;
          break;
        }
        const end = ins.target - 1; // 対応する END の位置
        const taken = c.lo === 0n && c.hi === 0n ? null : run(code, pc + 1, end, cloneStack(st), inputEmpty);
        const skipped = mayBeZero(c) ? st : null;
        s = joinStack(taken, skipped);
        pc = end + 1;
        continue;
      }
      case Op.WHILE: {
        // 入れ子のループも、その先頭の状態の不動点を求めて扱う。抜けるのは条件が 0 でありうるときだけ
        const end = ins.target - 1; // 対応する END の位置
        let h: AStack = st;
        let converged = false;
        for (let iter = 0; iter < 100; iter++) {
          const c = topValue(h);
          if (c === undefined) break; // WHILE が必ずエラーになる
          if (c.lo === 0n && c.hi === 0n) {
            converged = true; // 本体には入らない
            break;
          }
          const inside = cloneStack(h);
          popIv(inside);
          const after = run(code, pc + 1, end, inside, inputEmpty);
          let joined = after === null ? h : joinStack(h, after)!;
          if (iter >= 3) joined = widenStack(h, joined);
          if (sameStack(joined, h)) {
            converged = true;
            break;
          }
          h = joined;
        }
        if (!converged) {
          const c = topValue(h);
          if (c !== undefined) throw new GiveUp();
        }
        const c = topValue(h);
        if (c === undefined || !mayBeZero(c)) {
          s = null; // 内側のループは正常に抜けない
        } else {
          const out = cloneStack(h);
          popIv(out);
          s = out;
        }
        pc = end + 1;
        continue;
      }
      case Op.END:
        break;
      default: {
        // 二項演算。結果は a のあった位置に置かれる
        // a と b がどちらも window にあって関係を持てば、a − b は定数に決まる（b は a のすぐ上にある）
        const bRel = w.length >= 2 ? w[w.length - 1]! : undefined;
        const aRel = w.length >= 2 ? w[w.length - 2]! : undefined;
        // a − b の区間（a は添字 i、b は添字 i + 1 にある）
        const diffIv = aRel !== undefined && bRel !== undefined ? add(addIv(aRel.off, negIv(bRel.off)), -1) : TOP;
        const diff = isPoint(diffIv) ? diffIv.lo : undefined;
        const bIv = popIv(st);
        const aVal = w[w.length - 1];
        const aIndex = aVal === undefined ? undefined : slotIndex(st, w.length - 1);
        const aIv = bIv === undefined ? undefined : popIv(st);
        if (aIv === undefined || bIv === undefined) {
          dead = true;
          break;
        }
        let r: Iv;
        // a = b のとき（差が 0）、a < b で a ≥ 0 のとき（差が負）は、DIV、MOD、MUL の結果が決まる
        const special =
          diff === 0n
            ? ins.op === Op.DIV
              ? exact(1n)
              : ins.op === Op.MOD
                ? exact(0n)
                : ins.op === Op.MUL
                  ? meetIv(mulIv(aIv, aIv), mk(0n, null, aIv.nz))
                  : undefined
            : diffIv.hi !== null && diffIv.hi < 0n && aIv.lo !== null && aIv.lo >= 0n
              ? ins.op === Op.DIV
                ? exact(0n)
                : ins.op === Op.MOD
                  ? aIv
                  : undefined
              : diffIv.lo !== null && diffIv.lo > 0n && bIv.lo !== null && bIv.lo >= 1n
                ? // a = b + d（d > 0）、b ≥ 1 なら ⌊a/b⌋ = 1 + ⌊d/b⌋ ≥ 1、a mod b = d mod b
                  ins.op === Op.DIV
                  ? mk(1n, diffIv.hi === null ? null : 1n + diffIv.hi / bIv.lo)
                  : ins.op === Op.MOD
                    ? modResult(bIv, diffIv)
                    : undefined
                : undefined;
        if (special !== undefined) {
          push(st, ivVal(special));
          break;
        }
        switch (ins.op) {
          case Op.ADD:
            r = addIv(aIv, bIv);
            break;
          case Op.SUB:
            r = meetIv(addIv(aIv, negIv(bIv)), diffIv);
            break;
          case Op.MUL:
            r = mulIv(aIv, bIv);
            break;
          case Op.EQ:
            r = diff === 0n ? exact(1n) : !contains0(diffIv) ? exact(0n) : eqResult(aIv, bIv);
            break;
          case Op.LT:
            r =
              diffIv.hi !== null && diffIv.hi < 0n
                ? exact(1n)
                : diffIv.lo !== null && diffIv.lo >= 0n
                  ? exact(0n)
                  : ltResult(aIv, bIv);
            break;
          case Op.MOD:
            r = modResult(bIv, aIv);
            break;
          default:
            r = divResult(aIv, bIv); // DIV
        }
        // 関係を持つ値 ± 定数は、関係も保ったまま積める（結果は a のあった位置に置かれる）
        if (aVal !== undefined && aIndex !== undefined && (ins.op === Op.ADD || ins.op === Op.SUB)) {
          // 結果は a のあった位置に置かれるので、関係は a の関係 ± b の区間になる
          push(st, { iv: r, off: addIv(aVal.off, ins.op === Op.ADD ? bIv : negIv(bIv)) });
        } else {
          push(st, ivVal(r));
        }
      }
    }
    if (dead) s = null;
    pc++;
  }
  return s;
}

/**
 * code は `WHILE 本体 END` を復号したもの、stack は繰り返しの先頭（WHILE が条件を下ろす直前）の具体的なスタック。
 * そこから先でループが正常に抜けないことを示せたら true、示せなければ false を返す。
 */
export function provesNoExit(code: Code[], stack: readonly bigint[], inputEmpty: boolean): boolean {
  if (code.length < 2 || code[0]!.op !== Op.WHILE || code[0]!.target !== code.length) return false;
  // 具体的なスタックのうち、どこまでを動かさない base にするかを変えて試す。
  // base が大きいほど PICK の行き先を正確に追えるが、本体が base まで下ろすと調べられなくなる。
  for (let k = 0; k <= Math.min(W, stack.length); k++) {
    if (provesFrom(code, stack, k, inputEmpty)) return true;
  }
  return false;
}

function provesFrom(code: Code[], stack: readonly bigint[], k: number, inputEmpty: boolean): boolean {
  let head: AStack = {
    base: stack.slice(0, stack.length - k),
    midCount: exact(0n),
    mid: null,
    window: [],
  };
  for (const v of stack.slice(stack.length - k)) push(head, ivVal(exact(v)));
  try {
    for (let iter = 0; iter < 200; iter++) {
      const cond = head.window.length > 0 ? valueAt(head.window[head.window.length - 1]!, slotIndex(head, head.window.length - 1)) : peekIv(head, 0);
      if (cond === undefined) return true; // WHILE が必ずエラーになる
      if (DEBUG) console.log(iter, JSON.stringify(head, (_, v) => (typeof v === "bigint" ? String(v) : v)), cond);
      if (mayBeZero(cond)) return false;
      const afterPop = cloneStack(head);
      popIv(afterPop);
      const next = run(code, 1, code.length - 1, afterPop, inputEmpty);
      if (next === null) return true; // 本体が必ずエラーになる
      let joined = joinStack(head, next)!;
      if (iter >= 3) joined = widenStack(head, joined);
      if (sameStack(joined, head)) return true; // 不動点で、条件は 0 でない
      head = joined;
    }
  } catch (e) {
    if (DEBUG) console.log("give up", (e as Error).stack?.split("\n")[1]);
    if (e instanceof GiveUp) return false;
    throw e;
  }
  return false;
}

/** テストのために区間の演算を出しておく。 */
export const intervalOps = { mk, divResult, mulIv, addIv, modResult, eqResult, ltResult };
