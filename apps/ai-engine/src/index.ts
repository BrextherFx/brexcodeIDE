import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { AgentOrchestrator } from '@brexcode/agent-core';
import { HybridRetriever } from '@brexcode/code-retrieval';
import { CodebaseIndexer } from '@brexcode/codebase-indexer';
import {
  CompositeSecretResolver,
  ensureBrexCodeDirectories,
  resolveBrexCodePaths,
} from '@brexcode/config';
import { BrexCodeDatabase } from '@brexcode/database';
import { createDefaultLocalModelPresets, ModelManager } from '@brexcode/model-providers';
import type {
  ActiveFileContext,
  InteractionMode,
  ModelConfig,
  ProposedPatch,
  ProviderKind,
} from '@brexcode/shared-types';
import { isSecretRelativePath, resolveWorkspacePath, ToolRegistry } from '@brexcode/tool-registry';

export interface AiEngineOptions {
  port?: number;
  host?: string;
  dbPath?: string;
  localOnlyMode?: boolean;
  authToken?: string;
  fetchImpl?: typeof fetch;
}

export interface AiEngineInstance {
  server: http.Server;
  db: BrexCodeDatabase;
  models: ModelManager;
  port: number;
  close(): Promise<void>;
}

export async function createAiEngineServer(options: AiEngineOptions = {}): Promise<AiEngineInstance> {
  const paths = resolveBrexCodePaths();
  let dbPath = options.dbPath;
  if (!dbPath) {
    ensureBrexCodeDirectories(paths);
    dbPath = paths.databasePath;
  }

  const db = new BrexCodeDatabase(dbPath);
  const secretResolver = new CompositeSecretResolver(process.env);
  const models = new ModelManager({
    secretResolver,
    localOnlyMode: options.localOnlyMode ?? false,
    fetchImpl: options.fetchImpl,
  });

  const existingModels = db.listModelConfigs();
  const initialModels = existingModels.length > 0 ? existingModels : createDefaultLocalModelPresets();
  for (const cfg of initialModels) {
    const resolvedKey = cfg.credentialRef ? await secretResolver.resolve(cfg.credentialRef) : undefined;
    const effective = !cfg.isLocal && resolvedKey ? { ...cfg, enabled: true } : cfg;
    db.upsertModelConfig(effective);
    models.registerModel(effective);
  }

  const indexer = new CodebaseIndexer(db);
  const retriever = new HybridRetriever(db);
  const tools = new ToolRegistry();
  const orchestrator = new AgentOrchestrator(db, models, tools, retriever);
  const authToken = options.authToken ?? process.env.BREXCODE_ENGINE_TOKEN;

  const server = http.createServer(async (req, res) => {
    setCorsHeaders(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);

    if (authToken && url.pathname !== '/health' && !isAuthorizedRequest(req, authToken)) {
      return sendJson(res, 401, { error: 'Unauthorized: invalid or missing bearer token.' });
    }

    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        return sendJson(res, 200, {
          ok: true,
          service: 'brexcode-ai-engine',
          localOnlyMode: models.isLocalOnlyMode(),
        });
      }

      if (req.method === 'GET' && url.pathname === '/models') {
        return sendJson(res, 200, {
          models: models.listConfiguredModels(),
          localOnlyMode: models.isLocalOnlyMode(),
        });
      }

      if (req.method === 'POST' && url.pathname === '/models/register') {
        const body = await readJsonBody<ModelConfig>(req);
        db.upsertModelConfig(body);
        models.registerModel(body);
        return sendJson(res, 200, { ok: true, model: body });
      }

      if (req.method === 'POST' && url.pathname === '/models/discover') {
        const body = await readJsonBody<{
          provider: ProviderKind;
          baseUrl?: string;
          credentialRef?: string;
        }>(req);
        const discovered = await models.discoverModels(body.provider, body.baseUrl, body.credentialRef);
        return sendJson(res, 200, { models: discovered });
      }

      if (req.method === 'POST' && url.pathname === '/settings/local-only') {
        const body = await readJsonBody<{ enabled: boolean }>(req);
        models.setLocalOnlyMode(Boolean(body.enabled));
        db.setSetting('localOnlyMode', Boolean(body.enabled));
        return sendJson(res, 200, { localOnlyMode: models.isLocalOnlyMode() });
      }

      if (req.method === 'POST' && url.pathname === '/workspaces/index') {
        const body = await readJsonBody<{ workspaceRoot: string }>(req);
        const summary = indexer.indexWorkspace(body.workspaceRoot);
        return sendJson(res, 200, summary);
      }

      if (req.method === 'GET' && url.pathname === '/conversations') {
        const workspaceRoot = url.searchParams.get('workspaceRoot');
        if (!workspaceRoot) {
          return sendJson(res, 400, { error: 'workspaceRoot query parameter is required.' });
        }
        const ws = db.upsertWorkspace(workspaceRoot);
        return sendJson(res, 200, { workspace: ws, conversations: db.listConversations(ws.id) });
      }

      if (req.method === 'POST' && url.pathname === '/conversations') {
        const body = await readJsonBody<{
          workspaceRoot: string;
          title?: string;
          mode?: InteractionMode;
          modelConfigId?: string;
        }>(req);
        const ws = db.upsertWorkspace(body.workspaceRoot);
        const conv = db.createConversation(ws.id, body.title || 'BrexCode Session', body.mode || 'ask', body.modelConfigId);
        return sendJson(res, 201, { workspace: ws, conversation: conv });
      }

      if (req.method === 'POST' && url.pathname === '/agent/run') {
        const body = await readJsonBody<{
          workspaceRoot: string;
          conversationId?: string;
          mode: InteractionMode;
          prompt: string;
          modelConfigId?: string;
          activeFile?: ActiveFileContext;
          approvedToolCallIds?: string[];
        }>(req);

        const ws = db.upsertWorkspace(body.workspaceRoot);
        const conversationId =
          body.conversationId ||
          db.createConversation(ws.id, body.prompt.slice(0, 60), body.mode, body.modelConfigId).id;

        res.writeHead(200, {
          'content-type': 'application/x-ndjson; charset=utf-8',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });

        const controller = new AbortController();
        req.on('close', () => controller.abort());

        for await (const event of orchestrator.run({
          workspaceId: ws.id,
          workspaceRoot: ws.rootPath,
          conversationId,
          mode: body.mode,
          prompt: body.prompt,
          modelConfigId: body.modelConfigId,
          activeFile: body.activeFile,
          approvedToolCallIds: body.approvedToolCallIds,
          signal: controller.signal,
        })) {
          res.write(`${JSON.stringify({ conversationId, event })}\n`);
        }
        res.end();
        return;
      }

      if (req.method === 'POST' && url.pathname === '/patches/apply') {
        const body = await readJsonBody<{ workspaceRoot: string; patch: ProposedPatch }>(req);
        const ws = db.upsertWorkspace(body.workspaceRoot);
        const resolved = resolveWorkspacePath(body.workspaceRoot, body.patch.relativePath);
        if (isSecretRelativePath(resolved.relativePath)) {
          return sendJson(res, 403, { error: 'Refusing to write secret file.' });
        }
        const currentOnDisk = fs.existsSync(resolved.absolutePath)
          ? fs.readFileSync(resolved.absolutePath, 'utf8')
          : body.patch.originalContent;
        db.savePatchSnapshot({
          id: body.patch.id,
          workspaceId: ws.id,
          relativePath: resolved.relativePath,
          originalContent: currentOnDisk,
          proposedContent: body.patch.proposedContent,
          state: 'applied',
        });
        fs.mkdirSync(path.dirname(resolved.absolutePath), { recursive: true });
        fs.writeFileSync(resolved.absolutePath, body.patch.proposedContent, 'utf8');
        return sendJson(res, 200, {
          patch: { ...body.patch, state: 'applied' },
          snapshotId: body.patch.id,
        });
      }

      if (req.method === 'POST' && url.pathname === '/patches/rollback') {
        const body = await readJsonBody<{ workspaceRoot: string; snapshotId: string }>(req);
        const snap = db.getPatchSnapshot(body.snapshotId);
        if (!snap) {
          return sendJson(res, 404, { error: `Snapshot not found: ${body.snapshotId}` });
        }
        const resolved = resolveWorkspacePath(body.workspaceRoot, snap.relativePath);
        if (isSecretRelativePath(resolved.relativePath)) {
          return sendJson(res, 403, { error: 'Refusing to write secret file.' });
        }
        fs.mkdirSync(path.dirname(resolved.absolutePath), { recursive: true });
        fs.writeFileSync(resolved.absolutePath, snap.originalContent, 'utf8');
        db.markSnapshotRestored(snap.id);
        return sendJson(res, 200, { ok: true, snapshotId: snap.id, relativePath: snap.relativePath });
      }

      return sendJson(res, 404, { error: `Not found: ${url.pathname}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: message });
      } else {
        res.end();
      }
    }
  });

  const host = options.host ?? '127.0.0.1';
  const listenPort = options.port ?? Number(process.env.BREXCODE_ENGINE_PORT || 4389);

  await new Promise<void>((resolve) => {
    server.listen(listenPort, host, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : listenPort;

  return {
    server,
    db,
    models,
    port: actualPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          db.close();
          if (err) reject(err);
          else resolve();
        });
      }),
  };
}

function setCorsHeaders(res: http.ServerResponse): void {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type, authorization');
}

function isAuthorizedRequest(req: http.IncomingMessage, expectedToken: string): boolean {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return false;
  const provided = header.slice('Bearer '.length).trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

async function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return (raw ? JSON.parse(raw) : {}) as T;
}
