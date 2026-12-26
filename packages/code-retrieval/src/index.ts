import type { BrexCodeDatabase } from '@brexcode/database';
import type { RetrievalQuery, RetrievalResult } from '@brexcode/shared-types';

export interface HybridRetrievalOptions {
  queryEmbedding?: number[];
}

/**
 * Combines lexical (SQLite FTS5), structural (symbol lookup), and semantic
 * (vector cosine similarity) signals into a single deduplicated ranking.
 */
export class HybridRetriever {
  constructor(private readonly db: BrexCodeDatabase) {}

  retrieve(query: RetrievalQuery, options?: HybridRetrievalOptions): RetrievalResult[] {
    const limit = query.limit ?? 8;
    const merged = new Map<string, RetrievalResult>();

    // 1. Lexical FTS5 retrieval
    const ftsHits = this.db.searchChunksFts(query.workspaceId, query.query, limit * 2);
    ftsHits.forEach((hit, idx) => {
      const score = 1 / (1 + idx * 0.25);
      upsertResult(merged, hit.chunk, score, 'lexical');
    });

    // 2. Structural symbol retrieval for identifier-like tokens
    const tokens = query.query.match(/[A-Za-z_][A-Za-z0-9_]{2,}/g) ?? [];
    for (const token of tokens.slice(0, 4)) {
      const symbolHits = this.db.findChunksBySymbol(query.workspaceId, token, 6);
      for (const chunk of symbolHits) {
        const exactBoost = chunk.symbolName?.toLowerCase() === token.toLowerCase() ? 1.2 : 0.7;
        upsertResult(merged, chunk, exactBoost, 'structural');
      }
    }

    // 3. Semantic embedding retrieval (if embedding vector provided)
    if (options?.queryEmbedding && options.queryEmbedding.length > 0) {
      const vecHits = this.db.searchChunksByVector(query.workspaceId, options.queryEmbedding, limit * 2);
      for (const hit of vecHits) {
        if (hit.similarity > 0) {
          upsertResult(merged, hit.chunk, hit.similarity * 1.1, 'semantic');
        }
      }
    }

    // 4. Boost chunks belonging to the active editor file
    if (query.activeFilePath) {
      const normalizedActive = query.activeFilePath.replace(/\\/g, '/');
      for (const entry of merged.values()) {
        if (entry.chunk.relativePath === normalizedActive) {
          entry.score += 0.45;
          if (!entry.sources.includes('active_file')) {
            entry.sources.push('active_file');
          }
        }
      }
    }

    return Array.from(merged.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}

function upsertResult(
  map: Map<string, RetrievalResult>,
  chunk: RetrievalResult['chunk'],
  deltaScore: number,
  source: RetrievalResult['sources'][number]
): void {
  const existing = map.get(chunk.id);
  if (existing) {
    existing.score += deltaScore;
    if (!existing.sources.includes(source)) {
      existing.sources.push(source);
    }
    return;
  }
  map.set(chunk.id, { chunk, score: deltaScore, sources: [source] });
}
