import path from 'node:path';
import type { BrexCodeDatabase } from '@brexcode/database';
import type { RetrievalQuery, RetrievalResult } from '@brexcode/shared-types';

export interface HybridRetrievalOptions {
  queryEmbedding?: number[];
  activeFileContent?: string;
  embedQuery?: (text: string, signal?: AbortSignal) => Promise<number[] | undefined>;
  signal?: AbortSignal;
}

/**
 * Extracts local relative module import candidates from source text
 * (e.g. `./auth` from `src/login.ts` -> `src/auth.ts`, `src/auth/index.ts`, etc.).
 */
export function resolveRelativeImportCandidates(activeFilePath: string, content: string): string[] {
  const dir = path.posix.dirname(activeFilePath.replace(/\\/g, '/'));
  const specs = new Set<string>();

  const importRegex = /(?:from|require\(|import\()\s*['"](\.[^'"]+)['"]/g;
  for (const match of content.matchAll(importRegex)) {
    if (match[1]) specs.add(match[1]);
  }

  const candidates: string[] = [];
  for (const spec of specs) {
    const clean = spec.replace(/\.(js|jsx|mjs|cjs)$/, '');
    const joined = path.posix.normalize(path.posix.join(dir, clean));
    if (joined.startsWith('..')) continue;
    for (const ext of ['.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.js', '.py', '.rs']) {
      candidates.push(joined.endsWith(ext) ? joined : `${joined}${ext}`);
    }
    candidates.push(path.posix.normalize(path.posix.join(dir, spec)));
  }

  return Array.from(new Set(candidates));
}

/**
 * Combines lexical (SQLite FTS5), structural (symbol & dependency lookup), and semantic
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

    // 4. Dependency-aware boost for local modules imported by active file
    if (query.activeFilePath && options?.activeFileContent) {
      const depPaths = resolveRelativeImportCandidates(query.activeFilePath, options.activeFileContent);
      for (const depPath of depPaths.slice(0, 12)) {
        const depChunks = this.db.getChunksByRelativePath(query.workspaceId, depPath, 3);
        for (const chunk of depChunks) {
          upsertResult(merged, chunk, 0.55, 'structural');
        }
      }
    }

    // 5. Boost chunks belonging to the active editor file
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

  async retrieveAsync(query: RetrievalQuery, options?: HybridRetrievalOptions): Promise<RetrievalResult[]> {
    let queryEmbedding = options?.queryEmbedding;
    if (!queryEmbedding && options?.embedQuery && !options.signal?.aborted) {
      try {
        queryEmbedding = await options.embedQuery(query.query, options.signal);
      } catch {
        // Proceed with lexical + structural retrieval if embedding service is offline
      }
    }
    return this.retrieve(query, { ...options, queryEmbedding });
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
