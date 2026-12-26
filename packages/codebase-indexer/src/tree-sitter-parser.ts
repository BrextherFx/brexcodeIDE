import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type * as WebTreeSitter from '@vscode/tree-sitter-wasm';

function getLocalRequire(): NodeRequire {
  const baseUrl =
    typeof import.meta !== 'undefined' && typeof import.meta.url === 'string' && import.meta.url.length > 0
      ? import.meta.url
      : pathToFileURL(path.join(process.cwd(), 'package.json')).href;
  return createRequire(baseUrl);
}

export interface ParsedAstSymbol {
  name: string;
  kind: string;
  startLine: number;
  endLine: number;
}

export interface ParsedAstFile {
  symbols: ParsedAstSymbol[];
  imports: string[];
  usedTreeSitter: boolean;
}

const GRAMMAR_BY_LANGUAGE: Record<string, string> = {
  typescript: 'tree-sitter-typescript.wasm',
  typescriptreact: 'tree-sitter-tsx.wasm',
  javascript: 'tree-sitter-javascript.wasm',
  javascriptreact: 'tree-sitter-javascript.wasm',
  rust: 'tree-sitter-rust.wasm',
  python: 'tree-sitter-python.wasm',
  go: 'tree-sitter-go.wasm',
  css: 'tree-sitter-css.wasm',
};

const DECLARATION_KIND_MAP: Record<string, string> = {
  function_declaration: 'function',
  generator_function_declaration: 'function',
  function_definition: 'function',
  function_item: 'function',
  method_definition: 'method',
  method_declaration: 'method',
  class_declaration: 'class',
  class_definition: 'class',
  interface_declaration: 'interface',
  type_alias_declaration: 'type',
  enum_declaration: 'enum',
  enum_item: 'enum',
  struct_item: 'struct',
  impl_item: 'impl',
  trait_item: 'trait',
};

const IMPORT_NODE_TYPES = new Set([
  'import_statement',
  'import_from_statement',
  'import_declaration',
  'use_declaration',
]);

let runtimeModule: typeof WebTreeSitter | undefined;
let wasmDir: string | undefined;
let initPromise: Promise<void> | undefined;
const languageCache = new Map<string, Promise<WebTreeSitter.Language | undefined>>();

async function ensureTreeSitterReady(): Promise<boolean> {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        const envWasmDir = process.env.BREXCODE_WASM_DIR?.trim();
        const localReq = getLocalRequire();
        const entryPath =
          envWasmDir && fs.existsSync(path.join(envWasmDir, 'tree-sitter.js'))
            ? path.join(envWasmDir, 'tree-sitter.js')
            : localReq.resolve('@vscode/tree-sitter-wasm');
        wasmDir = path.dirname(entryPath);
        runtimeModule = localReq(entryPath) as typeof WebTreeSitter;
        await runtimeModule.Parser.init({
          locateFile: (scriptName: string) => path.join(wasmDir!, scriptName),
        });
      } catch {
        runtimeModule = undefined;
      }
    })();
  }
  await initPromise;
  return Boolean(runtimeModule && wasmDir);
}

async function loadLanguage(language: string): Promise<WebTreeSitter.Language | undefined> {
  const grammarFile = GRAMMAR_BY_LANGUAGE[language];
  if (!grammarFile) return undefined;
  if (!(await ensureTreeSitterReady()) || !runtimeModule || !wasmDir) return undefined;

  let pending = languageCache.get(grammarFile);
  if (!pending) {
    const wasmPath = path.join(wasmDir, grammarFile);
    pending = runtimeModule.Language.load(wasmPath).catch(() => undefined);
    languageCache.set(grammarFile, pending);
  }
  return pending;
}

function extractNodeSymbolName(node: WebTreeSitter.Node): string | undefined {
  const direct = node.childForFieldName('name') ?? node.childForFieldName('type');
  if (direct && direct.text) {
    return direct.text.replace(/[^A-Za-z0-9_$]/g, '').trim() || undefined;
  }
  for (const child of node.namedChildren) {
    if (
      child &&
      (child.type === 'identifier' ||
        child.type === 'type_identifier' ||
        child.type === 'property_identifier')
    ) {
      return child.text;
    }
  }
  return undefined;
}

function extractImportTarget(node: WebTreeSitter.Node): string | undefined {
  const sourceNode = node.childForFieldName('source') ?? node.childForFieldName('module_name');
  if (sourceNode?.text) {
    return sourceNode.text.replace(/^['"]|['"]$/g, '');
  }
  const strMatch = node.text.match(/['"]([^'"]+)['"]/);
  return strMatch?.[1];
}

/**
 * Parses source code using `@vscode/tree-sitter-wasm` into symbol declarations and imports.
 * Falls back cleanly when a language grammar is unavailable.
 */
export async function parseSourceWithTreeSitter(
  language: string,
  content: string
): Promise<ParsedAstFile> {
  const tsLang = await loadLanguage(language);
  if (!tsLang || !runtimeModule) {
    return { symbols: [], imports: [], usedTreeSitter: false };
  }

  const parser = new runtimeModule.Parser();
  parser.setLanguage(tsLang);
  const tree = parser.parse(content);
  if (!tree) {
    parser.delete();
    return { symbols: [], imports: [], usedTreeSitter: false };
  }

  const symbols: ParsedAstSymbol[] = [];
  const imports: string[] = [];

  const visit = (node: WebTreeSitter.Node | null, depth: number): void => {
    if (!node || depth > 5) return;

    if (IMPORT_NODE_TYPES.has(node.type)) {
      const target = extractImportTarget(node);
      if (target) imports.push(target);
      return;
    }

    const mappedKind = DECLARATION_KIND_MAP[node.type];
    if (mappedKind) {
      const name = extractNodeSymbolName(node);
      if (name) {
        symbols.push({
          name,
          kind: mappedKind,
          startLine: node.startPosition.row + 1,
          endLine: Math.max(node.startPosition.row + 1, node.endPosition.row + 1),
        });
      }
    } else if (node.type === 'lexical_declaration' || node.type === 'variable_declaration') {
      for (const child of node.namedChildren) {
        if (child?.type === 'variable_declarator') {
          const val = child.childForFieldName('value');
          const id = child.childForFieldName('name');
          if (
            id?.text &&
            val &&
            (val.type === 'arrow_function' || val.type === 'function_expression' || val.type === 'function')
          ) {
            symbols.push({
              name: id.text,
              kind: 'function',
              startLine: node.startPosition.row + 1,
              endLine: Math.max(node.startPosition.row + 1, node.endPosition.row + 1),
            });
          }
        }
      }
    }

    for (const child of node.namedChildren) {
      visit(child, depth + 1);
    }
  };

  visit(tree.rootNode, 0);
  tree.delete();
  parser.delete();

  symbols.sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine);
  return { symbols, imports, usedTreeSitter: true };
}
