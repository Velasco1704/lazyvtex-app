import type * as Monaco from 'monaco-editor';
import { el } from '../../../ui/dom.js';
import { GRAMMARS } from '../domain/grammars.js';
import { languageName, languageOf } from '../domain/language.js';
import { lineHeightOf } from '../domain/prefs.js';
import { firstLineOf } from '../domain/text.js';
import type { CssVariables } from '../domain/theme.js';
import { themeOf } from '../domain/theme.js';
import type { EditorDoc, EditorSurface, LanguageInfo, OpenedFile, SurfaceEvents } from '../types.js';

type Api = typeof Monaco;
type Model = Monaco.editor.ITextModel;
type ViewState = Monaco.editor.ICodeEditorViewState | null;
interface MonacoDoc extends EditorDoc {
  readonly model: Model;
  view: ViewState;
}
const THEME = 'lazyvtex';
const VARIABLES = [
  '--bg',
  '--deep',
  '--pop',
  '--sel',
  '--fg',
  '--soft',
  '--mute',
  '--white',
  '--accent',
  '--line',
  '--glassline',
  '--hover',
  '--tint',
  '--tintline',
  '--green',
  '--amber',
  '--red',
  '--blue',
];
const LINE_COMMENT = 'editor.action.commentLine',
  BLOCK_COMMENT = 'editor.action.blockComment';
const isMonacoDoc = (doc: EditorDoc): doc is MonacoDoc => 'model' in doc;
const isCancellation = (reason: unknown): boolean =>
  reason instanceof Error && reason.name === 'Canceled' && reason.message === 'Canceled';
function cssVariables(): CssVariables {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(VARIABLES.map((name) => [name, style.getPropertyValue(name)]));
}
function registerGrammars(api: Api): void {
  for (const grammar of GRAMMARS) {
    api.languages.register({ id: grammar.id, extensions: [...grammar.extensions], aliases: [...grammar.aliases] });
    api.languages.setMonarchTokensProvider(grammar.id, grammar.tokens);
    api.languages.setLanguageConfiguration(grammar.id, grammar.configuration);
  }
}
function build(lazy: LazyMonaco): EditorSurface {
  const api = lazy.api;
  globalThis.MonacoEnvironment = {
    getWorker: () => new Worker(URL.createObjectURL(new Blob([lazy.worker], { type: 'text/javascript' }))),
  };
  window.addEventListener('unhandledrejection', (ev) => {
    if (isCancellation(ev.reason)) ev.preventDefault();
  });
  registerGrammars(api);
  api.editor.defineTheme(THEME, themeOf(cssVariables()));
  const host = el('div', { class: 'edhost' });
  const editor = api.editor.create(host, {
    model: null,
    theme: THEME,
    automaticLayout: true,
    tabSize: 2,
    detectIndentation: true,
    scrollBeyondLastLine: false,
    smoothScrolling: true,
    renderLineHighlight: 'line',
    fixedOverflowWidgets: true,
    minimap: { enabled: true },
    unicodeHighlight: { ambiguousCharacters: false },
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'monospace',
    fontSize: 12.5,
    lineHeight: 19,
    padding: { top: 12, bottom: 12 },
  });
  const docs = new Map<Model, MonacoDoc>();
  let events: SurfaceEvents | null = null,
    shown: MonacoDoc | null = null,
    loading = false,
    opened = 0;
  const known = (): Monaco.languages.ILanguageExtensionPoint[] => api.languages.getLanguages();
  const run = (action: string): boolean => {
    const found = editor.getAction(action);
    if (!found) return false;
    void found.run();
    return true;
  };
  const open = (file: OpenedFile): EditorDoc => {
    const uri = api.Uri.file(file.full).with({ fragment: String(++opened) });
    const model = api.editor.createModel(file.text, languageOf(file.name, firstLineOf(file.text), known()), uri);
    let saved = model.getAlternativeVersionId();
    const doc: MonacoDoc = {
      model,
      view: null,
      text: () => model.getValue(api.editor.EndOfLinePreference.TextDefined, true),
      load: (text) => {
        const view = shown === doc ? editor.saveViewState() : doc.view;
        loading = true;
        try {
          model.setValue(text);
        } finally {
          loading = false;
        }
        saved = model.getAlternativeVersionId();
        if (shown === doc) editor.restoreViewState(view);
      },
      dirty: () => model.getAlternativeVersionId() !== saved,
      markSaved: () => {
        model.pushStackElement();
        saved = model.getAlternativeVersionId();
      },
      language: (): LanguageInfo => {
        const id = model.getLanguageId();
        return { id, name: languageName(id, file.name, known()) };
      },
      setLanguage: (id) => api.editor.setModelLanguage(model, id),
      lineEnding: () => (model.getEOL() === '\r\n' ? 'CRLF' : 'LF'),
      indentation: () => {
        const options = model.getOptions();
        return options.insertSpaces ? 'Spaces: ' + options.indentSize : 'Tab Size: ' + options.tabSize;
      },
      dispose: () => {
        if (shown === doc) show(null);
        docs.delete(model);
        model.dispose();
      },
    };
    docs.set(model, doc);
    return doc;
  };
  const show = (doc: EditorDoc | null): void => {
    const next = doc && isMonacoDoc(doc) ? doc : null;
    if (next === shown) return;
    if (shown) shown.view = editor.saveViewState();
    shown = next;
    editor.setModel(next ? next.model : null);
    if (next && next.view) editor.restoreViewState(next.view);
  };
  editor.onDidChangeModelContent(() => {
    if (shown && !loading) events?.change(shown);
  });
  const moved = (): void => events?.cursor();
  editor.onDidChangeCursorPosition(moved);
  editor.onDidChangeModel(moved);
  editor.onDidChangeModelLanguage(moved);
  editor.onDidChangeModelOptions(moved);
  editor.addAction({
    id: 'lazyvtex.toggleLineComment',
    label: 'Toggle Line Comment',
    contextMenuGroupId: '1_modification',
    contextMenuOrder: 1.1,
    run: () => void run(LINE_COMMENT),
  });
  editor.addAction({
    id: 'lazyvtex.toggleBlockComment',
    label: 'Toggle Block Comment',
    contextMenuGroupId: '1_modification',
    contextMenuOrder: 1.2,
    run: () => void run(BLOCK_COMMENT),
  });
  host.addEventListener(
    'keydown',
    (ev) => {
      if (!(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.key !== '/') return;
      ev.preventDefault();
      ev.stopPropagation();
      run(LINE_COMMENT);
    },
    true,
  );
  return {
    kind: 'monaco',
    host,
    open,
    show,
    focus: () => editor.focus(),
    cursor: () => {
      const at = editor.getPosition();
      return at ? { line: at.lineNumber, column: at.column } : { line: 1, column: 1 };
    },
    languages: () =>
      known()
        .map((l) => ({ id: l.id, name: l.aliases?.[0] ?? l.id }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    run,
    listen: (next) => {
      events = next;
    },
    configure: (prefs) =>
      editor.updateOptions({
        fontSize: prefs.fontSize,
        lineHeight: lineHeightOf(prefs.fontSize),
        wordWrap: prefs.wordWrap ? 'on' : 'off',
        minimap: { enabled: prefs.minimap },
        lineNumbers: prefs.lineNumbers ? 'on' : 'off',
      }),
  };
}
async function unpack(packed: string): Promise<string> {
  const bytes = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0));
  const inflated = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(inflated).text();
}
export async function prepareMonaco(): Promise<void> {
  const source = document.getElementById('monaco-source');
  if (window.__lazyMonaco || !source) return;
  try {
    const text = source.textContent ?? '';
    const script = el('script', {});
    script.textContent = source.dataset.packed === 'gzip' ? await unpack(text.trim()) : text;
    document.head.append(script);
    script.remove();
  } catch {
    return;
  }
}
export function monacoSurface(): EditorSurface | null {
  try {
    const start = window.__lazyMonaco;
    return start ? build(start()) : null;
  } catch {
    return null;
  }
}
