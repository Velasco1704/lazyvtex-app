import { dockButtons, segView } from '../../../app/dock.js';
import { openMenu } from '../../../app/menu.js';
import { gitInfo } from '../../../app/providers.js';
import { render } from '../../../app/scheduler.js';
import { activeSession, currentKind, groupFolders, pickedProject } from '../../../app/selectors.js';
import type {
  Env,
  GitGlance,
  MenuItem,
  OpenSessionOptions,
  TerminalImage,
  TerminalSession,
} from '../../../app/state.js';
import { S, curEnv, rt, tx } from '../../../app/state.js';
import { baseName, tildify } from '../../../shared/path.js';
import { $, el, fill } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { kindTag } from '../../../ui/widgets.js';
import { sessionTitle } from '../history.js';
import { imageMeta, openImage } from '../images.js';
import { nativeFrame, nativeSync, nativeTerm, watchNative } from '../native.js';
import { askCloseSession, canTerminal, openSession } from '../sessions.js';
import { imagesPanel, thumb } from './images.js';

const FIT_EVERY = 50;
let fitTimer: number | ReturnType<typeof setTimeout> = 0,
  fitAt = 0;
export function part(sel: string, root: ParentNode = document): HTMLElement {
  const node = $(sel, root);
  if (!node) throw new Error('The terminal has no ' + sel);
  return node;
}
function sessionTab(env: Env, s: TerminalSession, on: boolean): HTMLDivElement {
  const tone = s.exited ? 'ended' : s.state;
  const mark =
    tone === 'needs'
      ? el('span', { class: 'dot amber glow' })
      : tone === 'working'
        ? el('span', { class: 'ring' })
        : el('span', { class: 'dot' });
  const label = s.exited
    ? 'Ended'
    : s.kind !== 'claude'
      ? ''
      : s.state === 'needs'
        ? 'Needs you'
        : s.state === 'working'
          ? 'Working'
          : '';
  return el(
    'div',
    { class: 'stab' + (on ? ' on' : '') },
    el(
      'button',
      {
        class: 'row',
        role: 'tab',
        'aria-selected': on ? 'true' : 'false',
        style: 'gap:7px;min-width:0',
        title: (sessionTitle(s) ? sessionTitle(s) + '\n' : '') + tildify(s.cwd, S.home),
        onclick: () => {
          tx(env).active = s.id;
          render();
          if (s.opened) s.t.focus();
        },
      },
      mark,
      el('span', { class: 'mute', style: 'display:inline-flex' }, ic(s.kind === 'claude' ? 'spark' : 'term', 13)),
      el('span', { class: 'nm ell' }, s.kind === 'claude' ? s.name : 'shell · ' + s.name),
      label
        ? el(
            'span',
            { class: 'tiny nowrap ' + (tone === 'needs' ? 'amber' : tone === 'working' ? 'accent' : 'mute') },
            label,
          )
        : null,
    ),
    on
      ? el(
          'button',
          { class: 'x', 'aria-label': 'Close the session in ' + s.name, onclick: () => askCloseSession(env, s) },
          ic('close', 11),
        )
      : null,
  );
}
const folderName = (env: Env): string => (env.folder ? baseName(env.folder) : 'your home folder');
function newSessionMenu(ev: MouseEvent, env: Env): void {
  const list = rt(env).projects || [],
    sel = pickedProject(env),
    whole = folderName(env) + (list.length > 1 ? ', all ' + list.length + ' apps' : '');
  const three = (o: OpenSessionOptions): MenuItem[] => [
    { label: 'Claude Code', pre: ic('spark', 14), onclick: () => openSession(env, 'claude', o) },
    {
      label: 'Claude Code, continue the last conversation',
      pre: ic('spark', 14),
      onclick: () => openSession(env, 'claude', { ...o, resume: true }),
    },
    { label: 'Shell', pre: ic('term', 14), onclick: () => openSession(env, 'shell', o) },
  ];
  const items: MenuItem[] = sel ? [{ cap: 'New session in ' + sel.name }, ...three({ project: sel })] : [];
  if (sel) items.push({ sep: true });
  items.push({ cap: 'In the whole folder · ' + whole }, ...three({ project: null }));
  for (const f of groupFolders(env))
    items.push(
      { sep: true },
      { cap: 'In the folder of ' + f.group.name + ' · ' + tildify(f.dir, S.home) },
      ...three({ dir: f.dir }),
    );
  const others = list.filter((p) => p !== sel).slice(0, 10);
  if (others.length)
    items.push(
      { sep: true },
      { cap: 'Claude Code in ' + (sel ? 'another app' : 'one app') },
      ...others.map((p) => ({ label: p.name, onclick: () => openSession(env, 'claude', { project: p }) })),
    );
  openMenu(ev, items);
}
function emptyTerminal(env: Env): HTMLDivElement {
  const sel = pickedProject(env),
    n = (rt(env).projects || []).length;
  if (!canTerminal())
    return el(
      'div',
      { class: 'tempty' },
      el('p', { class: 'white b' }, 'The terminal needs a newer Claude desktop app'),
      el('p', {}, 'Update the Claude desktop app and open LazyVtex again.'),
    );
  return el(
    'div',
    { class: 'tempty' },
    el('p', { class: 'white b', style: 'font-size:15px' }, 'Claude Code, right here'),
    el(
      'p',
      {},
      'A real terminal in ' +
        (sel
          ? sel.name
          : env.folder
            ? tildify(env.folder, S.home) + (n > 1 ? ', with its ' + n + ' apps' : '')
            : 'your home folder') +
        ', using the VTEX login of ' +
        env.name +
        '.',
    ),
    el(
      'p',
      { class: 'row', style: 'justify-content:center;margin-top:14px;flex-wrap:wrap' },
      el(
        'button',
        { class: 'btn primary', onclick: () => openSession(env, 'claude') },
        ic('spark', 14),
        'Start Claude Code',
      ),
      el('button', { class: 'btn', onclick: () => openSession(env, 'shell') }, ic('term', 14), 'Open a shell'),
    ),
    sel && env.folder && n > 1
      ? el(
          'p',
          { style: 'margin-top:8px' },
          el(
            'button',
            { class: 'btn sm', onclick: () => openSession(env, 'claude', { project: null }) },
            ic('folder', 13),
            'Start it in all of ' + folderName(env) + ' instead',
          ),
        )
      : null,
    el(
      'p',
      { class: 'tiny mute', style: 'margin-top:14px' },
      (S.platform === 'darwin' ? '⌘V' : 'Ctrl V') + ' pastes the image in your clipboard into the prompt.',
    ),
  );
}
export function terminalView(env: Env): void {
  const x = tx(env),
    s = activeSession(env),
    head = $('#thead');
  if (!head) return;
  fill(
    head,
    segView(),
    el(
      'div',
      { class: 'stabs', role: 'tablist', 'aria-label': 'Terminal sessions' },
      x.sessions.map((v) => sessionTab(env, v, v === s)),
    ),
    canTerminal()
      ? el(
          'button',
          {
            class: 'iconbtn',
            'aria-label': 'New session',
            'data-tip': 'New session',
            onclick: (ev: MouseEvent) => newSessionMenu(ev, env),
          },
          ic('plus', 14),
        )
      : null,
    el('span', { class: 'grow' }),
    el(
      'button',
      {
        class: 'imgbtn' + (x.showImages ? ' on' : ''),
        'aria-pressed': x.showImages ? 'true' : 'false',
        'aria-label': 'Images',
        'data-tip': 'Images of this environment',
        onclick: () => {
          x.showImages = !x.showImages;
          render();
        },
      },
      ic('image', 14),
      el('span', { class: 'lbl' }, 'Images'),
      x.images.length ? el('span', { class: 'n' }, x.images.length) : null,
    ),
    dockButtons(),
  );
  const mount = part('#tmount');
  if (!s) fill(mount, emptyTerminal(env));
  else {
    let fresh = false;
    if (mount.firstChild !== s.host || mount.childNodes.length !== 1) {
      mount.replaceChildren(s.host);
      fresh = true;
    }
    if (!s.opened && s.host.isConnected) {
      s.t.open(s.host);
      s.opened = true;
      fresh = true;
    }
    if (fresh || !s.started) fitSession(s);
    if (s.opened && !s.started && !s.exited) {
      s.started = true;
      s.t.start();
    }
  }
  if (nativeTerm()) {
    watchNative();
    nativeSync(450);
  }
  const pend = s ? s.tray.map((id) => x.images.find((g) => g.id === id)).filter((g): g is TerminalImage => !!g) : [];
  const tray = part('#ttray');
  tray.style.display = pend.length ? '' : 'none';
  fill(
    tray,
    pend.length
      ? [
          el(
            'div',
            { class: 'row', style: 'gap:8px' },
            el('span', { class: 'caps accent' }, 'In this prompt'),
            el(
              'span',
              { class: 'tiny mute' },
              (pend.length === 1 ? '1 image' : pend.length + ' images') +
                ', pasted with ' +
                (S.platform === 'darwin' ? '⌘V' : 'Ctrl V'),
            ),
          ),
          el(
            'div',
            { class: 'row', style: 'gap:8px;overflow:hidden' },
            pend.map((g) =>
              el(
                'button',
                { class: 'titem', 'aria-label': 'Open ' + g.name, onclick: () => openImage(env, g.id) },
                thumb(g),
                el(
                  'span',
                  { class: 'col', style: 'gap:1px;min-width:0' },
                  el(
                    'span',
                    { class: 'white nowrap', style: 'font-size:12.5px;font-weight:600' },
                    el('span', { class: 'accent' }, 'Image #' + g.n),
                    '  ' + g.name,
                  ),
                  el('span', { class: 'tiny mute nowrap' }, imageMeta(g)),
                ),
              ),
            ),
          ),
        ]
      : [],
  );
  const st = part('#tstatus'),
    acc = rt(env).session;
  st.style.display = s ? '' : 'none';
  if (s) {
    const proj = (rt(env).projects || []).find((p) => p.dir === s.cwd),
      g: GitGlance | null = proj ? gitInfo(env, proj) : null;
    fill(
      st,
      el(
        'span',
        { class: 'row', style: 'gap:6px;min-width:0' },
        ic('folder', 12),
        el('span', { class: 'mono ell' }, tildify(s.cwd, S.home)),
      ),
      g && g.ok
        ? el('span', { class: 'row', style: 'gap:6px' }, ic('branch', 12), el('span', { class: 'mono' }, g.branch))
        : null,
      acc.account
        ? el(
            'span',
            {
              class: 'row vsess',
              style: 'gap:6px',
              title: 'vtex commands typed here, by you or by Claude, use the login of ' + env.name,
            },
            'VTEX session',
            el('span', { class: 'mono soft' }, acc.account + ' / ' + (acc.workspace || '—')),
            kindTag(currentKind(env)),
          )
        : null,
      el('span', { class: 'grow' }),
      el('span', { class: 'mono', id: 'tsize' }, s.cols + ' × ' + s.rows),
    );
  }
  const imgs = part('#timgs');
  imgs.style.display = x.showImages ? '' : 'none';
  fill(imgs, x.showImages ? imagesPanel(env) : []);
}
export function fitSession(s: TerminalSession): void {
  try {
    if (s.opened && s.host.isConnected && s.host.clientWidth > 60 && s.host.clientHeight > 30) s.t.fit();
  } catch {}
}
export function watchTerminalSize(): void {
  const mount = $('#tmount');
  if (!mount || typeof ResizeObserver === 'undefined') return;
  const fit = (): void => {
    fitAt = Date.now();
    const env = curEnv(),
      s = env && activeSession(env);
    if (s) fitSession(s);
  };
  const watcher = new ResizeObserver(() => {
    if (nativeTerm()) nativeFrame();
    clearTimeout(fitTimer);
    fitTimer = setTimeout(fit, Math.max(0, fitAt + FIT_EVERY - Date.now()));
  });
  watcher.observe(mount);
  const panel = $('#rpanel');
  if (panel) watcher.observe(panel);
}
