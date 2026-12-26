import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrexCodeDatabase } from '@brexcode/database';
import { describe, expect, it } from 'vitest';
import { CodebaseIndexer, extractTreeSitterChunks, parseSourceWithTreeSitter } from './index.js';

describe('CodebaseIndexer incremental indexing', () => {
  it('parses TypeScript, Rust, and Python AST declarations via Tree-sitter WASM', async () => {
    const tsAst = await parseSourceWithTreeSitter(
      'typescript',
      `import { db } from './db';\nexport class AuthService {\n  verify(tok: string) { return tok.length > 0; }\n}\nexport async function loginUser() { return true; }\n`
    );
    expect(tsAst.usedTreeSitter).toBe(true);
    expect(tsAst.imports).toContain('./db');
    expect(tsAst.symbols.map((s) => s.name)).toEqual(expect.arrayContaining(['AuthService', 'loginUser']));

    const rsAst = await parseSourceWithTreeSitter(
      'rust',
      `use std::io;\npub struct TokenValidator {}\npub fn check_token() -> bool { true }\n`
    );
    expect(rsAst.usedTreeSitter).toBe(true);
    expect(rsAst.symbols.map((s) => s.name)).toEqual(expect.arrayContaining(['TokenValidator', 'check_token']));

    const pyAst = await parseSourceWithTreeSitter(
      'python',
      `def verify_session(sid):\n    return sid is not None\n`
    );
    expect(pyAst.usedTreeSitter).toBe(true);
    expect(pyAst.symbols.map((s) => s.name)).toContain('verify_session');

    const chunked = await extractTreeSitterChunks({
      fileId: 'f1',
      workspaceId: 'w1',
      relativePath: 'src/auth.ts',
      language: 'typescript',
      content: 'export function alpha() { return 1; }\nexport function beta() { return 2; }\n',
    });
    expect(chunked.chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunked.chunks[0]?.symbolName).toBe('alpha');
  });

  it('supports async Tree-sitter indexing, embedding invalidation on model change, and cancellation', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-ts-idx-'));
    const db = new BrexCodeDatabase(':memory:');
    try {
      fs.writeFileSync(path.join(tmp, 'one.ts'), 'export function oneFn() { return 1; }\n');
      fs.writeFileSync(path.join(tmp, 'two.ts'), 'export function twoFn() { return 2; }\n');

      const indexer = new CodebaseIndexer(db);
      let activeEmbedModel = 'embed-v1';
      const first = await indexer.indexWorkspaceAsync(tmp, {
        embedTexts: async (texts) => ({
          modelId: activeEmbedModel,
          vectors: texts.map(() => [1, 0, 0]),
        }),
      });
      expect(first.treeSitterFiles).toBe(2);
      expect(first.embeddedChunks).toBeGreaterThanOrEqual(2);
      expect(db.getEmbeddingMetadata(first.workspaceId)?.modelId).toBe('embed-v1');

      // Re-index with new embedding model & file change -> invalidates old vectors cleanly
      activeEmbedModel = 'embed-v2';
      fs.writeFileSync(path.join(tmp, 'two.ts'), 'export function twoFnUpdated() { return 22; }\n');
      const second = await indexer.indexWorkspaceAsync(tmp, {
        embedTexts: async (texts) => ({
          modelId: activeEmbedModel,
          vectors: texts.map(() => [0, 1, 0]),
        }),
      });
      expect(second.indexedFiles).toBe(1);
      expect(db.getEmbeddingMetadata(second.workspaceId)?.modelId).toBe('embed-v2');

      // Abort cancellation returns cancelled cleanly
      const controller = new AbortController();
      controller.abort();
      const cancelled = await indexer.indexWorkspaceAsync(tmp, { signal: controller.signal });
      expect(cancelled.cancelled).toBe(true);
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
  it('indexes files incrementally, skips unchanged files, and removes deleted records', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-idx-'));
    const db = new BrexCodeDatabase(':memory:');
    try {
      fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
      fs.writeFileSync(path.join(tmp, '.env'), 'API_KEY=secret\n');
      fs.writeFileSync(path.join(tmp, 'src', 'auth.ts'), 'export function authenticateUser() {\n  return true;\n}\n');
      fs.writeFileSync(path.join(tmp, 'src', 'old.ts'), 'export const legacy = 1;\n');

      const indexer = new CodebaseIndexer(db);
      const first = indexer.indexWorkspace(tmp);
      expect(first.scannedFiles).toBe(2);
      expect(first.indexedFiles).toBe(2);
      expect(first.totalChunks).toBeGreaterThanOrEqual(2);

      // Second run without edits skips unchanged files
      const second = indexer.indexWorkspace(tmp);
      expect(second.indexedFiles).toBe(0);
      expect(second.skippedUnchanged).toBe(2);

      // Remove old.ts and verify stale record deletion
      fs.unlinkSync(path.join(tmp, 'src', 'old.ts'));
      const third = indexer.indexWorkspace(tmp);
      expect(third.removedFiles).toBe(1);
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
