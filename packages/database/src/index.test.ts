import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BrexCodeDatabase } from './index.js';

describe('BrexCodeDatabase', () => {
  it('applies migrations, indexes chunks into FTS5, performs vector cosine search, and supports transactions/snapshots/backup', () => {
    const db = new BrexCodeDatabase(':memory:');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brexcode-db-'));
    try {
      const migrations = db.listAppliedMigrations();
      expect(migrations.map((m) => m.name)).toEqual(['0001_initial_schema', '0002_patch_snapshots']);

      const ws = db.upsertWorkspace('/tmp/sample-repo', 'sample-repo');
      const conv = db.createConversation(ws.id, 'Auth Investigation', 'ask');
      db.appendMessage(conv.id, { role: 'user', content: 'Where is login handled?' });
      expect(db.getMessages(conv.id)).toHaveLength(1);

      // Verify transaction rollback on error
      expect(() =>
        db.runInTransaction(() => {
          db.setSetting('rollbackTest', true);
          throw new Error('forced rollback');
        })
      ).toThrow('forced rollback');
      expect(db.getSetting('rollbackTest')).toBeUndefined();

      const snap = db.savePatchSnapshot({
        id: 'snap-1',
        workspaceId: ws.id,
        relativePath: 'src/auth.ts',
        originalContent: 'old',
        proposedContent: 'new',
        state: 'applied',
      });
      expect(snap.state).toBe('applied');
      db.markSnapshotRestored('snap-1');
      expect(db.getPatchSnapshot('snap-1')?.state).toBe('rolled_back');

      const file = db.upsertIndexedFile({
        workspaceId: ws.id,
        relativePath: 'src/auth.ts',
        language: 'typescript',
        sha256: 'abc123',
        sizeBytes: 120,
      });

      db.replaceFileChunks(file.id, [
        {
          id: 'chunk-1',
          fileId: file.id,
          workspaceId: ws.id,
          relativePath: 'src/auth.ts',
          symbolName: 'verifySessionToken',
          symbolKind: 'function',
          startLine: 1,
          endLine: 12,
          content: 'export function verifySessionToken(token: string) { return token.startsWith("bx_"); }',
          sha256: 'c1',
        },
      ]);

      const ftsHits = db.searchChunksFts(ws.id, 'verifySessionToken');
      expect(ftsHits).toHaveLength(1);
      expect(ftsHits[0]!.chunk.symbolName).toBe('verifySessionToken');

      db.upsertEmbedding('chunk-1', ws.id, 'nomic-embed-text', [0.9, 0.1, 0.0]);
      const vecHits = db.searchChunksByVector(ws.id, [0.95, 0.05, 0.0], 5);
      expect(vecHits).toHaveLength(1);
      expect(vecHits[0]!.similarity).toBeGreaterThan(0.99);

      const backupFile = path.join(tmpDir, 'backup.db');
      db.backupTo(backupFile);
      expect(fs.existsSync(backupFile)).toBe(true);
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
