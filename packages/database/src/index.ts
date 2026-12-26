import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AgentRunStatus,
  ChatMessage,
  CodeChunkRecord,
  ConversationRecord,
  IndexedFileRecord,
  InteractionMode,
  ModelConfig,
  WorkspaceRecord,
} from '@brexcode/shared-types';

const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  root_path TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_opened_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  mode TEXT NOT NULL,
  model_config_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  tool_calls_json TEXT,
  tool_call_id TEXT,
  name TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  prompt TEXT NOT NULL,
  summary TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS tool_calls (
  id TEXT PRIMARY KEY,
  agent_run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  tool_name TEXT NOT NULL,
  arguments_json TEXT NOT NULL,
  policy TEXT NOT NULL,
  approved INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  output_excerpt TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS model_configs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  model_id TEXT NOT NULL,
  role TEXT NOT NULL,
  base_url TEXT,
  credential_ref TEXT,
  context_window INTEGER NOT NULL,
  max_output_tokens INTEGER,
  is_local INTEGER NOT NULL,
  enabled INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS file_index (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  relative_path TEXT NOT NULL,
  language TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(workspace_id, relative_path)
);

CREATE TABLE IF NOT EXISTS code_chunks (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL REFERENCES file_index(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  relative_path TEXT NOT NULL,
  symbol_name TEXT,
  symbol_kind TEXT,
  start_line INTEGER NOT NULL,
  end_line INTEGER NOT NULL,
  content TEXT NOT NULL,
  sha256 TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS code_chunks_fts USING fts5(
  chunk_id UNINDEXED,
  workspace_id UNINDEXED,
  relative_path,
  symbol_name,
  content
);

CREATE TABLE IF NOT EXISTS embeddings (
  chunk_id TEXT PRIMARY KEY REFERENCES code_chunks(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  model_id TEXT NOT NULL,
  dimensions INTEGER NOT NULL,
  vector BLOB NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  applied_at TEXT NOT NULL
);
`;

const MIGRATIONS: Array<{ version: number; name: string; sql: string }> = [
  {
    version: 1,
    name: '0001_initial_schema',
    sql: 'SELECT 1;',
  },
  {
    version: 2,
    name: '0002_patch_snapshots',
    sql: `
      CREATE TABLE IF NOT EXISTS patch_snapshots (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        relative_path TEXT NOT NULL,
        original_content TEXT NOT NULL,
        proposed_content TEXT NOT NULL,
        state TEXT NOT NULL,
        created_at TEXT NOT NULL,
        restored_at TEXT
      );
    `,
  },
  {
    version: 3,
    name: '0003_sessions_and_embeddings',
    sql: `
      CREATE TABLE IF NOT EXISTS agent_sessions (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        conversation_id TEXT,
        goal TEXT NOT NULL,
        status TEXT NOT NULL,
        iterations INTEGER NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        ended_at TEXT
      );
      CREATE TABLE IF NOT EXISTS embedding_metadata (
        workspace_id TEXT PRIMARY KEY,
        model_id TEXT NOT NULL,
        dimensions INTEGER NOT NULL,
        chunk_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );
      ALTER TABLE messages ADD COLUMN model_id TEXT;
      ALTER TABLE messages ADD COLUMN input_tokens INTEGER;
      ALTER TABLE messages ADD COLUMN output_tokens INTEGER;
    `,
  },
];

export interface PatchSnapshotRecord {
  id: string;
  workspaceId: string;
  relativePath: string;
  originalContent: string;
  proposedContent: string;
  state: string;
  createdAt: string;
  restoredAt?: string;
}

export class BrexCodeDatabase {
  private readonly db: DatabaseSync;
  private readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec(SCHEMA_SQL);
    this.applyMigrations();
  }

  close(): void {
    this.db.close();
  }

  runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private applyMigrations(): void {
    const appliedRows = this.db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
    const applied = new Set(appliedRows.map((r) => Number(r.version)));

    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      this.runInTransaction(() => {
        this.db.exec(migration.sql);
        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(migration.version, migration.name, new Date().toISOString());
      });
    }
  }

  listAppliedMigrations(): Array<{ version: number; name: string; appliedAt: string }> {
    const rows = this.db
      .prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      version: Number(r.version),
      name: String(r.name),
      appliedAt: String(r.applied_at),
    }));
  }

  backupTo(destinationPath: string): void {
    const resolved = path.resolve(destinationPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    const escaped = resolved.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escaped}'`);
  }

  savePatchSnapshot(snapshot: Omit<PatchSnapshotRecord, 'createdAt' | 'restoredAt'>): PatchSnapshotRecord {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO patch_snapshots (id, workspace_id, relative_path, original_content, proposed_content, state, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET state = excluded.state`
      )
      .run(
        snapshot.id,
        snapshot.workspaceId,
        snapshot.relativePath,
        snapshot.originalContent,
        snapshot.proposedContent,
        snapshot.state,
        createdAt
      );
    return { ...snapshot, createdAt };
  }

  getPatchSnapshot(snapshotId: string): PatchSnapshotRecord | undefined {
    const r = this.db.prepare('SELECT * FROM patch_snapshots WHERE id = ?').get(snapshotId) as
      | Record<string, unknown>
      | undefined;
    if (!r) return undefined;
    return {
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      relativePath: String(r.relative_path),
      originalContent: String(r.original_content),
      proposedContent: String(r.proposed_content),
      state: String(r.state),
      createdAt: String(r.created_at),
      restoredAt: r.restored_at ? String(r.restored_at) : undefined,
    };
  }

  markSnapshotRestored(snapshotId: string): void {
    this.db
      .prepare('UPDATE patch_snapshots SET state = ?, restored_at = ? WHERE id = ?')
      .run('rolled_back', new Date().toISOString(), snapshotId);
  }

  upsertWorkspace(rootPath: string, name = path.basename(rootPath)): WorkspaceRecord {
    const normalized = path.resolve(rootPath);
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT id, root_path, name, created_at, last_opened_at FROM workspaces WHERE root_path = ?')
      .get(normalized) as
      | { id: string; root_path: string; name: string; created_at: string; last_opened_at: string }
      | undefined;

    if (existing) {
      this.db.prepare('UPDATE workspaces SET last_opened_at = ?, name = ? WHERE id = ?').run(now, name, existing.id);
      return {
        id: existing.id,
        rootPath: existing.root_path,
        name,
        createdAt: existing.created_at,
        lastOpenedAt: now,
      };
    }

    const id = randomUUID();
    this.db
      .prepare('INSERT INTO workspaces (id, root_path, name, created_at, last_opened_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, normalized, name, now, now);
    return { id, rootPath: normalized, name, createdAt: now, lastOpenedAt: now };
  }

  createConversation(workspaceId: string, title: string, mode: InteractionMode, modelConfigId?: string): ConversationRecord {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        'INSERT INTO conversations (id, workspace_id, title, mode, model_config_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, workspaceId, title, mode, modelConfigId ?? null, now, now);
    return { id, workspaceId, title, mode, modelConfigId, createdAt: now, updatedAt: now };
  }

  listConversations(workspaceId: string): ConversationRecord[] {
    const rows = this.db
      .prepare(
        'SELECT id, workspace_id, title, mode, model_config_id, created_at, updated_at FROM conversations WHERE workspace_id = ? ORDER BY updated_at DESC'
      )
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      title: String(r.title),
      mode: r.mode as InteractionMode,
      modelConfigId: r.model_config_id ? String(r.model_config_id) : undefined,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  appendMessage(conversationId: string, msg: ChatMessage): ChatMessage & { id: string } {
    const id = msg.id || randomUUID();
    const createdAt = msg.createdAt || new Date().toISOString();
    this.db
      .prepare(
        'INSERT INTO messages (id, conversation_id, role, content, tool_calls_json, tool_call_id, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        id,
        conversationId,
        msg.role,
        msg.content,
        msg.toolCalls ? JSON.stringify(msg.toolCalls) : null,
        msg.toolCallId ?? null,
        msg.name ?? null,
        createdAt
      );
    this.db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(createdAt, conversationId);
    return { ...msg, id, createdAt };
  }

  getMessages(conversationId: string): ChatMessage[] {
    const rows = this.db
      .prepare('SELECT id, role, content, tool_calls_json, tool_call_id, name, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
      .all(conversationId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      role: r.role as ChatMessage['role'],
      content: String(r.content),
      toolCalls: r.tool_calls_json ? JSON.parse(String(r.tool_calls_json)) : undefined,
      toolCallId: r.tool_call_id ? String(r.tool_call_id) : undefined,
      name: r.name ? String(r.name) : undefined,
      createdAt: String(r.created_at),
    }));
  }

  recordAgentRun(params: {
    id?: string;
    conversationId: string;
    workspaceId: string;
    mode: InteractionMode;
    status: AgentRunStatus;
    prompt: string;
    summary?: string;
    finishedAt?: string;
  }): string {
    const id = params.id || randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO agent_runs (id, conversation_id, workspace_id, mode, status, prompt, summary, started_at, finished_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, summary = excluded.summary, finished_at = excluded.finished_at`
      )
      .run(
        id,
        params.conversationId,
        params.workspaceId,
        params.mode,
        params.status,
        params.prompt,
        params.summary ?? null,
        now,
        params.finishedAt ?? null
      );
    return id;
  }

  recordToolCall(entry: {
    id?: string;
    agentRunId?: string;
    toolName: string;
    arguments: Record<string, unknown>;
    policy: string;
    approved: boolean;
    ok: boolean;
    outputExcerpt: string;
    durationMs: number;
  }): void {
    this.db
      .prepare(
        `INSERT INTO tool_calls (id, agent_run_id, tool_name, arguments_json, policy, approved, ok, output_excerpt, duration_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id || randomUUID(),
        entry.agentRunId ?? null,
        entry.toolName,
        JSON.stringify(entry.arguments),
        entry.policy,
        entry.approved ? 1 : 0,
        entry.ok ? 1 : 0,
        entry.outputExcerpt.slice(0, 2000),
        entry.durationMs,
        new Date().toISOString()
      );
  }

  upsertModelConfig(config: ModelConfig): void {
    this.db
      .prepare(
        `INSERT INTO model_configs (id, name, provider, model_id, role, base_url, credential_ref, context_window, max_output_tokens, is_local, enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           provider = excluded.provider,
           model_id = excluded.model_id,
           role = excluded.role,
           base_url = excluded.base_url,
           credential_ref = excluded.credential_ref,
           context_window = excluded.context_window,
           max_output_tokens = excluded.max_output_tokens,
           is_local = excluded.is_local,
           enabled = excluded.enabled`
      )
      .run(
        config.id,
        config.name,
        config.provider,
        config.modelId,
        config.role,
        config.baseUrl ?? null,
        config.credentialRef ?? null,
        config.contextWindow,
        config.maxOutputTokens ?? null,
        config.isLocal ? 1 : 0,
        config.enabled ? 1 : 0
      );
  }

  listModelConfigs(): ModelConfig[] {
    const rows = this.db
      .prepare('SELECT * FROM model_configs ORDER BY is_local DESC, name ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      provider: r.provider as ModelConfig['provider'],
      modelId: String(r.model_id),
      role: r.role as ModelConfig['role'],
      baseUrl: r.base_url ? String(r.base_url) : undefined,
      credentialRef: r.credential_ref ? String(r.credential_ref) : undefined,
      contextWindow: Number(r.context_window),
      maxOutputTokens: r.max_output_tokens !== null ? Number(r.max_output_tokens) : undefined,
      isLocal: Number(r.is_local) === 1,
      enabled: Number(r.enabled) === 1,
    }));
  }

  listIndexedFiles(workspaceId: string): IndexedFileRecord[] {
    const rows = this.db
      .prepare('SELECT id, workspace_id, relative_path, language, sha256, size_bytes, updated_at FROM file_index WHERE workspace_id = ?')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      relativePath: String(r.relative_path),
      language: String(r.language),
      sha256: String(r.sha256),
      sizeBytes: Number(r.size_bytes),
      updatedAt: String(r.updated_at),
    }));
  }

  upsertIndexedFile(record: Omit<IndexedFileRecord, 'id' | 'updatedAt'> & { id?: string }): IndexedFileRecord {
    const existing = this.db
      .prepare('SELECT id FROM file_index WHERE workspace_id = ? AND relative_path = ?')
      .get(record.workspaceId, record.relativePath) as { id: string } | undefined;
    const id = existing?.id ?? record.id ?? randomUUID();
    const updatedAt = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO file_index (id, workspace_id, relative_path, language, sha256, size_bytes, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id, relative_path) DO UPDATE SET
           language = excluded.language,
           sha256 = excluded.sha256,
           size_bytes = excluded.size_bytes,
           updated_at = excluded.updated_at`
      )
      .run(id, record.workspaceId, record.relativePath, record.language, record.sha256, record.sizeBytes, updatedAt);

    return { ...record, id, updatedAt };
  }

  deleteIndexedFile(workspaceId: string, relativePath: string): void {
    const existing = this.db
      .prepare('SELECT id FROM file_index WHERE workspace_id = ? AND relative_path = ?')
      .get(workspaceId, relativePath) as { id: string } | undefined;
    if (!existing) return;
    this.db.prepare('DELETE FROM code_chunks_fts WHERE chunk_id IN (SELECT id FROM code_chunks WHERE file_id = ?)').run(existing.id);
    this.db.prepare('DELETE FROM file_index WHERE id = ?').run(existing.id);
  }

  replaceFileChunks(fileId: string, chunks: CodeChunkRecord[]): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM code_chunks_fts WHERE chunk_id IN (SELECT id FROM code_chunks WHERE file_id = ?)').run(fileId);
      this.db.prepare('DELETE FROM code_chunks WHERE file_id = ?').run(fileId);

      const insertChunk = this.db.prepare(
        `INSERT INTO code_chunks (id, file_id, workspace_id, relative_path, symbol_name, symbol_kind, start_line, end_line, content, sha256)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertFts = this.db.prepare(
        'INSERT INTO code_chunks_fts (chunk_id, workspace_id, relative_path, symbol_name, content) VALUES (?, ?, ?, ?, ?)'
      );

      for (const chunk of chunks) {
        insertChunk.run(
          chunk.id,
          chunk.fileId,
          chunk.workspaceId,
          chunk.relativePath,
          chunk.symbolName ?? null,
          chunk.symbolKind ?? null,
          chunk.startLine,
          chunk.endLine,
          chunk.content,
          chunk.sha256
        );
        insertFts.run(chunk.id, chunk.workspaceId, chunk.relativePath, chunk.symbolName ?? '', chunk.content);
      }
    });
  }

  searchChunksFts(workspaceId: string, query: string, limit = 12): Array<{ chunk: CodeChunkRecord; rank: number }> {
    const cleanTokens = query
      .trim()
      .split(/\s+/)
      .map((t) => t.replace(/["'():*]/g, ''))
      .filter((t) => t.length >= 2);
    if (cleanTokens.length === 0) return [];
    const ftsQuery = cleanTokens.map((t) => `"${t}"`).join(' OR ');

    const rows = this.db
      .prepare(
        `SELECT c.*, bm25(code_chunks_fts) AS rank
         FROM code_chunks_fts f
         JOIN code_chunks c ON c.id = f.chunk_id
         WHERE f.workspace_id = ? AND code_chunks_fts MATCH ?
         ORDER BY rank ASC
         LIMIT ?`
      )
      .all(workspaceId, ftsQuery, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      chunk: mapChunkRow(r),
      rank: Number(r.rank),
    }));
  }

  findChunksBySymbol(workspaceId: string, symbol: string, limit = 12): CodeChunkRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM code_chunks
         WHERE workspace_id = ? AND symbol_name LIKE ?
         ORDER BY start_line ASC
         LIMIT ?`
      )
      .all(workspaceId, `%${symbol}%`, limit) as Array<Record<string, unknown>>;
    return rows.map(mapChunkRow);
  }

  upsertEmbedding(chunkId: string, workspaceId: string, modelId: string, vector: number[]): void {
    const buf = Buffer.from(new Float32Array(vector).buffer);
    this.db
      .prepare(
        `INSERT INTO embeddings (chunk_id, workspace_id, model_id, dimensions, vector, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(chunk_id) DO UPDATE SET
           model_id = excluded.model_id,
           dimensions = excluded.dimensions,
           vector = excluded.vector,
           created_at = excluded.created_at`
      )
      .run(chunkId, workspaceId, modelId, vector.length, buf, new Date().toISOString());
  }

  searchChunksByVector(workspaceId: string, queryVector: number[], limit = 10): Array<{ chunk: CodeChunkRecord; similarity: number }> {
    const rows = this.db
      .prepare(
        `SELECT c.*, e.vector, e.dimensions
         FROM embeddings e
         JOIN code_chunks c ON c.id = e.chunk_id
         WHERE e.workspace_id = ? AND e.dimensions = ?`
      )
      .all(workspaceId, queryVector.length) as Array<Record<string, unknown>>;

    const scored = rows.map((r) => {
      const raw = r.vector as Uint8Array;
      const vec = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
      return {
        chunk: mapChunkRow(r),
        similarity: cosineSimilarity(queryVector, vec),
      };
    });

    scored.sort((a, b) => b.similarity - a.similarity);
    return scored.slice(0, limit);
  }

  getSetting<T = unknown>(key: string): T | undefined {
    const row = this.db.prepare('SELECT value_json FROM user_settings WHERE key = ?').get(key) as
      | { value_json: string }
      | undefined;
    return row ? (JSON.parse(row.value_json) as T) : undefined;
  }

  setSetting(key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO user_settings (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(key, JSON.stringify(value), new Date().toISOString());
  }

  deleteConversation(conversationId: string): void {
    this.runInTransaction(() => {
      const runs = this.db
        .prepare('SELECT id FROM agent_runs WHERE conversation_id = ?')
        .all(conversationId) as Array<{ id: string }>;
      const delToolCalls = this.db.prepare('DELETE FROM tool_calls WHERE agent_run_id = ?');
      for (const r of runs) {
        delToolCalls.run(r.id);
      }
      this.db.prepare('DELETE FROM agent_runs WHERE conversation_id = ?').run(conversationId);
      this.db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(conversationId);
      this.db.prepare('DELETE FROM conversations WHERE id = ?').run(conversationId);
    });
  }

  unregisterModelConfig(id: string): void {
    this.db.prepare('DELETE FROM model_configs WHERE id = ?').run(id);
  }

  recordMessageUsage(
    messageId: string,
    modelId: string,
    inputTokens?: number,
    outputTokens?: number
  ): void {
    this.db
      .prepare(
        `UPDATE messages
         SET model_id = ?, input_tokens = ?, output_tokens = ?
         WHERE id = ?`
      )
      .run(modelId, inputTokens ?? null, outputTokens ?? null, messageId);
  }

  getWorkspaceTokenUsage(workspaceId: string): { inputTokens: number; outputTokens: number } {
    const row = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(m.input_tokens), 0) AS input_tokens,
           COALESCE(SUM(m.output_tokens), 0) AS output_tokens
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         WHERE c.workspace_id = ?`
      )
      .get(workspaceId) as { input_tokens?: number; output_tokens?: number } | undefined;
    return {
      inputTokens: Number(row?.input_tokens ?? 0),
      outputTokens: Number(row?.output_tokens ?? 0),
    };
  }

  upsertAgentSession(session: {
    id: string;
    workspaceId: string;
    conversationId?: string;
    goal: string;
    status: string;
    iterations?: number;
    endedAt?: string;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO agent_sessions (id, workspace_id, conversation_id, goal, status, iterations, started_at, ended_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           iterations = excluded.iterations,
           ended_at = excluded.ended_at`
      )
      .run(
        session.id,
        session.workspaceId,
        session.conversationId ?? null,
        session.goal,
        session.status,
        session.iterations ?? 0,
        now,
        session.endedAt ?? null
      );
  }

  getAgentSession(id: string):
    | {
        id: string;
        workspaceId: string;
        conversationId?: string;
        goal: string;
        status: string;
        iterations: number;
        startedAt: string;
        endedAt?: string;
      }
    | undefined {
    const row = this.db.prepare('SELECT * FROM agent_sessions WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return undefined;
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      conversationId: row.conversation_id ? String(row.conversation_id) : undefined,
      goal: String(row.goal),
      status: String(row.status),
      iterations: Number(row.iterations ?? 0),
      startedAt: String(row.started_at),
      endedAt: row.ended_at ? String(row.ended_at) : undefined,
    };
  }

  clearWorkspaceEmbeddings(workspaceId: string): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM embeddings WHERE workspace_id = ?').run(workspaceId);
      this.db.prepare('DELETE FROM embedding_metadata WHERE workspace_id = ?').run(workspaceId);
    });
  }

  getChunksByRelativePath(workspaceId: string, relativePath: string, limit = 6): CodeChunkRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM code_chunks
         WHERE workspace_id = ? AND relative_path = ?
         ORDER BY start_line ASC
         LIMIT ?`
      )
      .all(workspaceId, relativePath.replace(/\\/g, '/'), limit) as Array<Record<string, unknown>>;
    return rows.map(mapChunkRow);
  }

  upsertEmbeddingMetadata(meta: {
    workspaceId: string;
    modelId: string;
    dimensions: number;
    chunkCount: number;
  }): void {
    this.db
      .prepare(
        `INSERT INTO embedding_metadata (workspace_id, model_id, dimensions, chunk_count, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           model_id = excluded.model_id,
           dimensions = excluded.dimensions,
           chunk_count = excluded.chunk_count,
           updated_at = excluded.updated_at`
      )
      .run(meta.workspaceId, meta.modelId, meta.dimensions, meta.chunkCount, new Date().toISOString());
  }

  getEmbeddingMetadata(workspaceId: string):
    | {
        workspaceId: string;
        modelId: string;
        dimensions: number;
        chunkCount: number;
        updatedAt: string;
      }
    | undefined {
    const row = this.db
      .prepare('SELECT * FROM embedding_metadata WHERE workspace_id = ?')
      .get(workspaceId) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    return {
      workspaceId: String(row.workspace_id),
      modelId: String(row.model_id),
      dimensions: Number(row.dimensions),
      chunkCount: Number(row.chunk_count),
      updatedAt: String(row.updated_at),
    };
  }
}

function mapChunkRow(r: Record<string, unknown>): CodeChunkRecord {
  return {
    id: String(r.id),
    fileId: String(r.file_id),
    workspaceId: String(r.workspace_id),
    relativePath: String(r.relative_path),
    symbolName: r.symbol_name ? String(r.symbol_name) : undefined,
    symbolKind: r.symbol_kind ? String(r.symbol_kind) : undefined,
    startLine: Number(r.start_line),
    endLine: Number(r.end_line),
    content: String(r.content),
    sha256: String(r.sha256),
  };
}

function cosineSimilarity(a: number[], b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
