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
  private studioPanel?: vscode.WebviewPanel;
  private modelsPanel?: vscode.WebviewPanel;
  private activeAbort?: AbortController;
  private engineReadyPromise?: Promise<void>;
  private currentConversationId?: string;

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
    webviewView.webview.html = this.buildHtml(webviewView.webview, 'sidebar');

    webviewView.webview.onDidReceiveMessage((raw) => {
      void this.handleMessage(webviewView.webview, raw as { type: string; [key: string]: unknown });
    });
  }

  private async postAll(message: unknown): Promise<void> {
    if (this.view) {
      await this.view.webview.postMessage(message);
    }
    if (this.studioPanel) {
      await this.studioPanel.webview.postMessage(message);
    }
    if (this.modelsPanel) {
      await this.modelsPanel.webview.postMessage(message);
    }
  }

  async openModelSettingsTab(): Promise<void> {
    if (this.modelsPanel) {
      this.modelsPanel.reveal(vscode.ViewColumn.One, false);
      await this.pushInitialState(this.modelsPanel.webview);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      'brexcode.modelSettings',
      'Local Model Server',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')],
      }
    );
    this.modelsPanel = panel;
    panel.webview.html = this.buildHtml(panel.webview, 'models');
    panel.webview.onDidReceiveMessage((raw) => {
      void this.handleMessage(panel.webview, raw as { type: string; [key: string]: unknown });
    });
    panel.onDidDispose(() => {
      if (this.modelsPanel === panel) {
        this.modelsPanel = undefined;
      }
    });
  }

  isStudioOpen(): boolean {
    return Boolean(this.studioPanel?.visible);
  }

  async openAgentStudio(conversationId?: string): Promise<void> {
    if (conversationId) this.currentConversationId = conversationId;
    const binName = process.platform === 'win32' ? 'brexcode-agents.exe' : 'brexcode-agents';
    const candidates = [
      path.join(path.dirname(process.execPath), binName),
      path.join(this.extensionUri.fsPath, 'media', 'bin', binName),
    ];
    const standaloneBin = candidates.find((p) => fs.existsSync(p));
    if (standaloneBin && process.env.BREXCODE_OPEN_STUDIO !== '1') {
      const root = getWorkspaceRoot();
      const child = spawn(standaloneBin, root ? [root] : [], {
        detached: true,
        stdio: 'ignore',
        env: {
          ...process.env,
          BREXCODE_ENGINE_URL: this.engineUrl,
          ...(this.authToken ? { BREXCODE_ENGINE_TOKEN: this.authToken } : {}),
        },
      });
      child.unref();
      return;
    }

    if (this.studioPanel) {
      this.studioPanel.reveal(vscode.ViewColumn.One, false);
      await this.pushInitialState(this.studioPanel.webview);
    } else {
      const panel = vscode.window.createWebviewPanel(
        'brexcode.agentStudio',
        'BrexCode Agent',
        vscode.ViewColumn.One,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')],
        }
      );
      this.studioPanel = panel;
      panel.webview.html = this.buildHtml(panel.webview, 'studio');
      panel.webview.onDidReceiveMessage((raw) => {
        void this.handleMessage(panel.webview, raw as { type: string; [key: string]: unknown });
      });
      panel.onDidDispose(() => {
        if (this.studioPanel === panel) {
          this.studioPanel = undefined;
        }
      });
    }
    await vscode.commands.executeCommand('workbench.action.closeSidebar');
    await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar');
  }

  async switchToIde(
    target: 'editor' | 'files' | 'terminal' = 'editor',
    conversationId?: string,
    relativePath?: string
  ): Promise<void> {
    if (conversationId) this.currentConversationId = conversationId;
    if (this.studioPanel) {
      const toClose = this.studioPanel;
      this.studioPanel = undefined;
      toClose.dispose();
    }
    await vscode.commands.executeCommand('workbench.view.explorer');
    await vscode.commands.executeCommand('brexcode.aiSidebar.focus');
    if (relativePath) {
      const root = getWorkspaceRoot();
      if (root && !relativePath.includes('..') && !path.isAbsolute(relativePath)) {
        const resolved = path.resolve(root, relativePath);
        if (resolved.startsWith(`${path.resolve(root)}${path.sep}`) && fs.existsSync(resolved)) {
          await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(resolved));
        }
      }
    }
    if (target === 'terminal') {
      await vscode.commands.executeCommand('workbench.action.terminal.focus');
    }
    if (this.view && this.currentConversationId) {
      await this.syncConversationToWebview(this.view.webview, this.currentConversationId);
    }
  }

  async toggleAgentStudio(): Promise<void> {
    if (this.studioPanel) {
      await this.switchToIde('editor');
    } else {
      await this.openAgentStudio();
    }
  }

  pushActiveFile(): void {
    void this.postAll({
      type: 'active_file',
      activeFile: getActiveFileContext(),
    });
  }

  prefillPrompt(mode: 'ask' | 'edit' | 'agent', prompt: string): void {
    if (this.studioPanel) {
      this.studioPanel.reveal(vscode.ViewColumn.One, false);
    } else {
      this.view?.show(false);
    }
    void this.postAll({ type: 'prefill_prompt', mode, prompt });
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

  private async syncConversationToWebview(webview: vscode.Webview, conversationId: string): Promise<void> {
    if (!conversationId) return;
    try {
      const res = await fetch(
        `${this.engineUrl}/conversations/messages?conversationId=${encodeURIComponent(conversationId)}`,
        { headers: this.authHeaders() }
      );
      if (res.ok) {
        const body = (await res.json()) as { messages?: unknown[] };
        await webview.postMessage({
          type: 'conversation_loaded',
          conversationId,
          messages: body.messages ?? [],
        });
      }
    } catch {
      // Ignore transient engine read errors
    }
  }

  private async handleMessage(
    webview: vscode.Webview,
    msg: { type: string; [key: string]: unknown }
  ): Promise<void> {
    if (msg.type === 'ready') {
      await this.pushInitialState(webview);
      return;
    }

    if (msg.type === 'open_agent_studio') {
      await this.openAgentStudio(
        typeof msg.conversationId === 'string' ? msg.conversationId : undefined
      );
      return;
    }

    if (msg.type === 'open_models_tab') {
      await this.openModelSettingsTab();
      return;
    }

    if (msg.type === 'close_models_tab') {
      if (this.modelsPanel) {
        const panel = this.modelsPanel;
        this.modelsPanel = undefined;
        panel.dispose();
      }
      return;
    }

    if (msg.type === 'get_system_metrics') {
      try {
        const res = await fetch(`${this.engineUrl}/system/metrics`, {
          headers: this.authHeaders(),
        });
        if (res.ok) {
          const metrics = await res.json();
          await webview.postMessage({ type: 'system_metrics', metrics });
        }
      } catch {
        // Ignore transient probe error
      }
      return;
    }

    if (msg.type === 'set_local_runtime') {
      const res = await fetch(`${this.engineUrl}/settings/local-runtime`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify(msg.runtime ?? {}),
      });
      if (res.ok) {
        const body = (await res.json()) as { runtime?: unknown };
        await this.postAll({ type: 'local_runtime_updated', runtime: body.runtime });
      }
      return;
    }

    if (msg.type === 'pick_gguf_file') {
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: 'Import GGUF Model',
        filters: { 'GGUF Models': ['gguf'] },
      });
      const filePath = picked?.[0]?.fsPath;
      if (filePath) {
        await webview.postMessage({ type: 'gguf_file_picked', filePath });
      }
      return;
    }

    if (msg.type === 'switch_to_ide') {
      const target =
        msg.target === 'files' || msg.target === 'terminal' ? msg.target : 'editor';
      await this.switchToIde(
        target,
        typeof msg.conversationId === 'string' ? msg.conversationId : undefined,
        typeof msg.relativePath === 'string' ? msg.relativePath : undefined
      );
      return;
    }

    if (msg.type === 'open_workspace_folder') {
      await vscode.commands.executeCommand('workbench.action.files.openFolder');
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
        await webview.postMessage({ type: 'workspace_files', files: body.files ?? [] });
      }
      return;
    }

    if (msg.type === 'load_conversation') {
      const conversationId = String(msg.conversationId || '');
      if (!conversationId) return;
      this.currentConversationId = conversationId;
      await this.syncConversationToWebview(webview, conversationId);
      return;
    }

    if (msg.type === 'delete_conversation') {
      const conversationId = String(msg.conversationId || '');
      if (!conversationId) return;
      if (this.currentConversationId === conversationId) {
        this.currentConversationId = undefined;
      }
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
        await webview.postMessage({ type: 'models_discovered', models: body.models ?? [] });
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
        await webview.postMessage({ type: 'model_test_result', result });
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

    if (msg.type === 'git_intelligence') {
      const root = getWorkspaceRoot();
      const action = msg.action as 'explain_diff' | 'commit_message' | 'code_review' | undefined;
      if (!root || !action) return;
      try {
        const res = await fetch(`${this.engineUrl}/git/intelligence`, {
          method: 'POST',
          headers: this.authHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({
            workspaceRoot: root,
            action,
            modelConfigId: msg.modelConfigId,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { result?: string };
        await this.postAll({
          type: 'git_intelligence_result',
          action,
          result: body.result ?? 'No output.',
        });
      } catch (err) {
        await this.postAll({
          type: 'agent_event',
          event: { type: 'error', message: err instanceof Error ? err.message : String(err) },
        });
      }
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
        await this.postAll({ type: 'patch_updated', patch: body.patch });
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
        await this.postAll({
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

  private async pushInitialState(targetWebview?: vscode.Webview): Promise<void> {
    const webview = targetWebview ?? this.view?.webview;
    if (!webview) return;
    if (this.engineReadyPromise) {
      await this.engineReadyPromise.catch(() => {});
    }
    const root = getWorkspaceRoot();
    const workspaceName = root ? path.basename(root) : '';
    try {
      const payload = await this.fetchModelsPayload();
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
      let localRuntime: unknown = undefined;
      try {
        const rtRes = await fetch(`${this.engineUrl}/settings/local-runtime`, {
          headers: this.authHeaders(),
        });
        if (rtRes.ok) {
          const rtBody = (await rtRes.json()) as { runtime?: unknown };
          localRuntime = rtBody.runtime;
        }
      } catch {
        // Ignore optional runtime probe
      }
      let systemMetrics: unknown = undefined;
      try {
        const mRes = await fetch(`${this.engineUrl}/system/metrics`, {
          headers: this.authHeaders(),
        });
        if (mRes.ok) {
          systemMetrics = await mRes.json();
        }
      } catch {
        // Ignore optional metrics probe
      }
      this.output.appendLine(`Loaded ${payload.models.length} model(s) from ${this.engineUrl}`);
      await webview.postMessage({
        type: 'init',
        ...payload,
        conversations,
        workspaceName,
        localRuntime,
        systemMetrics,
        activeConversationId: this.currentConversationId,
        activeFile: getActiveFileContext(),
      });
      if (this.currentConversationId) {
        await this.syncConversationToWebview(webview, this.currentConversationId);
      }
    } catch (err) {
      this.output.appendLine(
        `AI Engine connection failed (${this.engineUrl}): ${err instanceof Error ? err.message : String(err)}`
      );
      await webview.postMessage({
        type: 'init',
        models: [],
        localOnlyMode: false,
        credentialStatus: {},
        conversations: [],
        workspaceName,
        activeFile: getActiveFileContext(),
      });
    }
  }

  private async pushModelsState(): Promise<void> {
    try {
      const payload = await this.fetchModelsPayload();
      await this.postAll({ type: 'models_updated', ...payload });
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
        await this.postAll({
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
      await this.postAll({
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
          toolPolicies: msg.toolPolicies,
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
          if (parsed.conversationId) {
            this.currentConversationId = parsed.conversationId;
          }
          await this.postAll({
            type: 'agent_event',
            event: parsed.event,
            conversationId: parsed.conversationId,
          });
        }
      }
      await this.pushConversations();
    } catch (err) {
      if (!controller.signal.aborted) {
        await this.postAll({
          type: 'agent_event',
          event: { type: 'error', message: err instanceof Error ? err.message : String(err) },
        });
      }
    }
  }

  private buildHtml(webview: vscode.Webview, initialView: 'sidebar' | 'studio' | 'models' = 'sidebar'): string {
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
    <title>BrexCode</title>
  </head>
  <body>
    <div id="root" data-view="${initialView}"></div>
    <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
  </body>
</html>`;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('BrexCode');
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
    vscode.commands.registerCommand('brexcode.openAgentStudio', () => provider.openAgentStudio()),
    vscode.commands.registerCommand('brexcode.switchToIde', () => provider.switchToIde('editor')),
    vscode.commands.registerCommand('brexcode.toggleAgentIde', () => provider.toggleAgentStudio()),
    vscode.commands.registerCommand('brexcode.openModelSettingsTab', () => provider.openModelSettingsTab()),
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

  const initialConv = process.env.BREXCODE_ACTIVE_CONVERSATION;
  if (initialConv) {
    void provider.switchToIde('editor', initialConv);
  }

  const openModels = process.env.BREXCODE_OPEN_MODELS === '1';
  const openStudio = process.env.BREXCODE_OPEN_STUDIO === '1';
  const openTerminal = process.env.BREXCODE_OPEN_TERMINAL === '1';
  const shouldAutoOpen =
    process.env.BREXCODE_OPEN_SIDEBAR === '1' ||
    !context.globalState.get<boolean>('brexcode.didAutoOpenSidebar');

  if (openModels) {
    setTimeout(() => {
      void provider.openModelSettingsTab();
    }, 900);
  } else if (openStudio) {
    setTimeout(() => {
      void provider.openAgentStudio();
    }, 900);
  } else if (shouldAutoOpen) {
    void context.globalState.update('brexcode.didAutoOpenSidebar', true);
    setTimeout(() => {
      void vscode.commands.executeCommand('brexcode.aiSidebar.focus');
      if (openTerminal) {
        void vscode.commands.executeCommand('workbench.action.terminal.focus');
      }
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
