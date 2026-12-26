import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import cssWorker from 'monaco-editor/language/css/css.worker.js?worker';
import htmlWorker from 'monaco-editor/language/html/html.worker.js?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker.js?worker';
import tsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';
import React, { useEffect, useRef } from 'react';

(self as unknown as { MonacoEnvironment?: unknown }).MonacoEnvironment = {
  getWorker(_moduleId: string, label: string) {
    if (label === 'json') return new jsonWorker();
    if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker();
    if (label === 'typescript' || label === 'javascript') return new tsWorker();
    return new editorWorker();
  },
};

export interface MonacoCodeEditorProps {
  filePath: string;
  value: string;
  onChange: (nextValue: string) => void;
  onSave: () => void;
  onSelectionChange?: (selection: { startLine: number; endLine: number; text: string } | undefined) => void;
}

export function detectLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'javascript';
  if (lower.endsWith('.rs')) return 'rust';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.html')) return 'html';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.toml')) return 'ini';
  return 'plaintext';
}

export function MonacoCodeEditor({
  filePath,
  value,
  onChange,
  onSave,
  onSelectionChange,
}: MonacoCodeEditorProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onSelectionRef = useRef(onSelectionChange);

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onSelectionRef.current = onSelectionChange;

  useEffect(() => {
    if (!hostRef.current) return;

    monaco.editor.defineTheme('brexcode-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#0b0f17',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#38bdf8',
      },
    });

    const editor = monaco.editor.create(hostRef.current, {
      value,
      language: detectLanguage(filePath),
      theme: 'brexcode-dark',
      automaticLayout: true,
      fontSize: 13,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 2,
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSaveRef.current();
    });

    const contentSub = editor.onDidChangeModelContent(() => {
      onChangeRef.current(editor.getValue());
    });

    const selSub = editor.onDidChangeCursorSelection(() => {
      const sel = editor.getSelection();
      const model = editor.getModel();
      if (!sel || !model || sel.isEmpty()) {
        onSelectionRef.current?.(undefined);
        return;
      }
      onSelectionRef.current?.({
        startLine: sel.startLineNumber,
        endLine: sel.endLineNumber,
        text: model.getValueInRange(sel),
      });
    });

    editorRef.current = editor;
    return () => {
      contentSub.dispose();
      selSub.dispose();
      editor.dispose();
      editorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model) return;
    monaco.editor.setModelLanguage(model, detectLanguage(filePath));
    if (model.getValue() !== value) {
      model.setValue(value);
    }
  }, [filePath, value]);

  return <div ref={hostRef} className="h-full w-full" />;
}
