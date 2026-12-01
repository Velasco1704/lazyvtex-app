import { el } from '../../../ui/dom.js';
import { OWN_LANGUAGES, languageName, languageOf } from '../domain/language.js';
import { lineHeightOf } from '../domain/prefs.js';
import { cursorAt, firstLineOf, indentationOf, lineEndingOf, withLineEnding } from '../domain/text.js';
import type { EditorDoc, EditorSurface, OpenedFile, SurfaceEvents } from '../types.js';

interface PlainDoc extends EditorDoc {
  readonly area: HTMLTextAreaElement;
  scroll: readonly [top: number, left: number];
}
const isPlain = (doc: EditorDoc): doc is PlainDoc => 'area' in doc;
const INDENT = '  ';
export function plainSurface(): EditorSurface {
  const host = el('div', { class: 'edhost plain' });
  let events: SurfaceEvents | null = null,
    shown: PlainDoc | null = null;
  const open = (file: OpenedFile): EditorDoc => {
    const ending = lineEndingOf(file.text);
    let language = languageOf(file.name, firstLineOf(file.text), []);
    const area = el('textarea', {
      class: 'edplain',
      spellcheck: 'false',
      autocapitalize: 'off',
      autocomplete: 'off',
      wrap: 'off',
      'data-fid': 'ed:' + file.full,
      'aria-label': 'Contents of ' + file.name,
    });
    area.value = file.text;
    area.setSelectionRange(0, 0);
    let saved = area.value;
    const doc: PlainDoc = {
      area,
      scroll: [0, 0],
      text: () => withLineEnding(area.value, ending),
      load: (text) => {
        area.value = text;
        saved = area.value;
      },
      dirty: () => area.value !== saved,
      markSaved: () => {
        saved = area.value;
      },
      language: () => ({ id: language, name: languageName(language, file.name, []) }),
      setLanguage: (id) => {
        language = id;
      },
      lineEnding: () => ending,
      indentation: () => indentationOf(area.value),
      dispose: () => {
        if (shown === doc) show(null);
      },
    };
    area.addEventListener('input', () => events?.change(doc));
    for (const moved of ['keyup', 'click', 'select', 'focus'])
      area.addEventListener(moved, () => {
        if (shown === doc) events?.cursor();
      });
    area.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Tab' || ev.shiftKey || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      ev.preventDefault();
      area.setRangeText(INDENT, area.selectionStart, area.selectionEnd, 'end');
      events?.change(doc);
    });
    return doc;
  };
  const show = (doc: EditorDoc | null): void => {
    const next = doc && isPlain(doc) ? doc : null;
    if (next === shown) return;
    if (shown) shown.scroll = [shown.area.scrollTop, shown.area.scrollLeft];
    shown = next;
    if (!next) return host.replaceChildren();
    host.replaceChildren(next.area);
    next.area.scrollTop = next.scroll[0];
    next.area.scrollLeft = next.scroll[1];
    events?.cursor();
  };
  return {
    kind: 'plain',
    host,
    open,
    show,
    focus: () => shown?.area.focus(),
    cursor: () => (shown ? cursorAt(shown.area.value, shown.area.selectionStart) : { line: 1, column: 1 }),
    languages: () => OWN_LANGUAGES,
    run: () => false,
    listen: (next) => {
      events = next;
    },
    configure: (prefs) => {
      host.classList.toggle('wrap', prefs.wordWrap);
      host.style.setProperty('--edfont', prefs.fontSize + 'px');
      host.style.setProperty('--edline', lineHeightOf(prefs.fontSize) + 'px');
    },
  };
}
