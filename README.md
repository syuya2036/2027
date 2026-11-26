# 2027

0、2、7 の 3 文字だけで書く難解プログラミング言語と、その処理系。2027 年の年始企画として作った。

```
0022222022007770
```

これは 2027 と出力するプログラムで、同じことをするプログラムの中で最も短い（16 文字）。

## 特徴

- 命令は三進語頭符号で、区切り文字なしで並べる。23 個の命令の符号は 2 文字か 3 文字で、クラフトの和はちょうど 1 になる
- 1 文字目が命令の種類を表す。0 は値を作る命令、2 は二項演算、7 は値を消費する命令と制御である
- 数値リテラルは {0, 2}* 7 の形で、自然数と一対一に対応する（全単射 2 進記数法）
- 計算モデルはスタックマシンで、値は上限のない整数である。チューリング完全であることを証明した
- 処理系は依存のない TypeScript で、ブラウザでも Node.js でも動く。無限ループでも画面を止めない実行の方法がある
- 2027 を出力する最短のプログラムを、2 つの独立な方法による網羅的な検査で求めた

## 命令

| 符号 | 命令 | | 符号 | 命令 | | 符号 | 命令 |
|---|---|---|---|---|---|---|---|
| `00` | PUSH n | | `20` | ADD | | `700` | IF |
| `020` | DUP | | `220` | MUL | | `702` | WHILE |
| `022` | OVER | | `222` | DIV | | `707` | END |
| `027` | PICK | | `227` | MOD | | `720` | SWAP |
| `070` | INNUM | | `270` | SUB | | `722` | ROT |
| `072` | INCHR | | `272` | EQ | | `727` | ROLL |
| `077` | DEPTH | | `277` | LT | | `770` | OUTNUM |
| | | | | | | `772` | OUTCHR |
| | | | | | | `777` | DROP |

PUSH の後には数値リテラルが続く。リテラル w7 の値は w の 0 を 0、2 を 1 と読んだ 2 進数の先頭に 1 を付けた数から 1 を引いたものである。`7` は 0、`07` は 1、`27` は 2、`22222022007` は 2027 を表す。

```
10 DUP WHILE DUP OUTNUM 1 SUB DUP END DROP
```

は 10 から 1 までを続けて出力するアセンブリで、2027 のソースでは次のようになる。

```
0002270207020207700007270020707777
```

## 使い方

Node.js 22.18 以降が要る。

```sh
npm install
node bin/2027.ts run examples/hello.2027
node bin/2027.ts run examples/factorial.2027 --input 30
node bin/2027.ts run -e 0022222022007770
node bin/2027.ts asm examples/fizzbuzz.asm       # アセンブリを 2027 に変換する
node bin/2027.ts disasm examples/primes.2027     # 2027 をアセンブリに変換する
node bin/2027.ts encode 12345                    # PUSH 12345 の符号
```

ブラウザやほかのプログラムから呼ぶ方法は [docs/embedding.md](docs/embedding.md) にある。

```ts
import { run } from "lang-2027";
run("0022222022007770").output; // "2027"
```

## テストと検証

```sh
npm test                                  # 単体テスト（node:test）
npm run typecheck
npm run build && npm run test:browser     # Chromium での動作確認（Playwright）
node tools/search.ts --max 16             # 最短プログラムの探索
node tools/bruteforce.ts --max 16         # 総当たりによる検算（5〜6 分）
node tools/analyze.ts                     # クラフトの和、符号の数、命令の頻度
```

## 文書

| 文書 | 内容 |
|---|---|
| [docs/spec.md](docs/spec.md) | 言語仕様書 |
| [docs/design.md](docs/design.md) | 命令の選び方と符号の割り当ての根拠 |
| [docs/proofs.md](docs/proofs.md) | 語頭符号、クラフトの不等式、一意復号性、リテラルの自己区切り性、チューリング完全性の証明 |
| [docs/search.md](docs/search.md) | 最短プログラムの探索の方法と結果、最短性の証明 |
| [docs/embedding.md](docs/embedding.md) | ブラウザへの組み込み方と API |

## ディレクトリ

```
src/        処理系（命令表と三分木、リテラル、復号器、仮想機械、アセンブラ、非同期実行、Worker）
bin/        コマンドラインの入口
examples/   サンプルプログラム（.asm がアセンブリ、.2027 が変換したソース）
tools/      最短プログラムの探索、総当たりの検算、符号の分析、ミンスキー機械の翻訳
test/       テスト（test/browser はブラウザでのテスト）
results/    探索と分析の出力
docs/       文書
```

## サンプル

| ファイル | 内容 |
|---|---|
| `2027` | 2027 を出力する（最短） |
| `hello` | Hello, world! |
| `cat` | 入力をそのまま出力する |
| `reverse` | 入力を逆順に出力する |
| `factorial` | n! |
| `fibonacci` | フィボナッチ数列 |
| `fizzbuzz` | 1 から 100 までの FizzBuzz |
| `primes` | n 以下の素数 |
| `gcd` | 最大公約数 |
| `sum` | 整数の合計 |
| `collatz` | コラッツ数列 |
| `power` | 2 の 256 乗 |

## 最短性について

空の入力で 2027 と出力して正常に停止するプログラムは、16 文字の `0022222022007770` が最短で、16 文字のものはこれ 1 つしかない。長さ 16 以下の全ての文字列 64,570,080 本を参照処理系で実行した総当たりと、機械の状態を頂点とするグラフの最短路探索とで、同じ結果になった。定め方と証明は [docs/search.md](docs/search.md) にある。
