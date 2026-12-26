import { BrexCodeDatabase } from '@brexcode/database';
import { describe, expect, it } from 'vitest';
import { HybridRetriever } from './index.js';

describe('HybridRetriever', () => {
  it('combines lexical, structural, semantic, and active-file ranking signals', () => {
    const db = new BrexCodeDatabase(':memory:');
    try {
      const ws = db.upsertWorkspace('/tmp/repo');
      const f1 = db.upsertIndexedFile({
        workspaceId: ws.id,
        relativePath: 'src/googleAuth.ts',
        language: 'typescript',
        sha256: '1',
        sizeBytes: 100,
      });
      db.replaceFileChunks(f1.id, [
        {
          id: 'c1',
          fileId: f1.id,
          workspaceId: ws.id,
          relativePath: 'src/googleAuth.ts',
          symbolName: 'handleGoogleLogin',
          symbolKind: 'function',
          startLine: 1,
          endLine: 10,
          content: 'export async function handleGoogleLogin() { return true; }',
          sha256: 'hc1',
        },
      ]);
      db.upsertEmbedding('c1', ws.id, 'embed', [1, 0, 0]);

      const retriever = new HybridRetriever(db);
      const hits = retriever.retrieve(
        { workspaceId: ws.id, query: 'handleGoogleLogin', activeFilePath: 'src/googleAuth.ts' },
        { queryEmbedding: [0.99, 0.01, 0] }
      );
      expect(hits).toHaveLength(1);
      expect(hits[0]!.sources).toEqual(expect.arrayContaining(['lexical', 'structural', 'semantic', 'active_file']));
    } finally {
      db.close();
    }
  });
});
