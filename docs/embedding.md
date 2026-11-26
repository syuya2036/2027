# ブラウザへの組み込み

処理系は外部のライブラリに依存しない ES モジュールで、ブラウザだけで動く。バックエンドは要らない。syuya2036/blog の `/tools` のようなページから呼び出す使い方を想定している。

## 1. 取り込み方

`npm run build` で `dist/` に JavaScript と型定義ができる。git の依存として入れると、インストールのときに `prepare` が `dist/` を作る。

```sh
pnpm add github:syuya2036/2027
```

```ts
import { run, runAsync, createWorkerRunner, assemble, disassemble } from "lang-2027";
```

`src/` の TypeScript をそのまま写して使うこともできる。その場合、`src/` の中の import は拡張子 `.ts` 付きで書いてあるので、取り込む側の tsconfig に `allowImportingTsExtensions` が要る。

## 2. 実行の 3 つの方法

| 方法 | 向いている場面 | 無限ループへの備え |
|---|---|---|
| `run(source, options)` | 短いプログラム、テスト | 命令数の上限（既定 10,000,000）で止まる |
| `runAsync(source, options)` | メインスレッドで動かしたいとき | 8ms ごとにイベントループへ制御を返す。`AbortSignal` で止められる |
| `createWorkerRunner(spawn)` | ユーザーが書いたプログラムを動かすページ | Worker で動かし、時間切れや中断のときは Worker ごと止める |

ユーザーが自由にプログラムを入力するページでは、Worker を使う方法を勧める。1 命令の計算が重い場合（巨大な整数の掛け算など）でも、画面が固まらない。

### 2.1 同期実行

```ts
const result = run("0022222022007770", { input: "" });
result.status; // "halted" | "error"
result.output; // "2027"
result.stack; // bigint[]
result.steps; // 実行した命令の数
result.error; // Lang2027Error | undefined（kind, message, position, instruction を持つ）
```

構文エラーも例外にはならず、`status: "error"` の結果として返る。

### 2.2 メインスレッドで少しずつ実行する

```ts
const controller = new AbortController();
stopButton.onclick = () => controller.abort();
const result = await runAsync(source, {
  input,
  signal: controller.signal,
  limits: { maxSteps: Infinity },
  onOutput: (chunk) => (outputArea.textContent += chunk),
});
```

中断すると、`signal.reason` で reject する。

### 2.3 Worker で実行する

Vite では `?worker` を付けて Worker のスクリプトを取り込める（Vite 6 でビルドし、Chromium で動くことを確かめた）。

```ts
import LangWorker from "lang-2027/worker?worker";
import { createWorkerRunner } from "lang-2027";

const runner = createWorkerRunner(() => new LangWorker());

const result = await runner.run(source, {
  input,
  timeoutMs: 5000, // 過ぎたら Worker を止めて RunCancelledError で reject する
  limits: { maxSteps: Infinity },
  onOutput: (chunk) => (outputArea.textContent += chunk),
});
runner.cancel(); // 実行中なら止める。次の run は新しい Worker で動く
runner.dispose(); // ページを離れるときに呼ぶ
```

バンドラを使わないときは `new Worker(new URL("./dist/worker.js", import.meta.url), { type: "module" })` で作る。Worker から返る結果では、エラーは `{ kind, message, position, instruction }` の形のただのオブジェクトになる。

## 3. 資源の上限

全ての実行の方法で `limits` を指定できる。

```ts
run(source, {
  limits: {
    maxSteps: 10_000_000, // 実行する命令の総数
    maxStackDepth: 1_000_000, // スタックの深さ
    maxIntegerBits: 65_536, // |v| < 2^65536
    maxOutputLength: 1_000_000, // 出力の長さ
  },
});
```

上限に達すると、`errorKind` が `StepLimit`、`StackLimit`、`IntegerLimit`、`OutputLimit` のどれかのエラーで止まる。言語仕様の実行時エラー（`StackUnderflow` など）とは種類の名前で区別できる。`Lang2027Error` の `isLimit` と `isSyntaxError` でも見分けられる。

## 4. そのほかの API

| 関数・値 | 内容 |
|---|---|
| `parse(source)` | 命令列に復号する。構文エラーなら `Lang2027Error` を投げる |
| `validate(source)` | 構文エラーがあればそれを返し、なければ `undefined` を返す |
| `Machine` | 1 命令ずつ（`step()`）または命令数を区切って（`run(n)`）実行する。ステップ実行の画面を作るときに使う |
| `assemble(text)` | 命令の名前で書いたアセンブリを 2027 のソースに変換する |
| `disassemble(source, { showCode })` | 2027 のソースをアセンブリに変換する |
| `encodeLiteral(n)`、`decodeLiteral(s)` | 数値リテラルの符号化と復号 |
| `OPS` | 命令表（符号、名前、スタック効果、説明）。命令の一覧の画面に使える |

## 5. ブラウザでの確認

`npm run build && npm run test:browser` は Chromium を起動し、`test/browser/index.html` で次のことを確かめる。

- `run` が 2027 を出力する
- `runAsync` で無限ループを 0.5 秒動かしている間も、`setInterval` と `requestAnimationFrame` が進む。`AbortSignal` で止まる
- Worker で実行した出力が少しずつ届く。無限ループは時間切れで止まり、次の実行は新しい Worker で動く
- Worker 側の構文エラーが結果として返る
