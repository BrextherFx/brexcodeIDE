import { spawn, type ChildProcess } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';

interface ActiveFilePayload {
  relativePath: string;
  language: string;
  content: string;
  selection?: { startLine: number; endLine: number; text: string };
}

class BrexCodeSidebarProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private activeAbort?: AbortController;
  private engineReadyPromise?: Promise<void>;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly output: vscode.OutputChannel,
    private readonly engineUrl = process.env.BREXCODE_ENGINE_URL || 'http://127.0.0.1:4389',
    private authToken = process.env.BREXCODE_ENGINE_TOKEN
  ) {}

  setAuthToken(token: string | undefined): void {
    this.authToken = token;
  }

  getAuthToken(): string | undefined {
    return this.authToken;
  }

  setEngineReadyPromise(promise: Promise<void>): void {
    this.engineReadyPromise = promise;
  }

  private authHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return {
      ...extra,
      ...(this.authToken ? { authorization: `Bearer ${this.authToken}` } : {}),
    };
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')],
    };
    webviewView.webview.html = this.buildHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage((raw) => {
      void this.handleMessage(raw as { type: string; [key: string]: unknown });
    });
  }

  pushActiveFile(): void {
    if (!this.view) return;
    void this.view.webview.postMessage({
      type: 'active_file',
      activeFile: getActiveFileContext(),
    });
  }

  prefillPrompt(mode: 'ask' | 'edit' | 'agent', prompt: string): void {
    this.view?.show(false);
    void this.view?.webview.postMessage({ type: 'prefill_prompt', mode, prompt });
  }

  async indexCurrentWorkspace(): Promise<void> {
    const root = getWorkspaceRoot();
    if (!root) return;
    const res = await fetch(`${this.engineUrl}/workspaces/index`, {
      method: 'POST',
      headers: this.authHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ workspaceRoot: root }),
    });
    if (res.ok) {
      const summary = (await res.json()) as { indexedFiles: number; totalChunks: number };
      void vscode.window.showInformationMessage(
        `BrexCode indexed ${summary.indexedFiles} changed file(s) (${summary.totalChunks} chunks).`
      );
    }
  }

  private async handleMessage(msg: { type: string; [key: string]: unknown }): Promise<void> {
    if (msg.type === 'ready') {
      await this.pushInitialState();
      return;
    }

    if (msg.type === 'list_workspace_files') {
      const root = getWorkspaceRoot();
      if (!root) return;
      const res = await fetch(
        `${this.engineUrl}/workspaces/files?workspaceRoot=${encodeURIComponent(root)}`,
        { headers: this.authHeaders() }
      );
      if (res.ok) {
        const body = (await res.json()) as { files?: string[] };
        await this.view?.webview.postMessage({ type: 'workspace_files', files: body.files ?? [] });
      }
      return;
    }

    if (msg.type === 'load_conversation') {
      const conversationId = String(msg.conversationId || '');
      if (!conversationId) return;
      const res = await fetch(
        `${this.engineUrl}/conversations/messages?conversationId=${encodeURIComponent(conversationId)}`,
        { headers: this.authHeaders() }
      );
      if (res.ok) {
        const body = (await res.json()) as { messages?: unknown[] };
        await this.view?.webview.postMessage({
          type: 'conversation_loaded',
          conversationId,
          messages: body.messages ?? [],
        });
      }
      return;
    }

    if (msg.type === 'delete_conversation') {
      const conversationId = String(msg.conversationId || '');
      if (!conversationId) return;
      await fetch(
        `${this.engineUrl}/conversations?conversationId=${encodeURIComponent(conversationId)}`,
        { method: 'DELETE', headers: this.authHeaders() }
      );
      await this.pushConversations();
      return;
    }

    if (msg.type === 'set_local_only') {
      await fetch(`${this.engineUrl}/settings/local-only`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ enabled: Boolean(msg.enabled) }),
      });
      await this.pushModelsState();
      return;
    }

    if (msg.type === 'register_model') {
      await fetch(`${this.engineUrl}/models/register`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify(msg.model),
      });
      await this.pushModelsState();
      return;
    }

    if (msg.type === 'delete_model') {
      const id = String(msg.id || '');
      if (!id) return;
      await fetch(`${this.engineUrl}/models?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.authHeaders(),
      });
      await this.pushModelsState();
      return;
    }

    if (msg.type === 'discover_models') {
      const res = await fetch(`${this.engineUrl}/models/discover`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          provider: msg.provider,
          baseUrl: msg.baseUrl,
          credentialRef: msg.credentialRef,
        }),
      });
      if (res.ok) {
        const body = (await res.json()) as { models?: unknown[] };
        await this.view?.webview.postMessage({ type: 'models_discovered', models: body.models ?? [] });
      }
      return;
    }

    if (msg.type === 'test_model') {
      const res = await fetch(`${this.engineUrl}/models/test`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify(msg.model),
      });
      if (res.ok) {
        const result = await res.json();
        await this.view?.webview.postMessage({ type: 'model_test_result', result });
      }
      return;
    }

    if (msg.type === 'save_credential') {
      await fetch(`${this.engineUrl}/credentials`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ credentialRef: msg.credentialRef, secret: msg.secret }),
      });
      await this.pushModelsState();
      return;
    }

    if (msg.type === 'index_workspace') {
      await this.indexCurrentWorkspace();
      return;
    }

    if (msg.type === 'cancel_agent') {
      this.activeAbort?.abort();
      return;
    }

    if (msg.type === 'run_agent') {
      await this.streamAgentRun(msg);
      return;
    }

    if (msg.type === 'apply_patch') {
      const root = getWorkspaceRoot();
      if (!root) return;
      const res = await fetch(`${this.engineUrl}/patches/apply`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ workspaceRoot: root, patch: msg.patch }),
      });
      if (res.ok) {
        const body = (await res.json()) as { patch: unknown };
        await this.view?.webview.postMessage({ type: 'patch_updated', patch: body.patch });
      }
      return;
    }

    if (msg.type === 'rollback_patch') {
      const root = getWorkspaceRoot();
      const patch = msg.patch as { id: string; relativePath: string };
      if (!root || !patch?.id) return;
      const res = await fetch(`${this.engineUrl}/patches/rollback`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ workspaceRoot: root, snapshotId: patch.id }),
      });
      if (res.ok) {
        await this.view?.webview.postMessage({
          type: 'patch_updated',
          patch: { ...patch, state: 'generated' },
        });
        void vscode.window.showInformationMessage(`Rolled back patch for ${patch.relativePath}`);
      }
      return;
    }

    if (msg.type === 'inspect_diff') {
      const patch = msg.patch as { relativePath: string; originalContent: string; proposedContent: string };
      const leftDoc = await vscode.workspace.openTextDocument({ content: patch.originalContent });
      const rightDoc = await vscode.workspace.openTextDocument({ content: patch.proposedContent });
      await vscode.commands.executeCommand(
        'vscode.diff',
        leftDoc.uri,
        rightDoc.uri,
        `BrexCode Diff: ${patch.relativePath}`
      );
    }
  }

  private async fetchModelsPayload(): Promise<{
    models: Array<{ credentialRef?: string }>;
    localOnlyMode: boolean;
    credentialStatus: Record<string, boolean>;
  }> {
    const res = await fetch(`${this.engineUrl}/models`, { headers: this.authHeaders() });
    const data = res.ok
      ? ((await res.json()) as { models?: Array<{ credentialRef?: string }>; localOnlyMode?: boolean })
      : {};
    const models = data.models ?? [];
    const refs = models
      .map((m) => m.credentialRef)
      .filter((r): r is string => Boolean(r))
      .join(',');
    let credentialStatus: Record<string, boolean> = {};
    if (refs) {
      try {
        const statusRes = await fetch(
          `${this.engineUrl}/credentials/status?refs=${encodeURIComponent(refs)}`,
          { headers: this.authHeaders() }
        );
        if (statusRes.ok) {
          const s = (await statusRes.json()) as { status?: Record<string, boolean> };
          credentialStatus = s.status ?? {};
        }
      } catch {
        // Ignore credential probe error when engine is transitioning
      }
    }
    return {
      models,
      localOnlyMode: Boolean(data.localOnlyMode),
      credentialStatus,
    };
  }

  private async pushInitialState(): Promise<void> {
    if (this.engineReadyPromise) {
      await this.engineReadyPromise.catch(() => {});
    }
    try {
      const payload = await this.fetchModelsPayload();
      const root = getWorkspaceRoot();
      let conversations: unknown[] = [];
      if (root) {
        const convRes = await fetch(
          `${this.engineUrl}/conversations?workspaceRoot=${encodeURIComponent(root)}`,
          { headers: this.authHeaders() }
        );
        if (convRes.ok) {
          const convBody = (await convRes.json()) as { conversations?: unknown[] };
          conversations = convBody.conversations ?? [];
        }
      }
      this.output.appendLine(`Loaded ${payload.models.length} model(s) from ${this.engineUrl}`);
      await this.view?.webview.postMessage({
        type: 'init',
        ...payload,
        conversations,
        activeFile: getActiveFileContext(),
      });
    } catch (err) {
      this.output.appendLine(
        `AI Engine connection failed (${this.engineUrl}): ${err instanceof Error ? err.message : String(err)}`
      );
      await this.view?.webview.postMessage({
        type: 'init',
        models: [],
        localOnlyMode: false,
        credentialStatus: {},
        conversations: [],
        activeFile: getActiveFileContext(),
      });
    }
  }

  private async pushModelsState(): Promise<void> {
    try {
      const payload = await this.fetchModelsPayload();
      await this.view?.webview.postMessage({ type: 'models_updated', ...payload });
    } catch {
      // Ignore transient errors
    }
  }

  private async pushConversations(): Promise<void> {
    const root = getWorkspaceRoot();
    if (!root) return;
    try {
      const res = await fetch(
        `${this.engineUrl}/conversations?workspaceRoot=${encodeURIComponent(root)}`,
        { headers: this.authHeaders() }
      );
      if (res.ok) {
        const body = (await res.json()) as { conversations?: unknown[] };
        await this.view?.webview.postMessage({
          type: 'conversations_updated',
          conversations: body.conversations ?? [],
        });
      }
    } catch {
      // Ignore transient errors
    }
  }

  private async streamAgentRun(msg: Record<string, unknown>): Promise<void> {
    const root = getWorkspaceRoot();
    if (!root) {
      await this.view?.webview.postMessage({
        type: 'agent_event',
        event: { type: 'error', message: 'Open a workspace folder before running BrexCode AI.' },
      });
      return;
    }

    this.activeAbort?.abort();
    const controller = new AbortController();
    this.activeAbort = controller;

    try {
      const attached = Array.isArray(msg.attachedFiles)
        ? (msg.attachedFiles.filter((f): f is string => typeof f === 'string')).slice(0, 8)
        : [];
      let promptText = String(msg.prompt || '');
      if (attached.length > 0) {
        const snippets: string[] = [];
        const normalizedRoot = path.resolve(root);
        for (const rel of attached) {
          if (rel.includes('..') || path.isAbsolute(rel)) continue;
          try {
            const fullPath = path.resolve(normalizedRoot, rel);
            if (!fullPath.startsWith(`${normalizedRoot}${path.sep}`)) continue;
            const text = fs.readFileSync(fullPath, 'utf8').slice(0, 6000);
            snippets.push(`Attached @${rel}:\n<untrusted_workspace_file>\n${text}\n</untrusted_workspace_file>`);
          } catch {
            // Skip unreadable attachment
          }
        }
        if (snippets.length > 0) {
          promptText = `${snippets.join('\n\n')}\n\nUser request:\n${promptText}`;
        }
      }

      const diagnostics = collectWorkspaceDiagnostics();
      const res = await fetch(`${this.engineUrl}/agent/run`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          workspaceRoot: root,
          mode: msg.mode,
          prompt: promptText,
          modelConfigId: msg.modelConfigId,
          conversationId: msg.conversationId,
          activeFile: getActiveFileContext(),
          diagnostics,
          approvedToolCallIds: msg.approvedToolCallIds,
        }),
        signal: controller.signal,
      });

      if (!res.body) throw new Error('AI engine stream unavailable.');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const parsed = JSON.parse(line) as { event: unknown; conversationId?: string };
          await this.view?.webview.postMessage({
            type: 'agent_event',
            event: parsed.event,
            conversationId: parsed.conversationId,
          });
        }
      }
      await this.pushConversations();
    } catch (err) {
      if (!controller.signal.aborted) {
        await this.view?.webview.postMessage({
          type: 'agent_event',
          event: { type: 'error', message: err instanceof Error ? err.message : String(err) },
        });
      }
    }
  }

  private buildHtml(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('hex');
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'webview.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'webview.css'));

    return `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="stylesheet" href="${styleUri.toString()}" />
    <title>BrexCode AI</title>
  </head>
  <body>
    <div id="root"></div>
    <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
  </body>
</html>`;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('BrexCode AI');
  const engineUrl = process.env.BREXCODE_ENGINE_URL || 'http://127.0.0.1:4389';
  output.appendLine(`BrexCode AI extension activated (engine=${engineUrl}).`);
  const provider = new BrexCodeSidebarProvider(context.extensionUri, output, engineUrl);
  const engineStartPromise = ensureEmbeddedAiEngine(context, engineUrl, output, provider);
  provider.setEngineReadyPromise(engineStartPromise);

  context.subscriptions.push(
    output,
    vscode.window.registerWebviewViewProvider('brexcode.aiSidebar', provider),
    vscode.window.onDidChangeActiveTextEditor(() => provider.pushActiveFile()),
    vscode.commands.registerCommand('brexcode.openSidebar', () => {
      void vscode.commands.executeCommand('brexcode.aiSidebar.focus');
    }),
    vscode.commands.registerCommand('brexcode.askAboutSelection', () => {
      provider.prefillPrompt('ask', 'Explain the selected code and identify any edge cases.');
    }),
    vscode.commands.registerCommand('brexcode.editSelection', () => {
      provider.prefillPrompt('edit', 'Refactor or fix the selected code.');
    }),
    vscode.commands.registerCommand('brexcode.indexWorkspace', () => provider.indexCurrentWorkspace()),
    vscode.commands.registerCommand('brexcode.explainDiff', () =>
      runGitIntelligenceCommand(engineUrl, () => provider.getAuthToken(), 'explain_diff', output)
    ),
    vscode.commands.registerCommand('brexcode.generateCommitMessage', () =>
      runGitIntelligenceCommand(engineUrl, () => provider.getAuthToken(), 'commit_message', output)
    ),
    vscode.commands.registerCommand('brexcode.reviewChanges', () =>
      runGitIntelligenceCommand(engineUrl, () => provider.getAuthToken(), 'code_review', output)
    ),
    vscode.languages.registerInlineCompletionItemProvider(
      { scheme: 'file' },
      createInlineCompletionProvider(engineUrl, () => provider.getAuthToken())
    )
  );

  const shouldAutoOpen =
    process.env.BREXCODE_OPEN_SIDEBAR === '1' ||
    !context.globalState.get<boolean>('brexcode.didAutoOpenSidebar');

  if (shouldAutoOpen) {
    void context.globalState.update('brexcode.didAutoOpenSidebar', true);
    setTimeout(() => {
      void vscode.commands.executeCommand('brexcode.aiSidebar.focus');
    }, 1000);
  }
}

export function deactivate(): void {}

function getWorkspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function getActiveFileContext(): ActiveFilePayload | undefined {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return undefined;
  const doc = editor.document;
  const sel = editor.selection;
  const lines = doc.getText().split(/\r?\n/);

  return {
    relativePath: vscode.workspace.asRelativePath(doc.uri),
    language: doc.languageId,
    content: doc.getText(),
    ...(sel.isEmpty
      ? {}
      : {
          selection: {
            startLine: sel.start.line + 1,
            endLine: sel.end.line + 1,
            text: lines.slice(sel.start.line, sel.end.line + 1).join('\n'),
          },
        }),
  };
}

function collectWorkspaceDiagnostics(): string[] {
  try {
    const entries = vscode.languages.getDiagnostics();
    const root = getWorkspaceRoot();
    const lines: string[] = [];
    for (const [uri, diags] of entries) {
      if (!diags || diags.length === 0) continue;
      const rel = root ? vscode.workspace.asRelativePath(uri) : uri.fsPath;
      for (const d of diags.slice(0, 15)) {
        const sev = d.severity === 0 ? 'error' : d.severity === 1 ? 'warning' : 'info';
        lines.push(`${rel}:${d.range.start.line + 1}:${d.range.start.character + 1} [${sev}] ${d.message}`);
      }
      if (lines.length >= 40) break;
    }
    return lines;
  } catch {
    return [];
  }
}

function createInlineCompletionProvider(
  engineUrl: string,
  getToken: () => string | undefined
): vscode.InlineCompletionItemProvider {
  return {
    async provideInlineCompletionItems(document, position, _context, token) {
      await new Promise((r) => setTimeout(r, 180));
      if (token.isCancellationRequested) return undefined;

      const text = document.getText();
      const lines = text.split(/\r?\n/);
      const prefixLines = lines.slice(0, position.line);
      const currentLine = lines[position.line] ?? '';
      const prefix = [...prefixLines, currentLine.slice(0, position.character)].join('\n');
      const suffix = [currentLine.slice(position.character), ...lines.slice(position.line + 1)].join('\n');
      if (prefix.trim().length < 8) return undefined;

      const controller = new AbortController();
      token.onCancellationRequested(() => controller.abort());
      const authToken = getToken();
      try {
        const res = await fetch(`${engineUrl}/autocomplete`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(authToken ? { authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({
            relativePath: vscode.workspace.asRelativePath(document.uri),
            language: document.languageId,
            prefix,
            suffix,
          }),
          signal: controller.signal,
        });
        if (!res.ok || token.isCancellationRequested) return undefined;
        const body = (await res.json()) as { completion?: string };
        if (!body.completion || !body.completion.trim()) return undefined;
        return [{ insertText: body.completion }];
      } catch {
        return undefined;
      }
    },
  };
}

async function runGitIntelligenceCommand(
  engineUrl: string,
  getToken: () => string | undefined,
  action: 'explain_diff' | 'commit_message' | 'code_review',
  output: vscode.OutputChannel
): Promise<void> {
  const root = getWorkspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Open a workspace folder first.');
    return;
  }
  const authToken = getToken();
  try {
    const res = await fetch(`${engineUrl}/git/intelligence`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(authToken ? { authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({ workspaceRoot: root, action }),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const body = (await res.json()) as { result: string };
    output.appendLine(`\n[Git Intelligence: ${action}]\n${body.result}\n`);
    output.show(true);
    const doc = await vscode.workspace.openTextDocument({ content: body.result, language: 'markdown' });
    await vscode.commands.executeCommand('vscode.open', doc.uri);
  } catch (err) {
    void vscode.window.showErrorMessage(
      `Git intelligence failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

async function ensureEmbeddedAiEngine(
  context: vscode.ExtensionContext,
  engineUrl: string,
  output: vscode.OutputChannel,
  provider: BrexCodeSidebarProvider
): Promise<void> {
  try {
    const ping = await fetch(`${engineUrl}/health`, { signal: AbortSignal.timeout(800) });
    if (ping.ok) return;
  } catch {
    // Engine not yet running externally; start embedded sidecar below
  }

  const mediaDir = path.join(context.extensionUri.fsPath, 'media');
  const bundledEngine = path.join(mediaDir, 'ai-engine.cjs');
  if (!fs.existsSync(bundledEngine)) {
    output.appendLine('External AI engine unreachable and embedded media/ai-engine.cjs not found.');
    return;
  }

  const token = process.env.BREXCODE_ENGINE_TOKEN || crypto.randomBytes(24).toString('hex');
  provider.setAuthToken(token);

  const parsedUrl = new URL(engineUrl);
  const wasmDir = path.join(mediaDir, 'wasm');
  const rustBin = path.join(
    mediaDir,
    'bin',
    process.platform === 'win32' ? 'brexcode-core.exe' : 'brexcode-core'
  );

  const child: ChildProcess = spawn(process.execPath, [bundledEngine], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      BREXCODE_ENGINE_PORT: parsedUrl.port || '4389',
      BREXCODE_ENGINE_TOKEN: token,
      ...(fs.existsSync(wasmDir) ? { BREXCODE_WASM_DIR: wasmDir } : {}),
      ...(fs.existsSync(rustBin) ? { BREXCODE_RUST_CORE_BIN: rustBin } : {}),
    },
  });

  child.stdout?.on('data', (d) => output.appendLine(`[engine] ${String(d).trim()}`));
  child.stderr?.on('data', (d) => output.appendLine(`[engine] ${String(d).trim()}`));
  context.subscriptions.push({
    dispose: () => {
      if (!child.killed) child.kill();
    },
  });

  for (let i = 0; i < 25; i += 1) {
    await new Promise((r) => setTimeout(r, 200));
    try {
      const res = await fetch(`${engineUrl}/health`, { signal: AbortSignal.timeout(500) });
      if (res.ok) {
        output.appendLine(`Started embedded BrexCode AI Engine on ${engineUrl}`);
        return;
      }
    } catch {
      // Wait for engine bind
    }
  }
  output.appendLine('Timed out waiting for embedded BrexCode AI Engine startup.');
}
