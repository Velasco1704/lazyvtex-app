(() => {
  if (window.__lv) return;
  const port = window.webkit.messageHandlers.lv;
  const listeners = new Map();
  const fns = new Map();
  const groups = new Map();
  let seq = 0;

  const toB64 = (u8) => {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const fromB64 = (b) => {
    const s = atob(b), u8 = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return u8;
  };
  const enc = (v, group) => {
    if (v === undefined) return null;
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'function') {
        const id = 'f' + (++seq);
        fns.set(id, v);
        if (group) { if (!groups.has(group)) groups.set(group, []); groups.get(group).push(id); }
        return { $fn: id };
      }
      return v;
    }
    if (v instanceof Uint8Array) return { $b64: toB64(v) };
    if (v instanceof ArrayBuffer) return { $b64: toB64(new Uint8Array(v)) };
    if (Array.isArray(v)) return v.map((x) => enc(x, group));
    const o = {};
    for (const k of Object.keys(v)) { const x = enc(v[k], group); if (x !== null || v[k] === null) o[k] = x; }
    return o;
  };
  const dec = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(dec);
    if (typeof v.$b64 === 'string' && Object.keys(v).length === 1) return fromB64(v.$b64);
    const o = {};
    for (const k of Object.keys(v)) o[k] = dec(v[k]);
    return o;
  };
  const resetGroup = (group) => { for (const id of groups.get(group) || []) fns.delete(id); groups.delete(group); };
  const call = (ns, fn, args, h, group) => {
    if (group) resetGroup(group);
    return port.postMessage({ ns, fn, h: h || null, a: enc(args, group) }).then(dec, (e) => { throw e instanceof Error ? e : new Error(String(e)); });
  };
  const on = (h, ev, f) => {
    if (!listeners.has(h)) listeners.set(h, {});
    const m = listeners.get(h);
    (m[ev] ||= []).push(f);
  };
  const fire = (h, ev, payload) => {
    const m = listeners.get(h);
    if (!m || !m[ev]) return;
    for (const f of m[ev].slice()) { try { f.apply(null, payload); } catch (e) { setTimeout(() => { throw e; }); } }
  };

  window.__lv = {
    push(batch) {
      for (const [h, ev, payload] of batch) {
        if (ev === '$fn') { const f = fns.get(h); if (f) try { f.apply(null, payload || []); } catch (e) { setTimeout(() => { throw e; }); } continue; }
        fire(h, ev, payload || []);
        if (ev === 'close' || ev === 'dispose') listeners.delete(h);
      }
      return batch.length;
    },
    on,
    call,
  };

  const ns = (name, names) => Object.fromEntries(names.map((fn) => [fn, (...a) => call(name, fn, a)]));

  const serial = (first) => {
    let tail = first.catch(() => {});
    return (task) => {
      const run = tail.then(task);
      tail = run.catch(() => {});
      return run;
    };
  };

  const spawn = (cmd, args, opts) => {
    const h = 'p' + (++seq);
    const started = call('childProcess', 'spawn', [cmd, args || [], opts || {}], h);
    const next = serial(started);
    const pid = started.then((r) => r && r.pid);
    pid.catch((e) => fire(h, 'error', [e]));
    return {
      pid,
      stdout: { on: (ev, f) => on(h, 'stdout', f) },
      stderr: { on: (ev, f) => on(h, 'stderr', f) },
      stdin: {
        write: (d) => next(() => call('childProcess', 'write', [d], h)),
        end: () => next(() => call('childProcess', 'end', [], h)),
      },
      on: (ev, f) => on(h, ev, f),
      kill: (sig) => next(() => call('childProcess', 'kill', [sig || 'SIGTERM'], h)),
    };
  };

  const terminal = {
    create: (o) => {
      const h = 't' + (++seq);
      const ready = call('terminal', 'create', [o || {}], h);
      const next = serial(ready);
      const api = { id: h, ready, on: (ev, f) => on(h, ev, f) };
      for (const fn of ['setRect', 'show', 'hide', 'focus', 'blur', 'text', 'paste', 'pressReturn', 'close']) api[fn] = (...a) => next(() => call('terminal', fn, a, h));
      api.readText = (...a) => ready.then(() => call('terminal', 'readText', a, h));
      return api;
    },
    available: () => call('terminal', 'available', []),
    configure: (look) => call('terminal', 'configure', [look || {}]),
    fonts: () => call('terminal', 'fonts', []),
    watchLook: (changed) => call('terminal', 'watchLook', [changed], null, 'terminal:look'),
    setOccluders: (rects) => call('terminal', 'setOccluders', [rects]),
  };

  const desktop = {
    native: true,
    fs: ns('fs', ['readFile', 'writeFile', 'mkdir', 'exists', 'stat', 'readdir', 'realpath', 'copyFile', 'rm']),
    os: ns('os', ['homedir', 'tmpdir', 'platform']),
    shell: ns('shell', ['trashItem', 'openPath', 'showItemInFolder', 'openExternal']),
    window: ns('window', ['show', 'setOptions']),
    notification: ns('notification', ['show']),
    permissions: ns('permissions', ['state', 'request', 'manage']),
    install: ns('install', ['state', 'request']),
    app: { dock: ns('dock', ['setIcon']) },
    tray: { set: (o) => call('tray', 'set', [o], null, 'tray'), remove: () => call('tray', 'remove', [], null, 'tray') },
    globalShortcut: {
      register: (accel, f) => call('globalShortcut', 'register', [accel, f], null, 'hotkey:' + accel),
      unregister: (accel) => call('globalShortcut', 'unregister', [accel], null, 'hotkey:' + accel),
      unregisterAll: () => call('globalShortcut', 'unregisterAll', []),
    },
    childProcess: { exec: (cmd, opts) => call('childProcess', 'exec', [cmd, opts || {}]), spawn },
    terminal,
    secrets: ns('secrets', ['status', 'save', 'remove', 'request']),
  };

  window.claude = Object.assign(window.claude || {}, { use: async (name) => (name === 'desktop' ? desktop : null) });

  const CLICKABLE = 'button, a[href], input, select, textarea, summary, label, [contenteditable=""], [contenteditable="true"], [tabindex]:not([tabindex="-1"]), [role="button"], [role="tab"], [role="link"], [role="menuitem"], [role="checkbox"], [role="radio"], [role="switch"], [role="option"], [role="combobox"], [role="textbox"]';
  let lastNoDrag = '', noDragTimer = 0;
  const reportNoDrag = () => {
    noDragTimer = 0;
    const out = [];
    for (const n of document.querySelectorAll(CLICKABLE)) {
      const r = n.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top < 80 && r.bottom > 0) out.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
    const key = JSON.stringify(out);
    if (key === lastNoDrag) return;
    lastNoDrag = key;
    call('window', 'setNoDrag', [out]).catch(() => {});
  };
  const queueNoDrag = () => { if (!noDragTimer) noDragTimer = setTimeout(reportNoDrag, 50); };
  const watchNoDrag = () => {
    new MutationObserver(queueNoDrag).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'data-size', 'data-rail', 'data-stack'] });
    window.addEventListener('resize', queueNoDrag);
    queueNoDrag();
  };
  if (document.body) watchNoDrag(); else document.addEventListener('DOMContentLoaded', watchNoDrag);
})();
