declare module 'vscode' {
  export class Uri {
    static file(path: string): Uri;
    static parse(value: string): Uri;
    static joinPath(base: Uri, ...pathSegments: string[]): Uri;
    readonly fsPath: string;
    toString(): string;
  }

  export interface Disposable {
    dispose(): unknown;
  }

  export interface Memento {
    get<T>(key: string): T | undefined;
    update(key: string, value: unknown): Thenable<void>;
  }

  export interface ExtensionContext {
    readonly extensionUri: Uri;
    readonly subscriptions: Disposable[];
    readonly globalState: Memento;
  }

  export interface Webview {
    options: { enableScripts?: boolean; localResourceRoots?: Uri[] };
    html: string;
    readonly cspSource: string;
    asWebviewUri(localResource: Uri): Uri;
    postMessage(message: unknown): Thenable<boolean>;
    onDidReceiveMessage(listener: (message: unknown) => void): Disposable;
  }

  export interface WebviewView {
    readonly webview: Webview;
    show(preserveFocus?: boolean): void;
  }

  export enum ViewColumn {
    Active = -1,
    Beside = -2,
    One = 1,
    Two = 2,
    Three = 3,
  }

  export interface WebviewPanelOptions {
    readonly enableFindWidget?: boolean;
    readonly retainContextWhenHidden?: boolean;
  }

  export interface WebviewPanel {
    readonly viewType: string;
    title: string;
    readonly webview: Webview;
    readonly visible: boolean;
    readonly active: boolean;
    reveal(viewColumn?: ViewColumn, preserveFocus?: boolean): void;
    dispose(): void;
    onDidDispose(listener: () => void): Disposable;
    onDidChangeViewState(listener: (e: { readonly webviewPanel: WebviewPanel }) => void): Disposable;
  }

  export interface WebviewViewProvider {
    resolveWebviewView(webviewView: WebviewView): void | Thenable<void>;
  }

  export interface TextDocument {
    readonly uri: Uri;
    readonly languageId: string;
    getText(): string;
  }

  export interface Selection {
    readonly start: { readonly line: number };
    readonly end: { readonly line: number };
    readonly isEmpty: boolean;
  }

  export interface TextEditor {
    readonly document: TextDocument;
    readonly selection: Selection;
  }

  export namespace workspace {
    export const workspaceFolders: ReadonlyArray<{ readonly uri: Uri }> | undefined;
    export function asRelativePath(pathOrUri: Uri | string): string;
    export function openTextDocument(options: { content?: string; language?: string }): Thenable<TextDocument>;
  }

  export interface OutputChannel extends Disposable {
    appendLine(value: string): void;
    show(preserveFocus?: boolean): void;
  }

  export namespace window {
    export const activeTextEditor: TextEditor | undefined;
    export function createOutputChannel(name: string): OutputChannel;
    export function registerWebviewViewProvider(viewId: string, provider: WebviewViewProvider): Disposable;
    export function createWebviewPanel(
      viewType: string,
      title: string,
      showOptions: ViewColumn | { viewColumn: ViewColumn; preserveFocus?: boolean },
      options?: { enableScripts?: boolean; localResourceRoots?: Uri[] } & WebviewPanelOptions
    ): WebviewPanel;
    export function onDidChangeActiveTextEditor(listener: (editor: TextEditor | undefined) => void): Disposable;
    export function showInformationMessage(message: string): Thenable<string | undefined>;
    export function showErrorMessage(message: string): Thenable<string | undefined>;
    export function showOpenDialog(options: {
      canSelectMany?: boolean;
      openLabel?: string;
      filters?: Record<string, string[]>;
    }): Thenable<Uri[] | undefined>;
  }

  export namespace commands {
    export function registerCommand(command: string, callback: (...args: unknown[]) => unknown): Disposable;
    export function executeCommand(command: string, ...rest: unknown[]): Thenable<unknown>;
  }

  export interface Diagnostic {
    readonly message: string;
    readonly severity: number;
    readonly range: { readonly start: { readonly line: number; readonly character: number } };
  }

  export namespace languages {
    export function getDiagnostics(): Array<[Uri, Diagnostic[]]>;
  }

  export interface Position {
    readonly line: number;
    readonly character: number;
  }

  export interface InlineCompletionItem {
    insertText: string;
  }

  export interface InlineCompletionContext {
    readonly triggerKind: number;
  }

  export interface CancellationToken {
    readonly isCancellationRequested: boolean;
    onCancellationRequested(listener: () => void): Disposable;
  }

  export interface InlineCompletionItemProvider {
    provideInlineCompletionItems(
      document: TextDocument,
      position: Position,
      context: InlineCompletionContext,
      token: CancellationToken
    ): Thenable<InlineCompletionItem[] | undefined> | InlineCompletionItem[] | undefined;
  }

  export namespace languages {
    export function registerInlineCompletionItemProvider(
      selector: { scheme: string },
      provider: InlineCompletionItemProvider
    ): Disposable;
  }
}
