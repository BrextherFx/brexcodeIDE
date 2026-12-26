import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadWorkspaceIgnoreMatcher } from '@brexcode/config';
import type { BrexCodeDatabase } from '@brexcode/database';
import type { CodeChunkRecord } from '@brexcode/shared-types';
import { parseSourceWithTreeSitter } from './tree-sitter-parser.js';

export * from './tree-sitter-parser.js';

export interface IndexSummary {
  workspaceId: string;
  scannedFiles: number;
  indexedFiles: number;
  skippedUnchanged: number;
  removedFiles: number;
  totalChunks: number;
  treeSitterFiles?: number;
  embeddedChunks?: number;
  cancelled?: boolean;
}

export interface AsyncIndexOptions {
  signal?: AbortSignal;
  rustWalkFiles?: (workspaceRoot: string) => string[] | undefined;
  embedTexts?: (texts: string[], signal?: AbortSignal) => Promise<{ modelId: string; vectors: number[][] }>;
  batchSize?: number;
}

const LANGUAGE_BY_EXT: Record<string, string> = {
  '.ts': 'typescript',
  '.tsx': 'typescriptreact',
  '.js': 'javascript',
  '.jsx': 'javascriptreact',
  '.rs': 'rust',
  '.py': 'python',
  '.go': 'go',
  '.json': 'json',
  '.md': 'markdown',
  '.css': 'css',
  '.html': 'html',
  '.sql': 'sql',
};

const MAX_INDEXABLE_BYTES = 512 * 1024;

export class CodebaseIndexer {
  constructor(private readonly db: BrexCodeDatabase) {}

  indexWorkspace(workspaceRoot: string): IndexSummary {
    const absRoot = path.resolve(workspaceRoot);
    const workspace = this.db.upsertWorkspace(absRoot);
    const ignore = loadWorkspaceIgnoreMatcher(absRoot);
    const existingByPath = new Map(
      this.db.listIndexedFiles(workspace.id).map((f) => [f.relativePath, f])
    );

    const seenPaths = new Set<string>();
    let scannedFiles = 0;
    let indexedFiles = 0;
    let skippedUnchanged = 0;
    let totalChunks = 0;

    const stack = [absRoot];
    while (stack.length > 0) {
      const dir = stack.pop()!;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = path.relative(absRoot, full).replace(/\\/g, '/');
        if (ignore.isIgnored(rel)) continue;

        if (entry.isDirectory()) {
          stack.push(full);
          continue;
        }
        if (!entry.isFile()) continue;

        const stat = fs.statSync(full);
        if (stat.size > MAX_INDEXABLE_BYTES) continue;
        const ext = path.extname(entry.name).toLowerCase();
        const language = LANGUAGE_BY_EXT[ext];
        if (!language) continue;

        scannedFiles += 1;
        seenPaths.add(rel);

        const content = fs.readFileSync(full, 'utf8');
        if (content.includes('\u0000')) continue; // skip binary-like text
        const sha256 = sha256Hex(content);
        const prev = existingByPath.get(rel);

        if (prev && prev.sha256 === sha256) {
          skippedUnchanged += 1;
          continue;
        }

        const indexedFile = this.db.upsertIndexedFile({
          workspaceId: workspace.id,
          relativePath: rel,
          language,
          sha256,
          sizeBytes: stat.size,
        });

        const chunks = extractSemanticChunks({
          fileId: indexedFile.id,
          workspaceId: workspace.id,
          relativePath: rel,
          language,
          content,
        });

        this.db.replaceFileChunks(indexedFile.id, chunks);
        indexedFiles += 1;
        totalChunks += chunks.length;
      }
    }

    let removedFiles = 0;
    for (const prev of existingByPath.values()) {
      if (!seenPaths.has(prev.relativePath)) {
        this.db.deleteIndexedFile(workspace.id, prev.relativePath);
        removedFiles += 1;
      }
    }

    return {
      workspaceId: workspace.id,
      scannedFiles,
      indexedFiles,
      skippedUnchanged,
      removedFiles,
      totalChunks,
    };
  }

  /**
   * Asynchronous incremental indexer using Tree-sitter WASM AST parsing, cancellation support,
   * optional Rust file walking, and model-version-tracked embedding generation.
   */
  async indexWorkspaceAsync(workspaceRoot: string, options?: AsyncIndexOptions): Promise<IndexSummary> {
    const absRoot = path.resolve(workspaceRoot);
    const workspace = this.db.upsertWorkspace(absRoot);
    const ignore = loadWorkspaceIgnoreMatcher(absRoot);
    const existingByPath = new Map(
      this.db.listIndexedFiles(workspace.id).map((f) => [f.relativePath, f])
    );

    const candidateFiles: string[] = [];
    const rustWalk = options?.rustWalkFiles?.(absRoot);
    if (rustWalk) {
      for (const rel of rustWalk) {
        const norm = rel.replace(/\\/g, '/');
        if (!ignore.isIgnored(norm)) candidateFiles.push(norm);
      }
    } else {
      const stack = [absRoot];
      while (stack.length > 0) {
        if (options?.signal?.aborted) break;
        const dir = stack.pop()!;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          const rel = path.relative(absRoot, full).replace(/\\/g, '/');
          if (ignore.isIgnored(rel)) continue;
          if (entry.isDirectory()) stack.push(full);
          else if (entry.isFile()) candidateFiles.push(rel);
        }
      }
    }

    const seenPaths = new Set<string>();
    const chunksToEmbed: CodeChunkRecord[] = [];
    let scannedFiles = 0;
    let indexedFiles = 0;
    let skippedUnchanged = 0;
    let totalChunks = 0;
    let treeSitterFiles = 0;

    for (const rel of candidateFiles) {
      if (options?.signal?.aborted) {
        return {
          workspaceId: workspace.id,
          scannedFiles,
          indexedFiles,
          skippedUnchanged,
          removedFiles: 0,
          totalChunks,
          treeSitterFiles,
          embeddedChunks: 0,
          cancelled: true,
        };
      }

      const full = path.join(absRoot, rel);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(full);
      } catch {
        continue;
      }
      if (!stat.isFile() || stat.size > MAX_INDEXABLE_BYTES) continue;
      const language = LANGUAGE_BY_EXT[path.extname(rel).toLowerCase()];
      if (!language) continue;

      scannedFiles += 1;
      seenPaths.add(rel);

      const content = fs.readFileSync(full, 'utf8');
      if (content.includes('\u0000')) continue;
      const sha256 = sha256Hex(content);
      const prev = existingByPath.get(rel);

      if (prev && prev.sha256 === sha256) {
        skippedUnchanged += 1;
        continue;
      }

      const indexedFile = this.db.upsertIndexedFile({
        workspaceId: workspace.id,
        relativePath: rel,
        language,
        sha256,
        sizeBytes: stat.size,
      });

      const parsed = await extractTreeSitterChunks({
        fileId: indexedFile.id,
        workspaceId: workspace.id,
        relativePath: rel,
        language,
        content,
      });
      if (parsed.usedTreeSitter) treeSitterFiles += 1;

      this.db.replaceFileChunks(indexedFile.id, parsed.chunks);
      chunksToEmbed.push(...parsed.chunks);
      indexedFiles += 1;
      totalChunks += parsed.chunks.length;
    }

    let removedFiles = 0;
    for (const prev of existingByPath.values()) {
      if (!seenPaths.has(prev.relativePath)) {
        this.db.deleteIndexedFile(workspace.id, prev.relativePath);
        removedFiles += 1;
      }
    }

    let embeddedChunks = 0;
    if (options?.embedTexts && chunksToEmbed.length > 0 && !options.signal?.aborted) {
      const batchSize = Math.max(1, options.batchSize ?? 16);
      const prevEmbedMeta = this.db.getEmbeddingMetadata(workspace.id);
      let activeModelId = prevEmbedMeta?.modelId;
      let dimensions = prevEmbedMeta?.dimensions ?? 0;

      for (let i = 0; i < chunksToEmbed.length; i += batchSize) {
        if (options.signal?.aborted) break;
        const batch = chunksToEmbed.slice(i, i + batchSize);
        const texts = batch.map(
          (c) => `${c.relativePath}${c.symbolName ? ` :: ${c.symbolName}` : ''}\n${c.content}`
        );
        const res = await options.embedTexts(texts, options.signal);
        if (activeModelId && res.modelId !== activeModelId) {
          this.db.clearWorkspaceEmbeddings(workspace.id);
        }
        activeModelId = res.modelId;
        dimensions = res.vectors[0]?.length ?? dimensions;

        this.db.runInTransaction(() => {
          for (let j = 0; j < batch.length; j += 1) {
            const vec = res.vectors[j];
            if (vec && vec.length > 0) {
              this.db.upsertEmbedding(batch[j]!.id, workspace.id, res.modelId, vec);
              embeddedChunks += 1;
            }
          }
        });
      }

      if (activeModelId && dimensions > 0) {
        this.db.upsertEmbeddingMetadata({
          workspaceId: workspace.id,
          modelId: activeModelId,
          dimensions,
          chunkCount: embeddedChunks,
        });
      }
    }

    return {
      workspaceId: workspace.id,
      scannedFiles,
      indexedFiles,
      skippedUnchanged,
      removedFiles,
      totalChunks,
      treeSitterFiles,
      embeddedChunks,
      cancelled: Boolean(options?.signal?.aborted),
    };
  }
}

export async function extractTreeSitterChunks(params: {
  fileId: string;
  workspaceId: string;
  relativePath: string;
  language: string;
  content: string;
  maxLinesPerChunk?: number;
}): Promise<{ chunks: CodeChunkRecord[]; usedTreeSitter: boolean; imports: string[] }> {
  const ast = await parseSourceWithTreeSitter(params.language, params.content);
  if (!ast.usedTreeSitter || ast.symbols.length === 0) {
    return {
      chunks: extractSemanticChunks(params),
      usedTreeSitter: ast.usedTreeSitter,
      imports: ast.imports,
    };
  }

  const lines = params.content.split(/\r?\n/);
  const maxLines = params.maxLinesPerChunk ?? 80;
  const chunks: CodeChunkRecord[] = [];
  let cursor = 1;

  const emitRange = (s: number, e: number, symbolName?: string, symbolKind?: string): void => {
    let start = s;
    while (start <= e) {
      const end = Math.min(e, start + maxLines - 1);
      const snippet = lines.slice(start - 1, end).join('\n').trimEnd();
      if (snippet.trim()) {
        chunks.push({
          id: randomUUID(),
          fileId: params.fileId,
          workspaceId: params.workspaceId,
          relativePath: params.relativePath,
          symbolName,
          symbolKind,
          startLine: start,
          endLine: end,
          content: snippet,
          sha256: sha256Hex(snippet),
        });
      }
      start = end + 1;
    }
  };

  for (const sym of ast.symbols) {
    if (sym.endLine < cursor) continue; // Nested symbol covered by parent span
    const effectiveStart = Math.max(cursor, sym.startLine);
    if (effectiveStart > cursor) {
      emitRange(cursor, effectiveStart - 1);
    }
    emitRange(effectiveStart, sym.endLine, sym.name, sym.kind);
    cursor = sym.endLine + 1;
  }

  if (cursor <= lines.length) {
    emitRange(cursor, lines.length);
  }

  return { chunks, usedTreeSitter: true, imports: ast.imports };
}

export function extractSemanticChunks(params: {
  fileId: string;
  workspaceId: string;
  relativePath: string;
  language: string;
  content: string;
  maxLinesPerChunk?: number;
}): CodeChunkRecord[] {
  const lines = params.content.split(/\r?\n/);
  const maxLines = params.maxLinesPerChunk ?? 80;
  const symbolRegex =
    /^\s*(?:export\s+(?:async\s+)?)?(?:pub\s+(?:async\s+)?)?(?:async\s+)?(?:function|class|interface|type|enum|const|fn|struct|impl|def)\s+([A-Za-z_][A-Za-z0-9_]*)/;

  const chunks: CodeChunkRecord[] = [];
  let startLine = 1;
  let activeSymbol: { name?: string; kind?: string } = {};

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx] ?? '';
    const lineNo = idx + 1;
    const match = line.match(symbolRegex);
    if (match && lineNo > startLine && (lineNo - startLine >= 10 || activeSymbol.name)) {
      pushChunk(startLine, lineNo - 1);
      startLine = lineNo;
    }
    if (match) {
      activeSymbol = { name: match[1], kind: detectKind(line) };
    }
    if (lineNo - startLine + 1 >= maxLines) {
      pushChunk(startLine, lineNo);
      startLine = lineNo + 1;
      activeSymbol = {};
    }
  }

  if (startLine <= lines.length) {
    pushChunk(startLine, lines.length);
  }

  return chunks;

  function pushChunk(s: number, e: number): void {
    const snippet = lines.slice(s - 1, e).join('\n').trimEnd();
    if (!snippet.trim()) return;
    chunks.push({
      id: randomUUID(),
      fileId: params.fileId,
      workspaceId: params.workspaceId,
      relativePath: params.relativePath,
      symbolName: activeSymbol.name,
      symbolKind: activeSymbol.kind,
      startLine: s,
      endLine: e,
      content: snippet,
      sha256: sha256Hex(snippet),
    });
  }
}

function detectKind(line: string): string {
  if (/\bclass\b/.test(line)) return 'class';
  if (/\binterface\b/.test(line)) return 'interface';
  if (/\bstruct\b/.test(line)) return 'struct';
  if (/\bimpl\b/.test(line)) return 'impl';
  if (/\b(function|fn|def)\b/.test(line)) return 'function';
  return 'symbol';
}

function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
