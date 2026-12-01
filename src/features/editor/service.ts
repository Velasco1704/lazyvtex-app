import { saveConfig } from '../../app/config.js';
import { closeModal, openModal } from '../../app/modal.js';
import type { FileOpenOptions } from '../../app/providers.js';
import { schedule } from '../../app/scheduler.js';
import type { EditorState, EditorTab, EditorView, Env } from '../../app/state.js';
import { S, curEnv, rt } from '../../app/state.js';
import { bridge } from '../../platform/desktop.js';
import { readText } from '../../platform/fs.js';
import { P } from '../../platform/paths.js';
import { messageOf } from '../../shared/error.js';
import { baseName } from '../../shared/path.js';
import { toast } from '../../ui/toast.js';
import { gitStale } from '../git/index.js';
import {
  IMAGE_LIMIT,
  TEXT_LIMIT,
  bytesLabel,
  describeFile,
  extOf,
  imageMime,
  kindOf,
  looksBinary,
} from './domain/kind.js';
import type { EditorPrefs } from './domain/prefs.js';
import { DEFAULT_PREFS, prefsOf } from './domain/prefs.js';
import { closeTabs, cycleTab, findTab, placeTab } from './domain/tabs.js';
import type { Zoom } from './domain/zoom.js';
import { configureSurface, onSurfaceEvents, prepareSurface, startedSurface, surface } from './engine/index.js';
import type { EditorDoc, EditorSurface } from './types.js';

export type ConflictChoice = 'load' | 'overwrite' | 'keep';
const RECENT = 8;
let sequence = 0,
  focusWanted = false,
  statusListener: (() => void) | null = null;
const opening = new Set<string>();
const drawnDirty = new WeakMap<EditorTab, boolean>();

export const editorOf = (env: Env): EditorState => (rt(env).editor ||= { tabs: [], active: null });
export const tabDirty = (tab: EditorTab): boolean => !!tab.doc && tab.doc.dirty();
export function activeTab(env: Env): EditorTab | null {
  const st = editorOf(env);
  return st.tabs.find((t) => t.id === st.active) ?? null;
}
export const tabsOf = (env: Env, ids: readonly string[]): EditorTab[] =>
  editorOf(env).tabs.filter((t) => ids.includes(t.id));
export function takeFocusRequest(): boolean {
  const wanted = focusWanted;
  focusWanted = false;
  return wanted;
}
export function refocus(): void {
  focusWanted = true;
  schedule();
}
export function onStatus(listener: () => void): void {
  statusListener = listener;
}
function tabOfDoc(doc: EditorDoc): EditorTab | null {
  for (const runtime of Object.values(S.rt)) {
    const found = runtime.editor?.tabs.find((t) => t.doc === doc);
    if (found) return found;
  }
  return null;
}
export const editorPrefs = (): EditorPrefs => prefsOf(S.config.editor);
export function setEditorPrefs(change: Partial<EditorPrefs>): void {
  const next = prefsOf({ ...editorPrefs(), ...change });
  S.config.editor = next;
  saveConfig();
  configureSurface(next);
  schedule();
}
export function resetEditorPrefs(): void {
  setEditorPrefs(DEFAULT_PREFS);
}
function engine(): EditorSurface {
  if (!startedSurface()) {
    listen();
    configureSurface(editorPrefs());
  }
  return surface();
}
function listen(): void {
  onSurfaceEvents({
    change: (doc) => {
      const tab = tabOfDoc(doc);
      if (!tab) return;
      const dirty = doc.dirty();
      if (!tab.preview && drawnDirty.get(tab) === dirty) return;
      tab.preview = false;
      drawnDirty.set(tab, dirty);
      schedule();
    },
    cursor: () => statusListener?.(),
  });
}
function remember(env: Env, full: string): void {
  const r = rt(env);
  r.recentFiles = [full, ...(r.recentFiles || []).filter((x) => x !== full)].slice(0, RECENT);
}
function show(env: Env, id: string): void {
  editorOf(env).active = id;
  S.tab = 'editor';
  focusWanted = true;
  schedule();
}
type TabBase = Omit<EditorTab, 'image' | 'card' | 'doc' | 'disk'>;
const notLoaded = (base: TabBase, what: string, why: string, bytes: number | null): EditorTab => ({
  ...base,
  image: null,
  card: { what, why, bytes },
  doc: null,
  disk: null,
});
const overLimit = (bytes: number, what: string, limit: string): string =>
  'It is ' + bytesLabel(bytes) + ', and ' + what + ' over ' + limit + ' are not loaded.';
async function readImage(base: TabBase, size: number | null): Promise<EditorTab | null> {
  if (size != null && size > IMAGE_LIMIT) return notLoaded(base, 'Image', overLimit(size, 'images', '20 MB'), size);
  const data = await bridge()
    .fs.readFile(base.full, 'base64')
    .catch(() => null);
  if (data == null) {
    toast('Could not open ' + base.path, true);
    return null;
  }
  const bytes = size ?? Math.floor((data.length * 3) / 4);
  const url = 'data:' + imageMime(extOf(base.path)) + ';base64,' + data;
  return { ...base, image: { url, bytes }, card: null, doc: null, disk: null };
}
async function readTab(
  env: Env,
  root: string,
  path: string,
  full: string,
  preview: boolean,
): Promise<EditorTab | null> {
  const name = baseName(path),
    kind = kindOf(path);
  const stat = await bridge()
    .fs.stat(full)
    .catch(() => null);
  const size = stat ? stat.size : null;
  const base: TabBase = {
    id: 'ed' + ++sequence,
    env,
    root,
    path,
    full,
    kind,
    preview,
    conflict: null,
    deleted: false,
    view: kind === 'svg' ? 'preview' : 'source',
    zoom: 'fit',
  };
  if (kind === 'image') return readImage(base, size);
  const tooBig = (bytes: number): EditorTab =>
    notLoaded(base, describeFile(path, 'Large file'), overLimit(bytes, 'files', '5 MB'), bytes);
  if (size != null && size > TEXT_LIMIT) return tooBig(size);
  const text = await readText(full);
  if (text == null) {
    toast('Could not open ' + path, true);
    return null;
  }
  if (looksBinary(text))
    return notLoaded(base, describeFile(path), 'It is not text, so it is not shown here.', size ?? text.length);
  if (text.length > TEXT_LIMIT) return tooBig(text.length);
  await prepareSurface();
  const doc = engine().open({ full, name, text });
  return { ...base, image: null, card: null, doc, disk: text };
}
export async function openFile(env: Env, root: string, path: string, options: FileOpenOptions = {}): Promise<void> {
  const full = P(root, path),
    st = editorOf(env),
    key = env.id + ' ' + full;
  const have = findTab(st.tabs, full);
  if (have || opening.has(key)) {
    if (have) {
      if (!options.preview) have.preview = false;
      remember(env, full);
      show(env, have.id);
    }
    return;
  }
  opening.add(key);
  try {
    const tab = await readTab(env, root, path, full, !!options.preview);
    if (!tab) return;
    const byId = new Map([...st.tabs, tab].map((t) => [t.id, t]));
    const placed = placeTab(
      {
        tabs: st.tabs.map((t) => ({ id: t.id, full: t.full, preview: t.preview, dirty: tabDirty(t) })),
        active: st.active,
      },
      { id: tab.id, full, preview: tab.preview, dirty: false },
    );
    if (placed.replaced) byId.get(placed.replaced.id)?.doc?.dispose();
    st.tabs = placed.list.tabs.map((ref) => byId.get(ref.id)).filter((t): t is EditorTab => !!t);
    remember(env, full);
    show(env, tab.id);
  } finally {
    opening.delete(key);
  }
}
export function selectTab(env: Env, id: string): void {
  show(env, id);
}
export function pinTab(env: Env, id: string): void {
  const tab = editorOf(env).tabs.find((t) => t.id === id);
  if (tab) tab.preview = false;
  show(env, id);
}
export function stepTab(env: Env, delta: 1 | -1): void {
  const next = cycleTab(editorOf(env), delta);
  if (next) show(env, next);
}
export function closeNow(env: Env, ids: readonly string[]): void {
  const st = editorOf(env);
  for (const tab of tabsOf(env, ids)) tab.doc?.dispose();
  const next = closeTabs(st, ids);
  st.tabs = [...next.tabs];
  st.active = next.active;
  focusWanted = true;
  schedule();
}
export function requestClose(env: Env, ids: readonly string[]): void {
  if (!ids.length) return;
  if (tabsOf(env, ids).some(tabDirty)) openModal({ type: 'closeTabs', env, ids });
  else closeNow(env, ids);
}
export function closeActive(env: Env): boolean {
  const tab = activeTab(env);
  if (!tab) return false;
  requestClose(env, [tab.id]);
  return true;
}
export async function saveTab(tab: EditorTab, force = false): Promise<boolean> {
  const doc = tab.doc;
  if (!doc) return false;
  if (!force && !doc.dirty() && !tab.deleted) return true;
  try {
    if (!force) {
      const disk = await readText(tab.full);
      if (disk != null && disk !== tab.disk) {
        tab.conflict = disk;
        schedule();
        return false;
      }
    }
    const text = doc.text();
    await bridge().fs.writeFile(tab.full, text, 'utf8');
    tab.disk = text;
    tab.conflict = null;
    tab.deleted = false;
    doc.markSaved();
    drawnDirty.set(tab, false);
    toast('Saved ' + baseName(tab.path));
    gitStale(tab.env);
    rt(tab.env).git = {};
    schedule();
    return true;
  } catch (e) {
    toast('Could not save: ' + messageOf(e), true);
    return false;
  }
}
export function saveActive(env: Env): boolean {
  const tab = activeTab(env);
  if (!tab) return false;
  if (tab.doc) void saveTab(tab);
  return true;
}
export async function saveAndClose(env: Env, ids: readonly string[]): Promise<void> {
  closeModal();
  for (const tab of tabsOf(env, ids).filter(tabDirty)) {
    if (await saveTab(tab)) continue;
    show(env, tab.id);
    return;
  }
  closeNow(env, ids);
}
export async function syncWithDisk(tab: EditorTab): Promise<void> {
  const doc = tab.doc;
  if (!doc) return;
  const disk = await readText(tab.full);
  if (!editorOf(tab.env).tabs.includes(tab)) return;
  if (disk == null) {
    const exists = await bridge()
      .fs.exists(tab.full)
      .catch(() => true);
    if (!exists && !tab.deleted) {
      tab.deleted = true;
      schedule();
    }
    return;
  }
  if (tab.deleted) {
    tab.deleted = false;
    schedule();
  }
  if (disk === tab.disk) return;
  if (doc.dirty()) {
    if (tab.conflict === disk) return;
    tab.conflict = disk;
    return schedule();
  }
  doc.load(disk);
  tab.disk = disk;
  tab.conflict = null;
  schedule();
}
export async function syncActive(env: Env): Promise<void> {
  const tab = activeTab(env);
  if (tab) await syncWithDisk(tab);
}
export function syncOnFocus(): void {
  const env = curEnv();
  if (env && S.phase === 'ready') void syncActive(env);
}
export function resolveConflict(tab: EditorTab, choice: ConflictChoice): void {
  const disk = tab.conflict;
  if (disk == null) return;
  if (choice === 'overwrite') {
    void saveTab(tab, true);
    return;
  }
  tab.conflict = null;
  tab.disk = disk;
  if (choice === 'load' && tab.doc) {
    tab.doc.load(disk);
    drawnDirty.set(tab, false);
  }
  focusWanted = true;
  schedule();
}
export function setView(tab: EditorTab, view: EditorView): void {
  tab.view = view;
  focusWanted = view === 'source';
  schedule();
}
export function togglePreview(env: Env): boolean {
  const tab = activeTab(env);
  if (!tab || !tab.doc || tab.kind !== 'markdown') return false;
  setView(tab, tab.view === 'preview' ? 'source' : 'preview');
  return true;
}
export function setZoom(tab: EditorTab, zoom: Zoom): void {
  tab.zoom = zoom;
  schedule();
}
export function openOutside(tab: EditorTab): void {
  bridge()
    .shell.openPath(tab.full)
    .catch((e: unknown) => toast('Could not open ' + baseName(tab.path) + ': ' + messageOf(e), true));
}
export function openLink(href: string): void {
  const shell = bridge().shell;
  if (shell.openExternal) shell.openExternal(href).catch(() => toast('Could not open the link', true));
}
export function setLanguage(tab: EditorTab, id: string): void {
  tab.doc?.setLanguage(id);
  schedule();
}
export function forgetEnv(env: Env): void {
  const st = rt(env).editor;
  if (!st) return;
  for (const tab of st.tabs) tab.doc?.dispose();
  st.tabs = [];
  st.active = null;
}
export interface ProbedTab {
  readonly path: string;
  readonly active: boolean;
  readonly dirty: boolean;
  readonly preview: boolean;
  readonly deleted: boolean;
  readonly language: string | null;
}
export const editorProbe = {
  surface: (): string | null => startedSurface()?.kind ?? null,
  tabs: (env: Env): ProbedTab[] => {
    const st = editorOf(env);
    return st.tabs.map((t) => ({
      path: t.path,
      active: t.id === st.active,
      dirty: tabDirty(t),
      preview: t.preview,
      deleted: t.deleted,
      language: t.doc ? t.doc.language().id : null,
    }));
  },
  text: (env: Env): string | null => activeTab(env)?.doc?.text() ?? null,
  run: (action: string): boolean => startedSurface()?.run(action) ?? false,
  sync: (env: Env): Promise<void> => syncActive(env),
};
