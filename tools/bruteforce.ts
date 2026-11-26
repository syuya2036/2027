/**
 * 総当たりによる検算。
 *
 * {0,2,7} 上の長さ 1 から N までの文字列を全て（3 + 9 + … + 3^N 本）作り、
 * 参照処理系（src/ の parse と Machine）でそのまま実行して、目標を出力して正常に停止するものを数える。
 * 探索（tools/search.ts）の枝刈りや支配の議論には一切頼らないので、探索の結果の独立な検算になる。
 *
 *   node tools/bruteforce.ts [--target 2027] [--max 15] [--workers 4]
 *
 * 各プログラムの分類:
 *   syntax       構文エラー
 *   noOutput     出力命令を含まない（目標が空でない限り解でない）
 *   runtime      実行時エラーで停止した
 *   wrong        正常に停止したが出力が目標と違う
 *   pruned       出力が目標の接頭辞でなくなった（以後どうなっても解でない）
 *   cycle        WHILE の時点で完全に同じ状態が再び現れた（停止しない）
 *   solution     目標を出力して正常に停止した
 *   unresolved   上の全てに当てはまらない（あれば一覧を出す）
 */

import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { cpus } from "node:os";
import { CATEGORIES, classify, type Category } from "./bruteforce-core.ts";

interface Job {
  length: number;
  /** 先頭の数文字を固定して仕事を分ける。 */
  prefix: string;
}

interface JobResult {
  length: number;
  counts: Record<Category, number>;
  solutions: string[];
  unresolved: string[];
}

const SYMBOLS = ["0", "2", "7"];

function runJob(job: Job, target: string): JobResult {
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  const solutions: string[] = [];
  const unresolved: string[] = [];
  const rest = job.length - job.prefix.length;
  const total = 3 ** rest;
  const digits = new Array<number>(rest).fill(0);
  for (let k = 0; k < total; k++) {
    let s = job.prefix;
    for (let d = 0; d < rest; d++) s += SYMBOLS[digits[d]!];
    const c = classify(s, target);
    counts[c]++;
    if (c === "solution") solutions.push(s);
    if (c === "unresolved") unresolved.push(s);
    for (let d = rest - 1; d >= 0; d--) {
      if (++digits[d]! < 3) break;
      digits[d] = 0;
    }
  }
  return { length: job.length, counts, solutions, unresolved };
}

if (!isMainThread) {
  const { target } = workerData as { target: string };
  parentPort!.on("message", (job: Job | null) => {
    if (job === null) process.exit(0);
    parentPort!.postMessage(runJob(job, target));
  });
} else {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const target = arg("--target") ?? "2027";
  const maxLength = Number(arg("--max") ?? "15");
  const workers = Number(arg("--workers") ?? String(cpus().length));
  const t0 = Date.now();

  const jobs: Job[] = [];
  for (let len = 1; len <= maxLength; len++) {
    const fixed = Math.max(0, Math.min(len, len - 8));
    const prefixes = fixed === 0 ? [""] : allStrings(fixed);
    for (const prefix of prefixes) jobs.push({ length: len, prefix });
  }

  const perLength = new Map<number, JobResult>();
  let next = 0;
  let running = 0;
  await new Promise<void>((resolve) => {
    for (let w = 0; w < workers; w++) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { target } });
      const feed = () => {
        if (next < jobs.length) {
          worker.postMessage(jobs[next++]);
        } else {
          worker.postMessage(null);
          if (--running === 0) resolve();
        }
      };
      worker.on("message", (r: JobResult) => {
        const acc = perLength.get(r.length);
        if (acc === undefined) perLength.set(r.length, r);
        else {
          for (const c of CATEGORIES) acc.counts[c] += r.counts[c];
          acc.solutions.push(...r.solutions);
          acc.unresolved.push(...r.unresolved);
        }
        feed();
      });
      worker.on("error", (e) => {
        throw e;
      });
      running++;
      feed();
    }
  });

  console.log(`目標 ${JSON.stringify(target)}、長さ 1〜${maxLength} の全ての文字列（入力は空）`);
  console.log(["長さ", ...CATEGORIES].map((h) => h.padStart(10)).join(""));
  let unresolvedTotal = 0;
  for (let len = 1; len <= maxLength; len++) {
    const r = perLength.get(len)!;
    console.log([String(len), ...CATEGORIES.map((c) => String(r.counts[c]))].map((x) => x.padStart(10)).join(""));
    unresolvedTotal += r.counts.unresolved;
  }
  for (let len = 1; len <= maxLength; len++) {
    const r = perLength.get(len)!;
    for (const s of r.solutions.sort()) console.log(`解（長さ ${len}）: ${s}`);
    for (const s of r.unresolved.sort()) console.log(`未解決（長さ ${len}）: ${s}`);
  }
  console.log(`未解決 ${unresolvedTotal} 本、経過 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
}

function allStrings(len: number): string[] {
  let out = [""];
  for (let i = 0; i < len; i++) out = out.flatMap((p) => SYMBOLS.map((c) => p + c));
  return out;
}
