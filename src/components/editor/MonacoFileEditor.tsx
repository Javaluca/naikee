import { useEffect, useRef } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { ensureMonacoSetup, monaco } from './monacoSetup';

interface MonacoFileEditorProps {
  value: string;
  language: string;
  pathKey: string;
  onChange: (value: string) => void;
  onSave: () => void;
  readOnly?: boolean;
}

export function MonacoFileEditor({
  value,
  language,
  pathKey,
  onChange,
  onSave,
  readOnly = false,
}: MonacoFileEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const suppressChangeRef = useRef(false);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const { resolved } = useTheme();

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;

  useEffect(() => {
    ensureMonacoSetup();
    if (!containerRef.current) return;

    const editor = monaco.editor.create(containerRef.current, {
      value,
      language,
      theme: resolved === 'dark' ? 'naikee-dark' : 'naikee-light',
      readOnly,
      automaticLayout: true,
      minimap: { enabled: true },
      fontSize: 13,
      fontFamily: '"JetBrains Mono", "Cascadia Code", "Fira Code", ui-monospace, Menlo, Consolas, monospace',
      lineNumbers: 'on',
      wordWrap: 'off',
      scrollBeyondLastLine: false,
      tabSize: 2,
      renderWhitespace: 'selection',
      smoothScrolling: true,
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSaveRef.current();
    });

    const disposable = editor.onDidChangeModelContent(() => {
      if (suppressChangeRef.current) return;
      onChangeRef.current(editor.getValue());
    });

    editorRef.current = editor;
    return () => {
      disposable.dispose();
      editor.dispose();
      editorRef.current = null;
    };
    // Create editor once per mounted tab key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathKey]);

  // Keep theme in sync
  useEffect(() => {
    monaco.editor.setTheme(resolved === 'dark' ? 'naikee-dark' : 'naikee-light');
  }, [resolved]);

  // Keep language in sync
  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, language);
    }
  }, [language]);

  // Sync external value updates (e.g. reload or conflict resolution)
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editor.getValue() !== value) {
      suppressChangeRef.current = true;
      const pos = editor.getPosition();
      editor.setValue(value);
      if (pos) editor.setPosition(pos);
      suppressChangeRef.current = false;
    }
  }, [value]);

  return <div ref={containerRef} className="w-full h-full min-h-0" />;
}
