/**
 * 最短プログラム探索の中核。
 *
 * 2027 のプログラムは文（statement）の列である。
 *
 *   文 ::= 単純命令 | WHILE 文* END | IF 文* END
 *
 * 最上位の文の列 S1 S2 … Sn は前から順に一度ずつ実行されるので、状態 σ =（スタック, 出力, 入力の位置）は
 * σ0 → σ1 → … → σn と移る。各 σi は直前の状態と Si だけで決まる（決定性）。
 * そこで「状態を頂点、文を辺、文の文字数を辺の重み」とするグラフの上で、初期状態から
 * 「出力が目標に一致する状態」までの最短路を求めれば、それが最短プログラムになる。
 *
 * 枝刈りの根拠（詳しくは docs/search.md）:
 *   - 等価状態の併合: 同じ状態に着いた接頭辞は、以後の振る舞いが同じなので、短いほうだけ残せばよい
 *   - 出力の単調性: 出力は追記しかされないので、目標の接頭辞でなくなった状態からは解に届かない
 *   - 残りの下限: 出力が目標に一致していない状態からは、少なくとも出力命令 1 つ（3 文字）が要る
 *   - 最上位の IF の排除: 最上位の IF B END は DROP B（3 文字短い）と同じ状態に着く
 *   - 最上位の空回りの WHILE の排除: 条件が 0 の WHILE B END は DROP と同じ状態に着く
 *
 * ループは本体を全て列挙して実際に回す。停止しないことは、機械の状態が完全に一致して再び現れたこと
 * （決定的な系なので、そこから先は同じ繰り返しになる）によって証明する。
 * 上限まで回しても停止も繰り返しも確かめられなかったものは「未解決」として報告し、結論から除かない。
 */

import { OP_INFO, Op, OPS, encodeLiteral, floorDiv, floorMod, literalLength, parse, type OpCode } from "../src/index.ts";

export interface SearchOptions {
  /** 出力の目標。 */
  target: string;
  /** 探す長さの上限（文字数）。 */
  maxLength: number;
  /** 標準入力。既定は空。 */
  input?: string;
  /** INNUM / INCHR を使わない。 */
  noInput?: boolean;
  /** 使わない命令（たとえば ["PUSH"] でリテラルを禁じる）。 */
  forbid?: readonly string[];
  /** 1 つのループを回す命令数の上限。 */
  loopStepLimit?: number;
  /** 進み具合を知らせる。 */
  onProgress?: (message: string) => void;
}

export interface MachineState {
  stack: bigint[];
  out: string;
  inPos: number;
}

/** ループを回した結果の分類。 */
export type LoopOutcome = "exit" | "error" | "pruned" | "cycle" | "translated" | "unresolved";

export interface Unresolved {
  /** そのループに入る直前までのプログラム（の一つ）。 */
  prefix: string;
  loop: string;
  /** このループを通る解があるとしたら、その長さの下限。 */
  lowerBound: number;
  stack: string;
  out: string;
}

export interface SearchResult {
  target: string;
  maxLength: number;
  /** 見つかった最短の長さ。上限までに解がなければ undefined。 */
  shortest: number | undefined;
  /** 最短の長さの解を全て。 */
  solutions: string[];
  /** 長さ（費用）ごとの状態の数。 */
  statesByCost: number[];
  /** 評価したループの数と、その結果の内訳。 */
  loops: Record<LoopOutcome, number>;
  /** 回すまでもなく除いたループ（出力命令を含まず、ループの後の出力命令が上限に収まらない）の数。 */
  loopsSkipped: number;
  unresolved: Unresolved[];
  /** 最短性の主張が成り立つか（最短の長さ未満で未解決のループがないか）。 */
  complete: boolean;
  elapsedMs: number;
}

interface Node {
  state: MachineState;
  cost: number;
  /** 同じ費用で着いた直前の状態と、そこから来た文。 */
  preds: Array<[string, string]>;
}

const C = (op: OpCode) => OP_INFO[op]!.code;
const WHILE_CODE = C(Op.WHILE);
const END_CODE = C(Op.END);
const OUTPUT_COST = Math.min(C(Op.OUTNUM).length, C(Op.OUTCHR).length);

export function stateKey(s: MachineState): string {
  return `${s.inPos}|${s.out.length}|${s.out}|${s.stack.join(",")}`;
}

const WHITESPACE = new Set([0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20]);

/**
 * 単純命令を 1 つ実行する（言語仕様どおり。処理系の資源制限は設けない）。
 * 実行時エラーなら undefined。stack はその場で書き換える。
 */
export function applySimple(op: OpCode, value: bigint, s: MachineState, input: number[]): boolean {
  const st = s.stack;
  const n = st.length;
  switch (op) {
    case Op.PUSH:
      st.push(value);
      return true;
    case Op.DUP:
      if (n < 1) return false;
      st.push(st[n - 1]!);
      return true;
    case Op.OVER:
      if (n < 2) return false;
      st.push(st[n - 2]!);
      return true;
    case Op.PICK: {
      if (n < 1) return false;
      const k = st.pop()!;
      if (k < 0n || k >= BigInt(n - 1)) return false;
      st.push(st[n - 2 - Number(k)]!);
      return true;
    }
    case Op.ROLL: {
      if (n < 1) return false;
      const k = st.pop()!;
      if (k < 0n || k >= BigInt(n - 1)) return false;
      if (k > 0n) st.push(st.splice(n - 2 - Number(k), 1)[0]!);
      return true;
    }
    case Op.INNUM: {
      let p = s.inPos;
      while (p < input.length && WHITESPACE.has(input[p]!)) p++;
      let neg = false;
      if (p < input.length && (input[p] === 0x2b || input[p] === 0x2d)) {
        neg = input[p] === 0x2d;
        p++;
      }
      const d0 = p;
      while (p < input.length && input[p]! >= 0x30 && input[p]! <= 0x39) p++;
      if (p === d0) return false;
      const v = BigInt(String.fromCodePoint(...input.slice(d0, p)));
      st.push(neg ? -v : v);
      s.inPos = p;
      return true;
    }
    case Op.INCHR:
      if (s.inPos < input.length) st.push(BigInt(input[s.inPos++]!));
      else st.push(-1n);
      return true;
    case Op.DEPTH:
      st.push(BigInt(n));
      return true;
    case Op.SWAP: {
      if (n < 2) return false;
      const x = st[n - 1]!;
      st[n - 1] = st[n - 2]!;
      st[n - 2] = x;
      return true;
    }
    case Op.ROT:
      if (n < 3) return false;
      st.push(st.splice(n - 3, 1)[0]!);
      return true;
    case Op.OUTNUM:
      if (n < 1) return false;
      s.out += st.pop()!.toString();
      return true;
    case Op.OUTCHR: {
      if (n < 1) return false;
      const c = st.pop()!;
      if (c < 0n || c > 0x10ffffn || (c >= 0xd800n && c <= 0xdfffn)) return false;
      s.out += String.fromCodePoint(Number(c));
      return true;
    }
    case Op.DROP:
      if (n < 1) return false;
      st.pop();
      return true;
    default: {
      // 二項演算
      if (n < 2) return false;
      const b = st.pop()!;
      const a = st.pop()!;
      let r: bigint;
      switch (op) {
        case Op.ADD:
          r = a + b;
          break;
        case Op.SUB:
          r = a - b;
          break;
        case Op.MUL:
          r = a * b;
          break;
        case Op.DIV:
          if (b === 0n) return false;
          r = floorDiv(a, b);
          break;
        case Op.MOD:
          if (b === 0n) return false;
          r = floorMod(a, b);
          break;
        case Op.EQ:
          r = a === b ? 1n : 0n;
          break;
        case Op.LT:
          r = a < b ? 1n : 0n;
          break;
        default:
          throw new Error(`単純命令でない: ${OP_INFO[op]!.mnemonic}`);
      }
      st.push(r);
      return true;
    }
  }
}

interface Compiled {
  op: OpCode;
  value: bigint;
  target: number;
}

function compile(source: string): Compiled[] {
  return parse(source).instructions.map((i) => ({ op: i.op, value: i.value, target: i.target }));
}

/** 命令が触れるスタックの深さ（先頭から数えていくつ目までを読む・書くか）。 */
function accessDepth(op: OpCode, st: bigint[]): number {
  switch (op) {
    case Op.PUSH:
    case Op.INNUM:
    case Op.INCHR:
    case Op.DEPTH:
    case Op.END:
      return 0;
    case Op.DUP:
    case Op.OUTNUM:
    case Op.OUTCHR:
    case Op.DROP:
    case Op.IF:
    case Op.WHILE:
      return 1;
    case Op.ROT:
      return 3;
    case Op.PICK:
    case Op.ROLL: {
      // 深さ k を下ろし、さらに k 番目を読む。k が不正ならどのみちエラーになる。
      const k = st[st.length - 1];
      return k !== undefined && k >= 0n && k < BigInt(st.length - 1) ? Number(k) + 2 : st.length;
    }
    default:
      // OVER, SWAP と二項演算
      return 2;
  }
}

interface Snapshot {
  pc: number;
  stack: bigint[];
  out: string;
  inPos: number;
  /** この時点から後に触れたスタックの最も低い添字。 */
  low: number;
  /** この時点から後に DEPTH を実行したか。 */
  sawDepth: boolean;
}

/** 平行移動した繰り返しを調べるために残しておく、直近の WHILE の時点の数。 */
const RECENT = 16;
/** これより深いスタックは、完全一致の繰り返しの表に入れない（文字列にするのが重いので）。 */
const EXACT_MAX_DEPTH = 256;

/**
 * 命令列を状態 s から実行する（ループ用）。s はその場で書き換える。
 *
 * 停止しないことは次の 2 つのどちらかで証明する。どちらも WHILE に来た時点を比べる。
 *
 *   cycle:      完全に同じ状態（pc, スタック, 出力, 入力の位置）が再び現れた
 *   translated: 時点 i から j までの区間が、スタックの添字 a より下に触れず、DEPTH も出力も入力もせず、
 *               j のスタックの [a+Δ, 高さ) が i のスタックの [a, 高さ) と一致した（Δ = 高さの差 ≥ 0）。
 *               このとき j からの区間は i からの区間を Δ だけずらしてなぞるので、同じことが永遠に続く
 */
export function execute(
  code: Compiled[],
  s: MachineState,
  input: number[],
  target: string,
  stepLimit: number,
): LoopOutcome {
  const seen = new Set<string>();
  const recent: Snapshot[] = [];
  const st = s.stack;
  let pc = 0;
  let steps = 0;
  while (pc < code.length) {
    if (steps++ >= stepLimit) return "unresolved";
    const ins = code[pc]!;
    if (ins.op === Op.WHILE) {
      const n = st.length;
      if (n <= EXACT_MAX_DEPTH) {
        const key = `${pc}|${stateKey(s)}`;
        if (seen.has(key)) return "cycle";
        seen.add(key);
      }
      for (const sn of recent) {
        const delta = n - sn.stack.length;
        if (sn.pc !== pc || delta < 0 || sn.out !== s.out || sn.inPos !== s.inPos) continue;
        if (sn.sawDepth && delta !== 0) continue;
        const a = Math.min(sn.low, sn.stack.length);
        let same = true;
        for (let k = a; k < sn.stack.length; k++) {
          if (sn.stack[k] !== st[k + delta]) {
            same = false;
            break;
          }
        }
        if (same) return delta === 0 ? "cycle" : "translated";
      }
      recent.push({ pc, stack: [...st], out: s.out, inPos: s.inPos, low: n, sawDepth: false });
      if (recent.length > RECENT) recent.shift();
    }
    const depth = accessDepth(ins.op, st);
    if (depth > 0) {
      const idx = st.length - depth;
      for (const sn of recent) if (idx < sn.low) sn.low = idx;
    }
    if (ins.op === Op.DEPTH) for (const sn of recent) sn.sawDepth = true;
    switch (ins.op) {
      case Op.WHILE:
      case Op.IF:
        if (st.length < 1) return "error";
        pc = st.pop()! !== 0n ? pc + 1 : ins.target;
        break;
      case Op.END:
        pc = ins.target >= 0 ? ins.target : pc + 1;
        break;
      default: {
        const before = s.out.length;
        if (!applySimple(ins.op, ins.value, s, input)) return "error";
        if (s.out.length !== before && !target.startsWith(s.out)) return "pruned";
        pc++;
      }
    }
  }
  return "exit";
}

/** 長さ len のブロック本体（文の列）を全て返す。 */
export function bodiesOfLength(len: number, allowed: (op: OpCode) => boolean): string[] {
  const result: string[] = [];
  const symbols = ["0", "2", "7"];
  const rec = (prefix: string) => {
    if (prefix.length === len) {
      try {
        const p = parse(prefix);
        if (p.instructions.every((i) => allowed(i.op))) result.push(prefix);
      } catch {
        // 構文エラーの列は本体にならない
      }
      return;
    }
    for (const c of symbols) rec(prefix + c);
  };
  rec("");
  return result;
}

export function search(options: SearchOptions): SearchResult {
  const t0 = Date.now();
  const { target, maxLength } = options;
  const input = Array.from(options.input ?? "", (c) => c.codePointAt(0)!);
  const loopStepLimit = options.loopStepLimit ?? 100_000;
  const forbidden = new Set((options.forbid ?? []).map((m) => m.toUpperCase()));
  const allowed = (op: OpCode) =>
    !(options.noInput && (op === Op.INNUM || op === Op.INCHR)) && !forbidden.has(OP_INFO[op]!.mnemonic);
  const simpleOps = OPS.filter(
    (o) => o.op !== Op.PUSH && o.op !== Op.IF && o.op !== Op.WHILE && o.op !== Op.END && allowed(o.op),
  );

  const nodes = new Map<string, Node>();
  const buckets: string[][] = Array.from({ length: maxLength + 1 }, () => []);
  const loops: Record<LoopOutcome, number> = { exit: 0, error: 0, pruned: 0, cycle: 0, translated: 0, unresolved: 0 };
  const unresolved: Array<Unresolved & { cost: number }> = [];
  let loopsSkipped = 0;

  const isGoal = (s: MachineState) => s.out === target;
  /** 状態 s から目標に届くのに最低限要る文字数。 */
  const lowerBound = (s: MachineState) => (isGoal(s) ? 0 : OUTPUT_COST);

  const start: MachineState = { stack: [], out: "", inPos: 0 };
  const startKey = stateKey(start);
  nodes.set(startKey, { state: start, cost: 0, preds: [] });
  buckets[0]!.push(startKey);

  function relax(fromKey: string, s: MachineState, cost: number, stmt: string): void {
    if (!target.startsWith(s.out)) return;
    if (cost + lowerBound(s) > maxLength) return;
    const key = stateKey(s);
    const node = nodes.get(key);
    if (node === undefined) {
      nodes.set(key, { state: s, cost, preds: [[fromKey, stmt]] });
      buckets[cost]!.push(key);
    } else if (cost < node.cost) {
      node.cost = cost;
      node.preds = [[fromKey, stmt]];
      buckets[cost]!.push(key);
    } else if (cost === node.cost) {
      node.preds.push([fromKey, stmt]);
    }
  }

  // ループの本体は長さごとに一度だけ列挙しておく。
  const bodyCache = new Map<number, Array<{ body: string; code: Compiled[]; hasOutput: boolean }>>();
  const bodies = (len: number) => {
    let list = bodyCache.get(len);
    if (list === undefined) {
      list = bodiesOfLength(len, allowed).map((body) => {
        const code = compile(WHILE_CODE + body + END_CODE);
        return { body, code, hasOutput: code.some((i) => i.op === Op.OUTNUM || i.op === Op.OUTCHR) };
      });
      bodyCache.set(len, list);
    }
    return list;
  };

  function anyPrefix(key: string): string {
    let out = "";
    let k = key;
    for (;;) {
      const node = nodes.get(k)!;
      const p = node.preds[0];
      if (p === undefined) return out;
      out = p[1] + out;
      k = p[0];
    }
  }

  let goalCost: number | undefined;
  const statesByCost: number[] = [];
  for (let cost = 0; cost <= maxLength; cost++) {
    if (goalCost !== undefined && cost > goalCost) break;
    let count = 0;
    for (const key of buckets[cost]!) {
      const node = nodes.get(key)!;
      if (node.cost !== cost) continue; // 後でより短い路が見つかった
      count++;
      const s = node.state;
      if (isGoal(s)) {
        goalCost ??= cost;
        continue; // 解からさらに伸ばしても、それより短い解は出ない
      }
      const room = maxLength - cost;
      // PUSH n
      for (let n = 0n; allowed(Op.PUSH); n++) {
        const len = C(Op.PUSH).length + literalLength(n);
        if (len + OUTPUT_COST > room) break;
        relax(key, { stack: [...s.stack, n], out: s.out, inPos: s.inPos }, cost + len, C(Op.PUSH) + encodeLiteral(n));
      }
      // その他の単純命令
      for (const info of simpleOps) {
        const len = info.code.length;
        if (len > room) continue;
        const next: MachineState = { stack: [...s.stack], out: s.out, inPos: s.inPos };
        if (applySimple(info.op, 0n, next, input)) relax(key, next, cost + len, info.code);
      }
      // WHILE B END（条件が 0 でないときだけ。0 なら DROP に負ける）
      const top = s.stack[s.stack.length - 1];
      if (top !== undefined && top !== 0n) {
        const frame = WHILE_CODE.length + END_CODE.length;
        for (let len = 0; frame + len <= room; len++) {
          for (const { body, code, hasOutput } of bodies(len)) {
            // 本体に出力命令がなければ、ループの後に出力命令が少なくとも 1 つ要る。
            if (!hasOutput && cost + frame + len + OUTPUT_COST > maxLength) {
              loopsSkipped++;
              continue;
            }
            const next: MachineState = { stack: [...s.stack], out: s.out, inPos: s.inPos };
            const outcome = execute(code, next, input, target, loopStepLimit);
            loops[outcome]++;
            const stmt = WHILE_CODE + body + END_CODE;
            if (outcome === "exit") relax(key, next, cost + stmt.length, stmt);
            else if (outcome === "unresolved") {
              const lowerBound = cost + stmt.length + (hasOutput ? 0 : OUTPUT_COST);
              unresolved.push({ cost, lowerBound, prefix: anyPrefix(key), loop: stmt, stack: s.stack.join(" "), out: s.out });
            }
          }
        }
      }
    }
    statesByCost[cost] = count;
    options.onProgress?.(`費用 ${cost}: 状態 ${count}`);
  }

  // 最短の解を全て組み立てる。
  const solutions: string[] = [];
  if (goalCost !== undefined) {
    const goals = buckets[goalCost]!.filter((k) => {
      const n = nodes.get(k)!;
      return n.cost === goalCost && isGoal(n.state);
    });
    const unfold = (key: string, suffix: string) => {
      const node = nodes.get(key)!;
      if (node.preds.length === 0) {
        solutions.push(suffix);
        return;
      }
      for (const [prev, stmt] of node.preds) unfold(prev, stmt + suffix);
    };
    for (const g of new Set(goals)) unfold(g, "");
    solutions.sort();
  }

  // 未解決のループのうち、それを通る解の長さが最短の長さ以下になりうるものが 1 つでもあれば、
  // その先に短い解（または同じ長さの別の解）が隠れているかもしれないので、結論は確定しない。
  const bound = goalCost ?? maxLength;
  const complete = unresolved.every((u) => u.lowerBound > bound);

  return {
    target,
    maxLength,
    shortest: goalCost,
    solutions,
    statesByCost,
    loops,
    loopsSkipped,
    unresolved: unresolved.map(({ cost: _c, ...u }) => u),
    complete,
    elapsedMs: Date.now() - t0,
  };
}
