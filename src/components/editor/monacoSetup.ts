import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';

let initialized = false;

export function ensureMonacoSetup() {
  if (initialized) return;
  initialized = true;

  (self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
    getWorker(_: string, label: string) {
      if (label === 'json') return new jsonWorker();
      if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
      if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker();
      if (label === 'typescript' || label === 'javascript') return new tsWorker();
      return new editorWorker();
    },
  };

  /* Zed One Light syntax theme */
  monaco.editor.defineTheme('naikee-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '9ca0ab', fontStyle: 'italic' },
      { token: 'keyword', foreground: '8f3ec4' },
      { token: 'string', foreground: '3e7a48' },
      { token: 'string.key.json', foreground: '315ec4' },
      { token: 'string.value.json', foreground: '3e7a48' },
      { token: 'number', foreground: 'b36319' },
      { token: 'type', foreground: 'a66812' },
      { token: 'identifier', foreground: '242529' },
      { token: 'delimiter', foreground: '5d616b' },
      { token: 'tag', foreground: 'c24045' },
      { token: 'attribute.name', foreground: 'b36319' },
      { token: 'attribute.value', foreground: '3e7a48' },
    ],
    colors: {
      'editor.background': '#fafafa',
      'editorGutter.background': '#fafafa',
      'editor.foreground': '#242529',
      'editor.lineHighlightBackground': '#f1f1f4',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#a6a9b2',
      'editorLineNumber.activeForeground': '#383a42',
      'editor.selectionBackground': '#d4e0f7',
      'editor.inactiveSelectionBackground': '#e6eaf2',
      'editorCursor.foreground': '#315ec4',
      'editorIndentGuide.background1': '#ececef',
      'editorIndentGuide.activeBackground1': '#d2d4dc',
    },
  });

  /* Zed One Dark syntax theme */
  monaco.editor.defineTheme('naikee-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '686e7a', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c678dd' },
      { token: 'string', foreground: '98c379' },
      { token: 'string.key.json', foreground: '7aa2f7' },
      { token: 'string.value.json', foreground: '98c379' },
      { token: 'number', foreground: 'd19a66' },
      { token: 'type', foreground: 'e5c07b' },
      { token: 'identifier', foreground: 'd8dae0' },
      { token: 'delimiter', foreground: '8a8f9b' },
      { token: 'tag', foreground: 'e06c75' },
      { token: 'attribute.name', foreground: 'd19a66' },
      { token: 'attribute.value', foreground: '98c379' },
    ],
    colors: {
      'editor.background': '#212328',
      'editorGutter.background': '#212328',
      'editor.foreground': '#d8dae0',
      'editor.lineHighlightBackground': '#282b32',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#525763',
      'editorLineNumber.activeForeground': '#b4b8c2',
      'editor.selectionBackground': '#314261',
      'editorCursor.foreground': '#6894ea',
      'editorIndentGuide.background1': '#2a2d34',
      'editorIndentGuide.activeBackground1': '#404550',
    },
  });
}

export { monaco };
