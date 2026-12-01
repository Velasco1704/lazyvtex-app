import { openMenuAt } from '../../../app/menu.js';
import { reveal } from '../../../app/reveal.js';
import { schedule } from '../../../app/scheduler.js';
import { selProject } from '../../../app/selectors.js';
import type { EditorTab, Env, MenuItem } from '../../../app/state.js';
import { S, curEnv, rt } from '../../../app/state.js';
import { baseName, tildify } from '../../../shared/path.js';
import { copyText } from '../../../ui/clipboard.js';
import type { Child } from '../../../ui/dom.js';
import { el, fill } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { fileIcon, openFinder } from '../../git/index.js';
import { othersOf, rightOf, tabLabels } from '../domain/tabs.js';
import { startedSurface } from '../engine/index.js';
import {
  cardStatus,
  cardView,
  imageStatus,
  imageTools,
  imageView,
  markdownView,
  showsImage,
  showsPreview,
  viewSwitch,
} from './viewers.js';
import {
  activeTab,
  editorOf,
  onStatus,
  pinTab,
  requestClose,
  resolveConflict,
  saveTab,
  selectTab,
  setLanguage,
  syncWithDisk,
  tabDirty,
  takeFocusRequest,
} from '../service.js';

interface Frame {
  readonly root: HTMLElement;
  readonly strip: HTMLElement;
  readonly add: HTMLButtonElement;
  readonly head: HTMLElement;
  readonly bar: HTMLElement;
  readonly body: HTMLElement;
  readonly status: HTMLElement;
}
let frame: Frame | null = null,
  lastShown: EditorTab | null = null;
const MENU_SHARE = 0.6,
  MENU_ROW = 32,
  MENU_PAD = 14,
  MENU_GAP = 8;
const mod = (): string => (S.platform === 'darwin' ? '⌘' : 'Ctrl ');
const finderName = (): string => (S.platform === 'darwin' ? 'Show in Finder' : 'Show in the file manager');
function browseLabel(env: Env): string {
  const app = selProject(env);
  return app ? 'Browse the files of ' + app.name : 'Browse the files';
}
function browseFiles(env: Env): void {
  rt(env).gitView = 'files';
  S.tab = 'git';
  schedule();
}
function buildFrame(): Frame {
  const strip = el('div', { class: 'edtabs', role: 'tablist', 'aria-label': 'Open files' }),
    add = el(
      'button',
      {
        class: 'edadd',
        onclick: () => {
          const env = curEnv();
          if (env) browseFiles(env);
        },
      },
      ic('plus', 14),
    ),
    head = el('div', { class: 'edhead' }),
    bar = el('div', { class: 'edbarslot' }),
    body = el('div', { class: 'edbody' }),
    status = el('div', { class: 'edstat' });
  const top = el('div', { class: 'edstrip' }, strip, add);
  return { root: el('div', { class: 'edpane' }, top, head, bar, body, status), strip, add, head, bar, body, status };
}
function tabMenu(env: Env, tab: EditorTab): MenuItem[] {
  const tabs = editorOf(env).tabs;
  return [
    { label: 'Close', onclick: () => requestClose(env, [tab.id]) },
    { label: 'Close others', onclick: () => requestClose(env, othersOf(tabs, tab.id)) },
    { label: 'Close to the right', onclick: () => requestClose(env, rightOf(tabs, tab.id)) },
    {
      label: 'Close all',
      onclick: () =>
        requestClose(
          env,
          tabs.map((t) => t.id),
        ),
    },
    { sep: true },
    { label: 'Copy path', onclick: () => copyText(tab.full, 'Path copied') },
    { label: 'Copy relative path', onclick: () => copyText(tab.path, 'Path copied') },
    { label: finderName(), onclick: () => void reveal(tab.full) },
  ];
}
function stripView(env: Env): Child[] {
  const st = editorOf(env),
    labels = tabLabels(st.tabs);
  return st.tabs.map((tab) => {
    const label = labels.get(tab.id),
      name = label ? label.name : baseName(tab.path),
      on = tab.id === st.active,
      dirty = tabDirty(tab);
    const choose = (ev: MouseEvent | KeyboardEvent): void => {
      if (ev.detail >= 2) pinTab(env, tab.id);
      else selectTab(env, tab.id);
    };
    return el(
      'div',
      {
        class:
          'edtab' +
          (on ? ' on' : '') +
          (tab.preview ? ' edpreview' : '') +
          (dirty ? ' dirty' : '') +
          (tab.deleted ? ' deleted' : ''),
        role: 'tab',
        tabindex: on ? '0' : '-1',
        'aria-selected': on ? 'true' : 'false',
        'data-tab': tab.id,
        title: tildify(tab.full, S.home) + (tab.deleted ? ' · deleted from disk' : ''),
        onclick: choose,
        onkeydown: (ev: KeyboardEvent) => {
          if (ev.key !== 'Enter' && ev.key !== ' ') return;
          ev.preventDefault();
          selectTab(env, tab.id);
        },
        onmousedown: (ev: MouseEvent) => {
          if (ev.button === 1) ev.preventDefault();
        },
        onauxclick: (ev: MouseEvent) => {
          if (ev.button !== 1) return;
          ev.preventDefault();
          requestClose(env, [tab.id]);
        },
        oncontextmenu: (ev: MouseEvent) => {
          ev.preventDefault();
          openMenuAt(ev.clientX, ev.clientY, tabMenu(env, tab));
        },
      },
      fileIcon(name),
      el('span', { class: 'ednm' }, name),
      label && label.hint ? el('span', { class: 'edhint' }, label.hint) : null,
      el(
        'button',
        {
          class: 'edx',
          tabindex: '-1',
          'aria-label': 'Close ' + name + (dirty ? ', which has unsaved changes' : ''),
          onclick: (ev: MouseEvent) => {
            ev.stopPropagation();
            requestClose(env, [tab.id]);
          },
        },
        el('span', { class: 'eddot', 'aria-hidden': 'true' }),
        el('span', { class: 'edxi' }, ic('close', 11)),
      ),
    );
  });
}
function headView(tab: EditorTab): Child[] {
  const cut = tab.path.lastIndexOf('/');
  return [
    el(
      'code',
      { class: 'grow ell' },
      el('span', { class: 'mute' }, cut < 0 ? '' : tab.path.slice(0, cut + 1)),
      el('span', { class: 'white' }, baseName(tab.path)),
    ),
    tab.deleted ? el('span', { class: 'ednote amber' }, 'Deleted from disk') : null,
    showsImage(tab) ? imageTools(tab) : null,
    viewSwitch(tab),
    tab.doc
      ? el(
          'button',
          {
            class: 'btn primary sm',
            disabled: !tabDirty(tab) && !tab.deleted,
            onclick: () => void saveTab(tab),
          },
          'Save',
          el('kbd', {}, mod() + 'S'),
        )
      : null,
  ];
}
function barView(tab: EditorTab): Child {
  if (tab.conflict == null) return null;
  return el(
    'div',
    { class: 'edbar', role: 'alert' },
    el('span', { class: 'grow amber b' }, 'This file changed on disk.'),
    el('button', { class: 'btn sm', onclick: () => resolveConflict(tab, 'load') }, 'Load the new one'),
    el('button', { class: 'btn danger sm', onclick: () => resolveConflict(tab, 'overwrite') }, 'Overwrite it'),
    el('button', { class: 'btn sm', onclick: () => resolveConflict(tab, 'keep') }, 'Keep mine'),
  );
}
function statusView(tab: EditorTab): Child[] {
  if (tab.card) return cardStatus(tab);
  if (showsImage(tab)) return imageStatus(tab);
  const doc = tab.doc,
    shown = startedSurface();
  if (!doc || !shown) return [];
  const at = shown.cursor(),
    language = doc.language();
  return [
    el('span', {}, 'Ln ' + at.line + ', Col ' + at.column),
    el('span', {}, doc.indentation()),
    el('span', {}, doc.lineEnding()),
    el('span', {}, 'UTF-8'),
    el(
      'button',
      {
        class: 'edlang',
        title: 'Change the language of this tab',
        onclick: (ev: MouseEvent) => {
          const languages = shown.languages(),
            from = ev.currentTarget instanceof Element ? ev.currentTarget.getBoundingClientRect() : null;
          const height = Math.min(window.innerHeight * MENU_SHARE, languages.length * MENU_ROW + MENU_PAD);
          ev.stopPropagation();
          openMenuAt(
            from ? from.left : ev.clientX,
            Math.max(MENU_GAP, (from ? from.top : ev.clientY) - height - MENU_GAP),
            languages.map((l) => ({
              label: l.name,
              on: l.id === language.id,
              onclick: () => setLanguage(tab, l.id),
            })),
          );
        },
      },
      language.name,
    ),
  ];
}
function emptyView(env: Env): Child {
  return el(
    'div',
    { class: 'edempty' },
    el('span', { class: 'edmark' }, ic('file', 22)),
    el('h2', {}, 'No file is open'),
    el('p', { class: 'mute' }, 'Open a file from Git › Files, from the changes of an app, or by its name.'),
    el(
      'div',
      { class: 'row', style: 'justify-content:center' },
      el('button', { class: 'btn primary', onclick: () => openFinder() }, 'Go to a file…', el('kbd', {}, mod() + 'P')),
      el('button', { class: 'btn', onclick: () => browseFiles(env) }, browseLabel(env)),
    ),
  );
}
function bodyView(tab: EditorTab): Child {
  if (tab.card) return cardView(tab);
  if (showsImage(tab)) return imageView(tab);
  if (showsPreview(tab)) return markdownView(tab);
  const shown = startedSurface();
  return tab.doc && shown ? shown.host : null;
}
function drawStatus(): void {
  const env = curEnv(),
    tab = env ? activeTab(env) : null;
  if (frame && tab && frame.root.isConnected) fill(frame.status, statusView(tab));
}
function keepScroll(strip: HTMLElement, draw: () => void): void {
  const left = strip.scrollLeft;
  draw();
  strip.scrollLeft = left;
}
export function paneEditor(env: Env): Child {
  const f = (frame ||= buildFrame());
  onStatus(drawStatus);
  const tab = activeTab(env),
    shown = startedSurface(),
    appeared = !f.root.isConnected;
  f.root.classList.toggle('none', !tab);
  keepScroll(f.strip, () => fill(f.strip, stripView(env)));
  f.add.title = browseLabel(env);
  f.add.setAttribute('aria-label', browseLabel(env));
  fill(f.head, tab ? headView(tab) : []);
  fill(f.bar, tab ? barView(tab) : null);
  if (shown) shown.show(tab ? tab.doc : null);
  fill(f.body, tab ? bodyView(tab) : emptyView(env));
  fill(f.status, tab ? statusView(tab) : []);
  if (tab && (appeared || tab !== lastShown)) {
    void syncWithDisk(tab);
    queueMicrotask(() => f.strip.querySelector('.edtab.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));
  }
  lastShown = tab;
  if (takeFocusRequest() && shown && tab) queueMicrotask(() => shown.focus());
  return f.root;
}
