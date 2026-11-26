/**
 * 難解プログラミング言語 2027 の処理系。
 * ブラウザでも Node.js でも動き、外部のライブラリに依存しない。
 */

export { SYMBOLS, Op, OPS, OP_INFO, TRIE, buildTrie, opByMnemonic, tritOf } from "./code.ts";
export type { Group, Mnemonic, OpCode, OpInfo, TrieNode } from "./code.ts";
export { encodeLiteral, decodeLiteral, literalLength } from "./literal.ts";
export type { DecodedLiteral } from "./literal.ts";
export { parse, tokenize, validate } from "./decoder.ts";
export type { Instruction, Program } from "./decoder.ts";
export { Lang2027Error, SYNTAX_ERROR_KINDS, LIMIT_KINDS } from "./errors.ts";
export type { ErrorKind, LimitKind, RuntimeErrorKind, SyntaxErrorKind } from "./errors.ts";
export { Machine, run, resultOf, DEFAULT_LIMITS, floorDiv, floorMod, bitLength } from "./machine.ts";
export type { Limits, MachineOptions, RunOptions, RunResult, Status } from "./machine.ts";
export { runAsync, yieldToEventLoop } from "./async.ts";
export type { RunAsyncOptions } from "./async.ts";
export { assemble, disassemble, AssemblyError } from "./assembler.ts";
export type { DisassembleOptions } from "./assembler.ts";
export { createWorkerRunner, RunCancelledError } from "./worker-client.ts";
export type { WorkerLike, WorkerRunOptions, WorkerRunner } from "./worker-client.ts";
export type { SerializedError, SerializedResult, WorkerRequest, WorkerResponse } from "./protocol.ts";
