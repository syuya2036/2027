/**
 * ブラウザ（Chromium）で処理系を動かすテスト。先に npm run build で dist/ を作っておく。
 *
 *   npm run build && npm run test:browser
 *
 * リポジトリの根を静的に配信し、test/browser/index.html を開いて結果を受け取る。
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// Playwright は依存に入れず、環境に入っているものを使う（ブラウザの版と合わせるため）。
interface Page {
  on(event: "pageerror", f: (e: Error) => void): void;
  goto(url: string): Promise<unknown>;
  evaluate(expression: string): Promise<unknown>;
}
interface Browser {
  newPage(): Promise<Page>;
  close(): Promise<void>;
}
const { chromium } = createRequire(import.meta.url)("playwright") as { chromium: { launch(): Promise<Browser> } };

const root = new URL("../../", import.meta.url).pathname;
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".map": "application/json" };

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
  try {
    const file = path === "/" ? "test/browser/index.html" : path;
    const body = await readFile(join(root, file));
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as { port: number }).port;

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${port}/`);
  const results = (await page.evaluate("window.__results")) as Record<string, unknown>;
  console.log(results);
  assert.deepEqual(errors, []);
  assert.equal(results.error, undefined);
  assert.equal(results.sync, "2027");
  assert.equal(results.async, "stopped");
  assert.ok((results.ticks as number) >= 20, "メインスレッドのタイマーが止まっていた");
  assert.ok((results.frames as number) >= 10, "描画のフレームが止まっていた");
  assert.equal(results.worker, "Hello from a worker");
  assert.equal(results.workerChunks, "Hello from a worker");
  assert.equal(results.workerTimeout, "cancelled");
  assert.equal(results.workerAfter, "2027");
  assert.equal(results.workerError, "InvalidCharacter");
  console.log("ブラウザのテストは全て通った");
} finally {
  await browser.close();
  server.close();
}
