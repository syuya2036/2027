/** 総当たりで 1 本のプログラムを分類する（tools/bruteforce.ts とテストが使う）。 */

import { Lang2027Error, Machine, Op, parse } from "../src/index.ts";

export type Category = "syntax" | "noOutput" | "runtime" | "wrong" | "pruned" | "cycle" | "solution" | "unresolved";
export const CATEGORIES: Category[] = ["syntax", "noOutput", "runtime", "wrong", "pruned", "cycle", "solution", "unresolved"];

const STEP_LIMIT = 10_000;
const CYCLE_STEP_LIMIT = 1_000_000;

class Pruned extends Error {}

export function classify(source: string, target: string): Category {
  let program;
  try {
    program = parse(source);
  } catch (e) {
    if (e instanceof Lang2027Error) return "syntax";
    throw e;
  }
  if (target !== "" && !program.instructions.some((i) => i.op === Op.OUTNUM || i.op === Op.OUTCHR)) {
    return "noOutput";
  }
  let output = "";
  const onOutput = (s: string) => {
    output += s;
    if (!target.startsWith(output)) throw new Pruned();
  };
  const limits = { maxSteps: CYCLE_STEP_LIMIT, maxStackDepth: 1_000_000, maxIntegerBits: 1 << 20 };
  const m = new Machine(program, { limits, onOutput });
  try {
    m.run(STEP_LIMIT);
    if (m.status === "paused") {
      // 長く回るものは、WHILE に来るたびに状態を記録して繰り返しを探す。
      const seen = new Set<string>();
      const code = program.instructions;
      while (m.status === "paused") {
        const ins = code[m.pc];
        if (ins !== undefined && ins.op === Op.WHILE) {
          const key = `${m.pc}|${output}|${m.stack.join(",")}`;
          if (seen.has(key)) return "cycle";
          seen.add(key);
        }
        m.run(1);
      }
    }
  } catch (e) {
    if (e instanceof Pruned) return "pruned";
    throw e;
  }
  if (m.status === "halted") return m.output === target ? "solution" : "wrong";
  if (m.error !== undefined && m.error.isLimit) return "unresolved";
  return "runtime";
}

