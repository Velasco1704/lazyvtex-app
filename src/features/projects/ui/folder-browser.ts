import { saveConfig } from '../../../app/config.js';
import { closeModal, openModal, renderModal } from '../../../app/modal.js';
import { schedule } from '../../../app/scheduler.js';
import type { Env, ModalOf } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { bridge } from '../../../platform/desktop.js';
import { listDirs } from '../../../platform/fs.js';
import { P } from '../../../platform/paths.js';
import { errorText } from '../../../shared/error.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { loadPlaces, scanFolder, scanProjects } from '../service.js';

type FolderBrowser = ModalOf<'folder'>;
export function openFolderBrowser(env: Env | null, onPick?: ((path: string) => void) | null): void {
  const start = (onPick ? null : env && env.folder) || S.home;
  const m: FolderBrowser = {
    type: 'folder',
    env,
    onPick: onPick || null,
    path: start,
    entries: null,
    found: null,
    error: null,
    places: null,
    back: onPick ? S.modal : null,
  };
  openModal(m);
  browseTo(m, start);
  loadPlaces().then(
    (places) => {
      m.places = places;
      if (S.modal === m) renderModal();
    },
    () => {},
  );
}
async function browseTo(m: FolderBrowser, path: string): Promise<void> {
  m.path = path;
  m.typed = null;
  m.entries = null;
  m.found = null;
  m.error = null;
  if (S.modal === m) renderModal();
  try {
    const real = await bridge()
      .fs.realpath(path)
      .catch(() => path);
    const names = await listDirs(real, new Set(['node_modules']));
    if (m.path !== path) return;
    m.path = real;
    m.entries = names;
  } catch (e) {
    const msg = errorText(e);
    m.entries = [];
    m.error = /EPERM|EACCES|not permitted/i.test(msg)
      ? 'Your system did not let LazyVtex read this folder. On a Mac, allow Claude under System Settings › Privacy & Security › Files and Folders (Removable Volumes for an external disk), then try again.'
      : /ENOENT/.test(msg)
        ? 'This folder does not exist. If it is on an external disk, check that the disk is plugged in.'
        : 'Cannot open this folder: ' + msg;
  }
  if (S.modal === m) renderModal();
  const at = m.path;
  scanFolder(at, {}, 3, 250).then(
    (found) => {
      if (S.modal === m && m.path === at) {
        m.found = found;
        renderModal();
      }
    },
    () => {},
  );
}
export function folderModal(m: FolderBrowser): HTMLDivElement {
  const parent = m.path.replace(/[\\/][^\\/]+[\\/]?$/, '') || S.sep;
  const pick = () => {
    const path = m.path;
    if (m.onPick) {
      S.modal = m.back ?? null;
      m.onPick(path);
      renderModal();
      return;
    }
    closeModal();
    const env = m.env;
    if (!env) return;
    env.folder = path;
    saveConfig();
    rt(env).projects = null;
    scanProjects(env);
    schedule();
  };
  return el(
    'div',
    { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Choose a folder' },
    el('h2', {}, 'Choose the folder with your apps'),
    el(
      'p',
      { class: 'soft small' },
      'Pick the folder you work in. Every subfolder with a manifest.json becomes an app. You can also paste a path below and press Enter.',
    ),
    el(
      'div',
      { class: 'row', style: 'flex-wrap:wrap;margin-top:14px;gap:6px' },
      (m.places || [{ label: 'Home', path: S.home }]).map((pl) =>
        el(
          'button',
          {
            class: 'chipbtn' + (m.path === pl.path ? ' on' : ''),
            style: 'font-family:var(--sans)',
            title: pl.path,
            onclick: () => browseTo(m, pl.path),
          },
          ic(pl.disk ? 'disk' : 'folder', 13),
          pl.label,
        ),
      ),
      m.places && !m.places.some((pl) => pl.disk) && S.platform === 'darwin'
        ? el('span', { class: 'tiny mute' }, 'No external disk found')
        : null,
    ),
    el(
      'div',
      { class: 'row', style: 'margin-top:10px' },
      el(
        'button',
        {
          class: 'btn',
          'aria-label': 'Up one folder',
          disabled: parent === m.path,
          onclick: () => browseTo(m, parent),
        },
        ic('up'),
      ),
      el('input', {
        class: 't grow mono',
        style:
          'height:32px;padding:0 10px;border-radius:8px;background:var(--panel);border:1px solid var(--sel);font-size:12px',
        type: 'text',
        value: m.typed != null ? m.typed : m.path,
        'aria-label': 'Folder path',
        'data-fid': 'folderpath',
        spellcheck: 'false',
        autocapitalize: 'off',
        oninput: (ev) => {
          if (ev.target instanceof HTMLInputElement) m.typed = ev.target.value;
        },
        onkeydown: (ev) => {
          if (ev.key === 'Enter' && ev.target instanceof HTMLInputElement) {
            const to = ev.target.value
              .trim()
              .replace(/^~(?=$|[\\/])/, S.home)
              .replace(/(.)[\\/]+$/, '$1');
            if (to) browseTo(m, to);
          }
        },
      }),
    ),
    el(
      'div',
      { class: 'browser' },
      m.entries === null
        ? el('div', { class: 'line mute' }, el('span', { class: 'spin' }), 'Reading…')
        : m.error
          ? el('div', { class: 'line red' }, m.error)
          : m.entries.length
            ? m.entries.map((name) =>
                el(
                  'button',
                  { class: 'line', onclick: () => browseTo(m, P(m.path, name)) },
                  ic('folder'),
                  el('span', { class: 'lab' }, name),
                ),
              )
            : el('div', { class: 'line mute' }, 'No folders inside.'),
    ),
    el(
      'p',
      { class: 'small ' + (m.found && m.found.length ? 'green' : 'mute'), style: 'margin-top:10px;min-height:18px' },
      m.found === null
        ? 'Looking for apps…'
        : m.found.length
          ? '✓ Found ' +
            m.found.length +
            (m.found.length === 1 ? ' app: ' : ' apps: ') +
            m.found
              .slice(0, 5)
              .map((f) => f.name)
              .join(', ') +
            (m.found.length > 5 ? '…' : '')
          : 'No manifest.json here or up to three levels below.',
    ),
    el(
      'div',
      { class: 'dfoot' },
      el(
        'button',
        {
          class: 'btn solid',
          style: 'height:36px',
          onclick: () => {
            if (m.back) {
              S.modal = m.back;
              renderModal();
            } else closeModal();
          },
        },
        'Cancel',
      ),
      el(
        'button',
        { class: 'btn primary', style: 'height:36px', 'data-autofocus': '1', onclick: pick },
        'Use this folder',
      ),
    ),
  );
}
