import { schedule } from '../../../app/scheduler.js';
import { loggedIn } from '../../../app/selectors.js';
import type { Env, MdEntity, MdEntityState, MdState, MdView } from '../../../app/state.js';
import { canHttp } from '../../../platform/http.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { must } from '../domain/json.js';
import { access, accessText, schemaStats } from '../domain/schema.js';
import { mdLeaveCreate, mdStartCreate } from '../edit.js';
import { mdLoadEntities, mdLoadSchemas, mdScan } from '../service.js';
import { mdEnt, mdSchema, mdState } from '../state.js';
import type { Access } from '../types.js';
import { mdAccess, mdBusy, mdError, mdLabel, mdLock, mdSelect } from './controls.js';
import { mdDocsView } from './documents.js';
import { mdIndicesView } from './indices.js';
import { mdCreateView, mdSchemasView } from './schemas.js';
import { mdTriggersView } from './triggers.js';

type MdSectionView = (env: Env, acr: string, es: MdEntityState) => HTMLElement;
export function paneMasterData(env: Env): HTMLDivElement[] {
  if (!canHttp()) return [emptyBox('Master Data needs macOS or Linux, with the desktop app able to run commands.')];
  if (!loggedIn(env)) return [emptyBox('Log in to an account to work with its Master Data.')];
  const md = mdState(env);
  if (!md.ents && !md.busy && !md.err) mdLoadEntities(env);
  if (md.ents && !md.scan.running && !md.scan.finished && !md.scan.stopped) mdScan(env);
  const sel = !md.create && md.ents && md.sel ? md.ents.find((x) => x.acronym === md.sel) : null;
  return [
    el(
      'div',
      { class: 'md' },
      mdSideView(env, md, sel),
      el(
        'div',
        { class: 'mdmain', 'data-scroll': 'mdmain' },
        md.create ? mdCreateView(env, md) : sel ? mdEntityView(env, md, sel) : mdWelcome(env, md),
      ),
    ),
  ];
}
function mdWelcome(env: Env, md: MdState): HTMLDivElement {
  if (md.err) return emptyBox('Could not read the entities of ' + md.account + '.');
  if (!md.ents) return mdBusy('Reading the entities of ' + md.account + '…');
  return emptyBox(
    el('b', { class: 'white' }, md.ents.length + ' data entities in ' + md.account),
    el('br'),
    'Pick one on the left to see its documents, schemas, triggers and indices, or start a new one.',
    el(
      'div',
      { style: 'margin-top:12px' },
      el('button', { class: 'btn', onclick: () => mdStartCreate(env) }, ic('plus', 13), 'New entity'),
    ),
  );
}
function mdSideView(env: Env, md: MdState, sel: MdEntity | null | undefined): HTMLDivElement {
  const q = md.filter.trim().toLowerCase(),
    all = md.ents || [],
    acc = new Map(all.map((x): [MdEntity, Access] => [x, mdAccess(md, x)])),
    accOf = (x: MdEntity): Access => must(acc.get(x));
  const open = all.filter((x) => accOf(x).level === 'write' || accOf(x).level === 'read').length,
    checked = all.filter((x) => {
      const es = md.e[x.acronym];
      return accOf(x).checked || (es && es.err);
    }).length;
  const list = all.filter(
    (x) =>
      (!q ||
        x.acronym.toLowerCase().includes(q) ||
        String(x.name || '')
          .toLowerCase()
          .includes(q)) &&
      (!md.onlyOpen || accOf(x).level === 'write' || accOf(x).level === 'read'),
  );
  const scanNote = !all.length
    ? null
    : md.scan.stopped
      ? 'VTEX asked to slow down, so some entities were not checked. Read the entities again in a minute.'
      : checked < all.length
        ? 'Checking who can use each entity: ' + checked + ' of ' + all.length
        : null;
  return el(
    'div',
    { class: 'mdside' },
    el(
      'div',
      { class: 'row', style: 'gap:6px' },
      el(
        'span',
        { class: 'mdcap grow ell', title: 'Master Data of the account ' + md.account },
        ic('database', 13),
        md.account,
      ),
      md.busy ? el('span', { class: 'spin' }) : null,
      el(
        'button',
        {
          class: 'iconbtn xs' + (md.create ? ' on' : ''),
          'aria-label': 'New entity',
          'data-tip': 'New entity',
          onclick: () => mdStartCreate(env),
        },
        ic('plus', 14),
      ),
      el(
        'button',
        {
          class: 'iconbtn xs',
          'aria-label': 'Read the entities again',
          'data-tip': 'Read the entities again',
          onclick: () => mdLoadEntities(env, true),
        },
        ic('refresh', 13),
      ),
    ),
    el(
      'div',
      { class: 'row', style: 'gap:6px' },
      el(
        'label',
        { class: 'field grow', style: 'min-width:0' },
        ic('search', 13),
        el('span', { class: 'sr' }, 'Filter entities'),
        el('input', {
          type: 'search',
          placeholder: 'Filter entities…',
          value: md.filter,
          'data-fid': 'mdfilter',
          oninput: (ev: Event) => {
            if (ev.target instanceof HTMLInputElement) md.filter = ev.target.value;
            schedule();
          },
        }),
      ),
      el(
        'button',
        {
          class: 'mdopenbtn' + (md.onlyOpen ? ' on' : ''),
          'aria-pressed': md.onlyOpen ? 'true' : 'false',
          'aria-label': 'Show only the entities that are open without a login',
          'data-tip': md.onlyOpen
            ? 'Showing only the entities open without a login. Click to show all'
            : 'Show only the entities open without a login',
          onclick: () => {
            md.onlyOpen = !md.onlyOpen;
            schedule();
          },
        },
        ic('unlock', 13),
        open ? el('span', {}, open) : null,
      ),
    ),
    scanNote
      ? el(
          'p',
          { class: 'tiny ' + (md.scan.stopped ? 'amber' : 'mute'), role: 'status', style: 'margin:0 2px' },
          scanNote,
        )
      : null,
    md.err ? mdError(md.err, () => mdLoadEntities(env, true)) : null,
    el(
      'div',
      { class: 'mdlist', role: 'listbox', 'aria-label': 'Data entities', 'data-scroll': 'mdlist' },
      !md.ents
        ? null
        : !list.length
          ? el(
              'p',
              { class: 'tiny mute', style: 'padding:8px' },
              md.onlyOpen
                ? checked < all.length
                  ? 'No open entity found yet.'
                  : 'No entity is open without a login' + (q ? ' and matches “' + md.filter + '”.' : '.')
                : q
                  ? 'No entity matches “' + md.filter + '”.'
                  : 'This account has no data entities.',
            )
          : list.map((x) =>
              el(
                'button',
                {
                  class: 'mdent' + (x === sel ? ' on' : ''),
                  role: 'option',
                  'aria-selected': x === sel ? 'true' : 'false',
                  'data-access': accOf(x).level,
                  title: (x.name || x.acronym) + ' · ' + x.acronym,
                  onclick: () =>
                    mdLeaveCreate(env, md, () => {
                      md.sel = x.acronym;
                      schedule();
                    }),
                },
                mdLock(accOf(x)),
                el('span', { class: 'grow ell' }, x.name || x.acronym),
                x.name ? el('code', { class: 'mdacr' }, x.acronym) : el('span', { class: 'tag' }, 'v2'),
              ),
            ),
    ),
  );
}
function mdEntityView(env: Env, md: MdState, ent: MdEntity): HTMLElement[] {
  const acr = ent.acronym,
    es = mdEnt(md, acr);
  if (!es.schemas && !es.busy && !es.err) mdLoadSchemas(env, acr);
  const sc = mdSchema(es),
    nTrig = sc ? schemaStats(sc.schema).triggers : 0;
  const tabs: readonly (readonly [MdView, string, number | string])[] = [
    ['documents', 'Documents', es.res && es.res.total != null ? es.res.total : ''],
    ['schemas', 'Schemas', es.schemas ? es.schemas.length : ''],
    ['triggers', 'Triggers', nTrig || ''],
    ['indices', 'Indices', es.idx ? es.idx.length : ''],
  ];
  const acc = access(ent, es.schemas),
    accText = accessText(acc);
  const head = el(
    'div',
    { class: 'mdhead' },
    el(
      'div',
      { class: 'col grow', style: 'gap:2px;min-width:0' },
      el(
        'div',
        { class: 'row', style: 'gap:10px;min-width:0' },
        el('h2', { class: 'ell' }, ent.name || acr),
        el('span', { class: 'mdaccess ' + acc.level, title: accText.lines.join(' ') }, mdLock(acc, 12), accText.label),
      ),
      el(
        'span',
        { class: 'row tiny mute', style: 'gap:8px;flex-wrap:wrap' },
        ent.name ? el('code', {}, acr) : el('span', {}, 'Master Data v2 entity'),
        ent.primaryKeyType ? el('span', {}, 'key ' + ent.primaryKeyType) : null,
        el('span', { class: acc.level === 'write' ? 'amber' : '' }, accText.lines.join(' ')),
      ),
    ),
    es.schemas && es.schemas.length > 1
      ? mdLabel(
          'Schema',
          mdSelect(
            'mdschema',
            sc ? sc.name : '',
            es.schemas.map((x) => x.name),
            (v) => {
              es.schema = v;
              es.res = null;
              es.doc = null;
              es.trig = null;
              if (es.draft && !es.draft.dirty) es.draft = null;
            },
            'Schema',
          ),
        )
      : sc
        ? el('span', { class: 'tiny mute nowrap' }, 'schema ', el('code', {}, sc.name))
        : null,
    el(
      'button',
      {
        class: 'iconbtn',
        'aria-label': 'Read this entity again',
        'data-tip': 'Read this entity again',
        onclick: () => {
          es.res = null;
          es.idx = null;
          es.idxErr = null;
          mdLoadSchemas(env, acr);
        },
      },
      ic('refresh', 14),
    ),
  );
  const seg = el(
    'div',
    { class: 'seg mdtabs', role: 'tablist', 'aria-label': 'Sections of ' + acr },
    tabs.map(([id, label, n]) =>
      el(
        'button',
        {
          class: md.view === id ? 'on' : '',
          role: 'tab',
          'aria-selected': md.view === id ? 'true' : 'false',
          onclick: () => {
            md.view = id;
            schedule();
          },
        },
        label,
        n !== '' ? el('span', { class: 'mdn' }, n) : null,
      ),
    ),
  );
  const views: Record<MdView, MdSectionView> = {
    documents: mdDocsView,
    schemas: mdSchemasView,
    triggers: mdTriggersView,
    indices: mdIndicesView,
  };
  const body = es.err
    ? mdError(es.err, () => mdLoadSchemas(env, acr))
    : !es.schemas
      ? mdBusy('Reading ' + acr + '…')
      : (views[md.view] || mdDocsView)(env, acr, es);
  return [head, seg, body];
}
