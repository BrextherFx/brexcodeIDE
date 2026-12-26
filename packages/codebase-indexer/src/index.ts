import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadWorkspaceIgnoreMatcher } from '@brexcode/config';
import type { BrexCodeDatabase } from '@brexcode/database';
import type { CodeChunkRecord } from '@brexcode/shared-types';

export interface IndexSummary {
  workspaceId: string;
  scannedFiles: number;
  indexedFiles: number;
  skippedUnchanged: number;
  removedFiles: number;
  totalChunks: number;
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
