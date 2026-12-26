import { describe, expect, it } from 'vitest';
import { BrexCodeDatabase } from './index.js';

describe('BrexCodeDatabase', () => {
  it('creates schema, indexes chunks into FTS5, and performs vector cosine search', () => {
    const db = new BrexCodeDatabase(':memory:');
    try {
      const ws = db.upsertWorkspace('/tmp/sample-repo', 'sample-repo');
      const conv = db.createConversation(ws.id, 'Auth Investigation', 'ask');
      db.appendMessage(conv.id, { role: 'user', content: 'Where is login handled?' });
      expect(db.getMessages(conv.id)).toHaveLength(1);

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
    } finally {
      db.close();
    }
  });
});
