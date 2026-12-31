import { test } from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { assemble, createWorkerRunner, runAsync, RunCancelledError, type WorkerLike } from "../src/index.ts";

const FOREVER = assemble("1 WHILE 1 END");

test("runAsync は結果を返す", async () => {
  const r = await runAsync(assemble("6 7 MUL OUTNUM"));
  assert.equal(r.output, "42");
  assert.equal(r.status, "halted");
  const bad = await runAsync("2");
  assert.equal(bad.errorKind, "IncompleteInstruction");
});

test("runAsync は無限ループの間もイベントループを止めず、中断できる", async () => {
  let ticks = 0;
  const timer = setInterval(() => ticks++, 5);
  const controller = new AbortController();
  setTimeout(() => controller.abort(new Error("stop")), 100);
  await assert.rejects(runAsync(FOREVER, { signal: controller.signal, limits: { maxSteps: Infinity } }), /stop/);
  clearInterval(timer);
  assert.ok(ticks >= 5, `タイマーが ${ticks} 回しか動かなかった`);
});

test("runAsync も命令数の上限で止まる", async () => {
  const r = await runAsync(FOREVER, { limits: { maxSteps: 100_000 } });
  assert.equal(r.errorKind, "StepLimit");
});

/** src/worker.ts を Node の worker_threads で動かすための殻。 */
function spawnWorker(): WorkerLike {
  const workerUrl = new URL("../src/worker.ts", import.meta.url).href;
  const w = new Worker(
    `const { parentPort } = require("node:worker_threads");
     globalThis.postMessage = (m) => parentPort.postMessage(m);
     parentPort.on("message", (m) => globalThis.onmessage?.({ data: m }));
     import(${JSON.stringify(workerUrl)});`,
    { eval: true },
  );
  const like: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: (m) => w.postMessage(m),
    terminate: () => void w.terminate(),
  };
  w.on("message", (data) => like.onmessage?.({ data }));
  w.on("error", (e) => like.onerror?.(e));
  return like;
}

test("Worker で実行し、出力を少しずつ受け取る", async () => {
  const runner = createWorkerRunner(spawnWorker);
  try {
    const chunks: string[] = [];
    const r = await runner.run(assemble("3 DUP WHILE DUP OUTNUM 1 SUB DUP END DROP"), { onOutput: (s) => chunks.push(s) });
    assert.equal(r.status, "halted");
    assert.equal(r.output, "321");
    assert.equal(chunks.join(""), "321");
    const e = await runner.run("0021");
    assert.equal(e.error?.kind, "InvalidCharacter");
    const inp = await runner.run(assemble("INNUM INNUM ADD OUTNUM"), { input: "2000 27" });
    assert.equal(inp.output, "2027");
  } finally {
    runner.dispose();
  }
});

test("Worker の無限ループは時間切れで止め、次の実行は新しい Worker で行う", async () => {
  let spawned = 0;
  const runner = createWorkerRunner(() => {
    spawned++;
    return spawnWorker();
  });
  try {
    await assert.rejects(
      runner.run(FOREVER, { timeoutMs: 200, limits: { maxSteps: Infinity } }),
      RunCancelledError,
    );
    const r = await runner.run(assemble("1 2 ADD OUTNUM"));
    assert.equal(r.output, "3");
    assert.equal(spawned, 2);
  } finally {
    runner.dispose();
  }
});

test("Worker の実行は AbortSignal でも止められる", async () => {
  const runner = createWorkerRunner(spawnWorker);
  try {
    const controller = new AbortController();
    const p = runner.run(FOREVER, { signal: controller.signal, limits: { maxSteps: Infinity } });
    setTimeout(() => controller.abort(new Error("abort")), 100);
    await assert.rejects(p, /abort/);
  } finally {
    runner.dispose();
  }
});
