# Architecture

LazyVtex is one web page, `dist/index.html`, built from strict TypeScript. The page runs in two hosts that give it the same desktop bridge: a Claude artifact with the desktop capability, and the native macOS app in `macos/`. The page never needs to know which one it runs in.

## Layers

```
          app/shell, app/boot, app/shortcuts, app/wiring, app/test-hooks      composition
                                   |
                                   v
                              features/*                                      what the user does
                                   |
                                   v
            app kernel: state, scheduler, events, providers, actions, ...
                                   |
                                   v
                                  ui/                                          UI kit
                                   |
                                   v
                               platform/                                       ports and adapters
                                   |
                                   v
                                shared/                                        pure utilities
```

An arrow is "may import". Concretely:

| Layer | May import | Never |
| --- | --- | --- |
| `shared/` | `shared/` | the DOM, the bridge, anything else |
| `platform/` | `shared/`, `platform/` | the UI, features, app state (it gets the host state through `bindHost`) |
| `ui/` | `shared/`, `ui/` | features, app state, `platform/` |
| app kernel (`app/` outside the composition) | `shared/`, `platform/`, `ui/`, the kernel | any feature, the shell |
| `features/<name>/` | the layers above, the kernel, its own files, other features through their `index.ts` | the composition, a deep file of another feature |
| composition | everything | being imported by the layers below |
| `main.ts` | the composition | being imported |

`scripts/check-boundaries.ts` (part of `npm run lint`) enforces the table, reports any import cycle between modules and any cycle between features, any JavaScript file under `src/`, and the augmentation rules of the state model below. Type-only imports count like any other import, declaration files (`*.d.ts`) are checked like any module, and a dynamic `import()` must name its module with a string: one whose specifier is computed is reported, because nothing can check where it goes.

## What each folder owns

| Folder | Owns |
| --- | --- |
| `src/main.ts` | the entry point: `wire()`, `bindGlobalEvents()`, `main()`, and the import of `app/test-hooks.ts` |
| `src/app/` kernel | `state.ts` (`S`, `rt(env)`, `tx(env)`, `curEnv()`), `scheduler.ts` (`schedule()`, the render seam), `events.ts`, `providers.ts`, `actions.ts` (the action runner and the form dialog), `config.ts`, `selectors.ts`, `layout.ts`, `dock.ts`, `modal.ts`, `menu.ts`, `reveal.ts` |
| `src/app/` composition | `wiring.ts` (the composition root), `boot.ts` (start-up and global listeners), `shortcuts.ts`, `test-hooks.ts`, `shell/` (layout skeleton, header, sidebar, tabs, status bar, banners, right panel, menus, modals, palette, gate) |
| `src/features/` | api-client, editor, environments, git, installed-apps, master-data, output, projects, release, terminal, tools, workspace |
| `src/platform/` | the desktop port (`desktop.ts`) and its test fake (`fake-desktop.ts`), host state (`host.ts`), paths, files, the login shell environment, processes (`spawnVtex`), HTTP over curl, notifications |
| `src/ui/` | `el()` and `fill()`, focus keeping, icons, toast, tooltip, clipboard, widgets, the code editor, the Markdown view |
| `src/shared/` | ANSI, versions, tokens, paths, shell quoting, JSON guards, errors, Markdown parsing, highlighting, fuzzy ranking |
| `src/styles/` | the stylesheets and the font, inlined by the build |

Every feature folder has `ui/` (views), `state.ts` (its slice of the state) and `index.ts` (its public API). The other parts are there only when the feature needs them:

| Part | Holds | Features that have it |
| --- | --- | --- |
| `domain/` | pure logic: no DOM, no bridge | all but installed-apps, tools and workspace |
| `service.ts` | the use cases over the ports, in one module | editor, environments, git, master-data, projects, release, workspace |
| `register.ts` | its listeners and providers | editor, environments, git, projects, terminal |
| `types.ts` | types it shares with no one else | all but installed-apps, output and workspace |

The five features without a `service.ts` keep their use cases in modules named after what they do: api-client (`library.ts`, `request.ts`), installed-apps and tools (`actions.ts`), output (`jobs.ts`, `log.ts`) and terminal (`sessions.ts`, `backends.ts`, `lifecycle.ts`, `native.ts` and more). Features with a `service.ts` may split it the same way (`master-data/documents.ts`, `environments/tray.ts`).

## State

All state lives in plain objects owned by the kernel: `S` (the app), `rt(env)` (the runtime of one environment) and `tx(env)` (its terminals). The kernel declares only what it owns (`AppState`, `AppConfig`, `Env`, `EnvRuntime`, `ModalRegistry`, ...) and keeps those interfaces open. Each feature adds its own fields and types by declaration merging, in its `state.ts`:

```ts
import type { ChildProcess } from '../../platform/desktop.js';

declare module '../../app/state.js' {
  type JobState = 'running' | 'done' | 'failed' | 'stopped';
  interface Job {
    readonly id: number;
    state: JobState;
    proc: ChildProcess | null;
  }
  interface EnvRuntime {
    jobs: Job[];
    activeJob: number | null;
  }
}
```

That is an abridged `src/features/output/state.ts`. Everyone, the kernel included, then imports the types from the kernel: `src/app/selectors.ts` has `import type { Job } from './state.js'` and `runningJobs = (env) => rt(env).jobs.filter((j) => j.state === 'running')`.

How the pieces stay visible without the kernel importing a feature:

- `tsc` applies every augmentation in its program, and `tsconfig.json` includes all of `src/`; `tests/tsconfig.json` includes `../src` for the same reason.
- ESLint uses no type information, and Vitest and esbuild erase `declare module` blocks, so neither needs them.
- The boundary check counts an augmentation as an edge from the slice to `app/state`, allows only `app/state` as a target, and outside the kernel only from a module named `state.ts`. The kernel's own action runner declares its types in `app/actions.ts`; the shell's are in `app/shell/state.ts`.

Rules: a property is declared once in the whole program; a field the kernel initialises in `S`, `rt()` or `tx()` is required, a field created later is optional; a new dialog is one line in `ModalRegistry`, from which the `Modal` union and `ModalOf<'name'>` are derived.

## Rendering

The page has no component framework. Views are functions that read the state and return DOM nodes built with `el(tag, attrs, ...children)` from `src/ui/dom.ts`; attributes that are `null`, `undefined` or `false` are skipped, `on*` functions become listeners.

1. Code that changes state calls `schedule()` (`src/app/scheduler.ts`). Many calls in one frame produce one render, on the next animation frame.
2. `render()` (`src/app/shell/render.ts`) shows the gate (loading, install, permission, error) until the app is ready. Then it fills every region from scratch with `fill()`: sidebar (not while a splitter is dragged), header, banners, tabs, the current pane, output, terminal, quick terminal, drawer bar, status bar and right panel.
3. Two things survive a render. `keepFocus()` (`src/ui/focus.ts`) gives the focus and the text selection back to the element with the same `data-fid`. Elements of the pane with a `data-scroll` key get their scroll position back.
4. `fill()` leaves a region alone when its new children are the very nodes it already holds, in the same order. A view that returns the same element on every render therefore keeps it attached, with its focus and scroll; the editor relies on this.
5. Dialogs and menus render on their own (`renderModal`, `renderMenu`), so opening one does not rebuild the page.

### Motion

A render replaces the elements of a region, so two kinds of motion are safe and one is not:

- **State changes of one element** (hover, press, focus) are CSS transitions. The durations and easings are the tokens `--t1`, `--t2`, `--t3`, `--ease` and `--spring` in `src/styles/style.css`; one rule at the end of that file eases every clickable control, fast in and slower out.
- **Entrances** play only when a thing appears. `entering(root, draw)` (`src/ui/dom.ts`) adds the class `enter` to the first child of an overlay root when the root was empty before the draw, so a dialog, a menu or the palette animates on opening and never on a re-render while it is open. `render()` gives `#pane` the same class when the tab or the environment changes.
- **A keyframe animation on an element that a render rebuilds is not safe:** it replays on every render. Put it on an element that survives the render, or behind `entering`.

Everything is switched off under `prefers-reduced-motion` by one rule at the end of the stylesheet.

### Spacing

Two tokens in `:root` of `src/styles/style.css` set every inset of the shell: `--inset` (12px) for the narrow columns and bars (the list of environments, the side panel, the dock terminal header, the status bar) and `--inset-main` (16px) for the main column (the header, the banners, the tabs, the pane, and the header, log and reply row of the output). The block that applies them sits near the end of the stylesheet, after the older rules, so it is the one that decides. Controls in a bar are shorter than the bar, so none touches its top or bottom edge. `tests/e2e/spacing.spec.ts` measures both.

### Resizing

The three separators (`src/app/shell/skeleton.ts`) lay the page out once per frame while they are dragged and apply the last pointer position when the drag ends. A native terminal is placed in the same frame its panel changes size (`watchTerminalSize` calls `nativeFrame()` from the resize observer), and a move that has not been answered yet is replaced by the newest one instead of queued (`place` in `src/features/terminal/native.ts`). An xterm terminal is fitted at most every 50 ms during the drag.

Terminals are not rebuilt: each session keeps the `.xhost` element, and the xterm instance or native view in it, that it got when it was created; a render only puts that element back in its place (`src/features/terminal/ui/terminal.ts`).

## The editor

`src/features/editor/` shows open files as tabs in the Editor section. Its parts:

| Part | Holds |
| --- | --- |
| `domain/` | the tab list (place, close, cycle, labels of tabs that share a name), the language of a file name, the kind and the limits of a file, text helpers, the theme built from the colours of the app, the grammars of JSON with comments and `.env` |
| `types.ts` | `EditorSurface` and `EditorDoc`, the interface every engine implements |
| `engine/monaco.ts` | the Monaco engine: one editor for the app and one model per tab |
| `engine/plain.ts` | the fallback engine: one `<textarea>` per tab |
| `engine/index.ts` | `surface()`, which starts Monaco on the first file opened and falls back to the plain engine |
| `service.ts` | open, select, save, close, the check against the disk, and `editorProbe` for the tests |
| `ui/` | the pane (tab strip, path and Save, the bar of a changed file, the status bar), the viewers (image, Markdown preview, the card of a file that is not loaded) and the dialog that asks before changes are lost |

**Monaco is in the page but does not run at start-up.** The build inlines its bundle compressed, gzip as base64, in `<script type="text/plain" id="monaco-source" data-packed="gzip">`, so the browser neither parses nor runs it while the page loads and the page is 3.1 MB instead of 6 MB. The first time a text file opens, `prepareSurface()` (`engine/index.ts`) awaits `prepareMonaco()` in `engine/monaco.ts`, which inflates the text with `DecompressionStream`, puts it in a real script element that defines `window.__lazyMonaco`, and `monacoSurface()` calls that once; the function returns the Monaco API and the source of its worker. When the text is missing, the browser has no `DecompressionStream`, or anything in that start throws, the surface is the plain one. Measured in Chrome on a direct load, a fresh browser for every load: 51 ms to DOMContentLoaded without Monaco in the page, 56 ms with it packed; the first open then pays about 230 ms once (35 ms to decode, 9 ms to inflate, 33 ms to define the script, 150 ms for Monaco to start).

**The engine sits behind an interface.** The service and the views talk to `EditorSurface` (`open`, `show`, `focus`, `cursor`, `languages`, `run`, `listen`) and to one `EditorDoc` per tab (`text`, `load`, `dirty`, `markSaved`, `language`, `lineEnding`, `indentation`, `dispose`). With Monaco a document is a model created with `createModel(text, language, Uri.file(path))`; the view state of the tab is saved when another tab is shown and restored when it comes back; a document is dirty when `getAlternativeVersionId()` differs from the id at the last load or save, so undoing back to the saved text clears the dot, and every save pushes an undo stop so that undo can land exactly there. Where `window.__lazyMonaco` is missing or throws (jsdom, an unexpected host) the plain engine takes over with the same tabs, save flow and dialogs. The unit tests run on the plain engine; only the Playwright specs run Monaco.

**The pane is one element for the life of the page.** `paneEditor()` returns the same root on every render and refills only its tab strip, header, bar and status bar; the host element of the engine stays in the body of that root. Because `fill()` skips a region whose children did not change, the editor never leaves the document during a render and keeps its focus, its widgets and its scroll. Do not rebuild the root or the host.

**What a tab shows.** `kindOf(path)` decides by extension: `image`, `svg`, `markdown` or `text`. An image is read as base64 into a data URL and never as text, so it starts no engine. Anything else is read as text unless `fs.stat` says it is over 5 MB; a NUL in its first 8,192 characters makes it a card instead of a document. An SVG and a Markdown file are documents with a second view (`tab.view`): the SVG is drawn from the text of its document, saved or not, and Markdown goes through `apiMd()` of `src/ui/markdown.ts`, the renderer the API documentation uses too. It parses GitHub-flavoured Markdown in `src/shared/markdown.ts` and builds every node with `el()` and text nodes: raw HTML stays text, a link is an anchor only when `mdSafeLink` accepts it (http and https) and a click goes to the opener it was given with the default prevented, and a remote image is drawn as a link. The parser and the highlighter stay linear on hostile text: the closers of each emphasis delimiter are found once per inline text and looked up by binary search, a hard break looks only at the end of its line, footnotes stay text, and every highlighting rule ends an unclosed string or comment at the end of its line or of the text instead of failing after a scan. A fenced block is coloured only when it is at most 50,000 characters with no line over 2,000, and while the document has coloured fewer than 200,000; past that it is drawn as plain text. `apiMd` reads no file: the editor passes an image source, `projectImage()` of `md-images.ts`, which resolves a relative path with `imageInProject()` of `domain/md-image.ts` (no scheme, no absolute path, no `..` above the root, image extensions only), checks with `fs.realpath` that the file is still inside the project, and reads it as base64 through the bridge, at most 64 images or 64 MB of image files per tab, the bytes of each reserved after its `fs.stat` and before its read; the preview draws the alt text until the data URLs arrive and then renders again once, when the last image it is reading has arrived, and only the preview of that tab. `ui/viewers.ts` keeps one element per tab for the image, the preview and the card, and returns it again on every render, for the same reason the pane keeps its root: an image is not decoded again and a preview keeps its scroll.

**Keys.** `bindShortcuts()` handles the shortcuts of the app twice: on `document` while the event bubbles, as always, and on the root element while it is captured when the key comes from inside the editor. In the second case it runs the shortcut and stops the event, so Monaco never sees ⌘K (which it would take as the start of a chord), ⌘P, ⌘J, ⌘B, ⌘T, ⌘S, ⌘W or the tab keys. ⌘/ is handled by the Monaco engine on its host element, also while captured, by the character the key types and not by its position, so it works on a layout where "/" needs Shift.

**Other features open files through a provider.** `openFile(env, root, path, { preview })` in `src/app/providers.ts` is set by the editor's `register.ts`; git calls it and never imports the editor. After a save the editor marks the git state of the environment stale, as the old editor did.

## The desktop port

`src/platform/desktop.ts` declares `Desktop`: files, child processes, an optional pty, an optional native terminal, shell, os, window, tray, notifications, permissions, install, global shortcuts and the dock icon. Members only one host has are optional exactly where the page checks for them.

`main()` in `src/app/boot.ts` asks the host for it with `window.claude.use('desktop')` and stores it with `setDesktop()`; code that needs it calls `bridge()`, which throws a named error before that. Adapters:

| Adapter | Where |
| --- | --- |
| Claude artifact host | provided by Claude when the artifact has the desktop capability; terminals use xterm.js over `desktop.pty` |
| Native macOS app | `macos/Sources/LazyVtex/Web/bridge.js` defines `window.claude.use` over WebKit messages to the Swift bridges in `macos/Sources/LazyVtex/Bridge/`; terminals use Ghostty through `desktop.terminal` |
| End-to-end mock | `tests/e2e/support/mock/`, bundled in memory and injected before the page loads |
| Unit test fake | `fakeDesktop()` in `src/platform/fake-desktop.ts` |

`platform/` never imports app state: `wire()` calls `bindHost(S, rt)`, and platform code reads the home folder, the shell environment and the session through `host()` and `runtimeOf()`.

## HTTP

`httpRequest(req)` (`src/platform/http.ts`) runs `curl` through `/bin/sh` with `childProcess.exec`. Guarantees:

- The headers, the login among them, go to curl in a config read from standard input (`-K -`), never as an argument or a file. A body goes in a temporary file that is removed afterwards.
- curl runs with `-q` (no `~/.curlrc`) and `-g` (no URL globbing), and never follows redirects. Only http and https URLs and the standard methods are accepted.
- `vtexRequest(env, req)` adds the environment's token only when `tokenHost(url, account)` allows the host: hosts of the same account and the exact platform list. A request bound to an account is refused, without sending anything, when the environment's login changed since it was prepared.
- Requests need macOS or Linux; on Windows the transport answers with an error.

`setHttpTransport((req, real) => ...)` wraps the transport for tests and for the native self tests; `setHttpTransport(null)` restores curl.

## Composition and seams

`src/main.ts` runs, in this order:

1. `wire()` (`src/app/wiring.ts`): `bindHost(S, rt)`, `onToast(...)`, `setRender(render)`, `setModalRenderer(renderModal)`, `setMenuRenderer(renderMenu)`, `setJobRunner(startJob)`, then `registerFeatures()`: environments, projects, git, terminal, editor. That order is the order the job-end listeners run.
2. `bindGlobalEvents()` (`src/app/boot.ts`): tooltips, resize, click and pointer listeners, then the keyboard shortcuts.
3. `main()`: finds the bridge, sets up the window, checks permissions and boots (sessions, shell environment, the VTEX CLI, timers).

The seams that let features talk without importing each other:

| Seam | Emitted or set by | Used by |
| --- | --- | --- |
| `onJobEnd` / `emitJobEnd` | output, when a job ends and the session is reloaded | environments (refresh workspaces and apps), projects (rescan), git (reset caches) |
| `onStatusChange` / `emitStatusChange` | output and the environment service | environments (`updateTray`) |
| `onEnvRemove` / `emitEnvRemove` | environments, when an environment is removed | terminal (close its sessions), editor (close its tabs) |
| `loadSession` provider | environments | output |
| `openNewEnv` provider | environments | projects |
| `gitInfo`, `branchChip` providers | git | projects, terminal |
| `openFile` provider | editor | git |
| `render`, `renderModal`, `renderMenu`, `startJob` seams | the composition | the kernel |

Events call their listeners synchronously in registration order with no try/catch. Providers throw `No ... is registered` until their owner sets them.

## Build

`scripts/build.ts` (run with tsx) writes one self-contained page:

- esbuild bundles `src/main.ts` into one IIFE (`es2022`, not minified); the source map comments of the inlined xterm files are stripped.
- The xterm.js script and its fit addon are inlined verbatim before the app script, so `Terminal` and `FitAddon` are page globals (`src/features/terminal/xterm-globals.d.ts`).
- `scripts/monaco.ts` bundles the core of `monaco-editor`, its 81 basic languages and its editor worker with esbuild (minified, the icon font as a data URL) and wraps them in one script, kept in the page compressed until the first file opens, that only defines `window.__lazyMonaco` (`src/features/editor/monaco-globals.d.ts`). The result is cached in `node_modules/.cache/lazyvtex/` by Monaco version. Its notice is in [third-party.md](third-party.md).
- The CSS is Monaco's, then xterm's, then `style.css` with the font inlined as base64, `md.css`, `api.css`, `markdown.css` (rendered Markdown, `.apimd`, with the README scale of the editor preview in `.edmd`), `editor.css` and the other stylesheets.
- The build fails if any inlined text contains `</script`.
- It writes `dist/index.html`, or the file named by `LV_OUT`.

The native app loads the file named by `LAZYVTEX_HTML` when it is set, then the `index.html` inside its bundle (`scripts/bundle-app.sh` builds and copies it there), then the first `dist/index.html` it finds up to six folders above its executable, which is how `macos/.build/debug/LazyVtex` finds the build of the repository (`macos/Sources/LazyVtex/Web/WebHost.swift`).

## The test surface

`window.__lazyvtex` is the one debug surface that the end-to-end specs and the native self tests (`macos/Sources/LazyVtex/SelfTest.swift`) use to read state and call into the page. It is installed by `src/app/test-hooks.ts`, which `src/main.ts` imports last, so every build has it. `desktop` and `nsRaf` are live getters.

It has two type declarations on purpose:

| View | File | Purpose |
| --- | --- | --- |
| Page view | `LazyVtexTestHooks` in `src/app/test-hooks.ts` | derived from the object it installs, so every member has the exact type its module exports |
| Test view | `LazyVtex` in `tests/e2e/support/lazyvtex.ts` | what the specs need inside `page.evaluate`: looser on purpose, for example `curEnv()` is never null because every spec has an environment |

The page does not declare `Window.__lazyvtex` (it installs the object with `Object.assign`), so the two views never clash. `tests/e2e/support/lazyvtex.names.ts` fails `npm run typecheck` when a member name exists in only one of them, so a hook cannot be added or removed on one side only. When you add a hook, add it to `hooks` in `src/app/test-hooks.ts` and to `LazyVtex`; when a native self test uses it, update the JavaScript in `SelfTest.swift` too.
