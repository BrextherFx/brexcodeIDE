import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrexCodeDatabase } from '@brexcode/database';
import { describe, expect, it } from 'vitest';
import { CodebaseIndexer } from './index.js';

describe('CodebaseIndexer incremental indexing', () => {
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
