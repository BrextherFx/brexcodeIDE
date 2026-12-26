import * as crypto from 'node:crypto';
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

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly output: vscode.OutputChannel,
    private readonly engineUrl = process.env.BREXCODE_ENGINE_URL || 'http://127.0.0.1:4389',
    private readonly authToken = process.env.BREXCODE_ENGINE_TOKEN
  ) {}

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
      try {
        const res = await fetch(`${this.engineUrl}/models`, { headers: this.authHeaders() });
        const data = res.ok ? ((await res.json()) as { models?: unknown[]; localOnlyMode?: boolean }) : {};
        this.output.appendLine(`Loaded ${Array.isArray(data.models) ? data.models.length : 0} model(s) from ${this.engineUrl}`);
        await this.view?.webview.postMessage({
          type: 'init',
          models: data.models ?? [],
          localOnlyMode: Boolean(data.localOnlyMode),
          activeFile: getActiveFileContext(),
        });
      } catch (err) {
        this.output.appendLine(`AI Engine connection failed (${this.engineUrl}): ${err instanceof Error ? err.message : String(err)}`);
        await this.view?.webview.postMessage({
          type: 'init',
          models: [],
          localOnlyMode: false,
          activeFile: getActiveFileContext(),
        });
      }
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
      const res = await fetch(`${this.engineUrl}/agent/run`, {
        method: 'POST',
        headers: this.authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          workspaceRoot: root,
          mode: msg.mode,
          prompt: msg.prompt,
          modelConfigId: msg.modelConfigId,
          activeFile: getActiveFileContext(),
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
          const parsed = JSON.parse(line) as { event: unknown };
          await this.view?.webview.postMessage({ type: 'agent_event', event: parsed.event });
        }
      }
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
    vscode.commands.registerCommand('brexcode.indexWorkspace', () => provider.indexCurrentWorkspace())
  );

  if (process.env.BREXCODE_OPEN_SIDEBAR === '1') {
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
