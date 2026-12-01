# Contributing to LazyVtex

This guide gets you from a fresh clone to a reviewed pull request. Read the rules of the house before your first change: the lint enforces most of them, and the rest come up in review.

## Quick path

1. `npm ci`
2. `npm run check` once, to see everything green before you change anything.
3. Make your change with `npm run test:unit` (seconds) and `npm run dev` (rebuilds the page) running as you go.
4. `npm run check` again, then open a pull request and fill in its checklist.

## Setup

| You need | For | How |
| --- | --- | --- |
| Node.js and npm | everything | the range in `engines` of `package.json`; `.nvmrc` pins 26 (`nvm use`) |
| git | the app and one unit test | any recent git |
| A Chromium | end-to-end tests | `npx playwright install chromium`, or set `CHROME_PATH` to an installed Chrome |
| macOS, Xcode, Zig, Metal toolchain | the native app only | see "Native app" in the [README](README.md#native-app) |

No test needs macOS: `npm run check` runs on Linux too. The Swift app needs a Mac.

## The daily loop

| Command | What it does |
| --- | --- |
| `npm run build` | bundles `src/main.ts` into `dist/index.html` (`LV_OUT=<file>` writes elsewhere) |
| `npm run dev` | rebuilds `dist/index.html` on every change under `src/`; reload the page or the app yourself |
| `npm run test:unit` | Vitest `unit` and `dom` projects: every `*.test.ts` and `*.dom.test.ts` under `src/` and `scripts/` |
| `npm run test:smoke` | Vitest `smoke` project: the built page in jsdom with a fake desktop (build first) |
| `npm run test:e2e` | Playwright specs against the built page (build first; `LV_HTML=<file>` for another build) |
| `npm run typecheck` | `tsc` for `src` and `scripts`, then for `tests` |
| `npm run lint` | ESLint, the no-comments check and the boundary check |
| `npm run format` / `npm run format:check` | Prettier (print width 120, single quotes); Markdown is not formatted |
| `npm test` | build, unit, smoke and end-to-end tests |
| `npm run check` | typecheck, lint, format check and `npm test`: run it before every push |

Run one thing at a time:

```sh
npx vitest run src/shared/semver.test.ts          # one file
npx vitest run -t "orders versions"               # tests whose name matches
npx playwright test tests/e2e/md.spec.ts          # one spec
npx playwright test tests/e2e/md.spec.ts -g "Master Data"   # one test of a spec
npx tsx scripts/check-boundaries.ts               # only the boundary check
```

A bare Playwright filter such as `npx playwright test worktrees` matches the absolute path of every spec, so in a folder whose path contains that word it selects them all; pass the spec path instead.

## Rules of the house

| Rule | Why, and what enforces it |
| --- | --- |
| TypeScript strict, ES modules, no JavaScript in `src/` | `tsconfig.json` (`strict`, `noUncheckedIndexedAccess` in `src` and `scripts`); the boundary check reports any `.js`, `.mjs` or `.cjs` file under `src/` |
| No `any`, no enums | use `unknown` and narrow it with a type predicate (`isRecord` in `src/shared/json.ts` is the usual start); use string unions |
| No non-null assertion (`!`) in `src/` | ESLint error; check the value, or use `required()` in `src/app/shell/required.ts` for elements the shell always has |
| Casts only at trust boundaries | parsed JSON, HTTP answers and DOM lookups the code knows exist; prefer a type predicate everywhere else |
| Explicit types on exported functions, `import type` for types | ESLint errors in `src/` |
| No comments at all: no `//`, no `/* */`, no JSDoc, no `@ts-ignore`, no `eslint-disable`, none in CSS or YAML | names and small functions say what the code does; history and reasons live in commits and pull requests. `scripts/check-no-comments.ts` fails the lint. Configure tools in their config files, never inline |
| UI copy and every technical artifact in English | labels, messages, tests, docs and commit messages |
| The mouse always works | every action has a control you can click; keyboard shortcuts are extras on top |
| No vim-style keys | no `h j k l` navigation or modal editing |
| Conventional commits, no attribution | `feat(git): ...`, `fix(release): ...`; never add `Co-Authored-By`, "generated with" or any AI attribution line |
| Behaviour changes need a test | a new rule gets a test that fails without it; a bug fix gets the test that reproduces the bug |
| Layers point one way | `shared` ← `platform` ← `ui` ← `features` ← `app`; see [docs/architecture.md](docs/architecture.md). `scripts/check-boundaries.ts` fails on a wrong import or any import cycle |
| No new runtime dependency in the page without a reason | the page ships as one file; say in the pull request why a dependency is worth its size |
| Security rules stay as they are | see [Security rules](#security-rules) below |

## How to add a feature

Say the feature is "notes". `src/features/release/` is a small one to copy from. Every feature has `ui/`, `state.ts` and `index.ts`; `domain/`, `service.ts`, `register.ts` and `types.ts` are there when the feature needs them (see [docs/architecture.md](docs/architecture.md#what-each-folder-owns)). The steps go in this order so that `npm run typecheck` and `npm run lint` pass after each one, and you can commit at any step.

1. **Folder.** Create `src/features/notes/`. Name it after what the user does.
2. **State in `state.ts`.** Declare the feature's slice by declaration merging into the kernel's state, before any code reads it. Nothing imports this file; the compiler sees it because `tsconfig.json` includes all of `src/`:

   ```ts
   export {};
   declare module '../../app/state.js' {
     interface Note {
       readonly id: string;
       text: string;
     }
     interface EnvRuntime {
       notes?: Note[];
     }
   }
   ```

   Fields created later are optional; a field the kernel initialises in `S`, `rt()` or `tx()` must be added there too. Every property is declared once in the whole program. A dialog's `ModalRegistry` entry waits for step 8.

3. **Pure logic in `domain/`.** Parsers, validators and formatters with no DOM and no bridge, each with a `*.test.ts` next to it (`src/features/release/domain/changelog.ts` and its test).
4. **Use cases in `service.ts`.** Read and change state (`S`, `rt(env)` from `src/app/state.ts`), talk to the desktop through `src/platform/` (`bridge()`, `spawnVtex`, `httpRequest`, `vtexRequest`) and call `schedule()` after a change so the next frame renders it.
5. **Views in `ui/`.** Functions that return `el()` trees from the current state and call the service on events. Test them in `*.dom.test.ts`.
6. **Public API in `index.ts`.** Re-export only what other code needs. Other features and the shell import `features/notes/index.js`, never a deeper file.
7. **Registration in `register.ts`,** only when the feature listens to an event or provides a function to others (see the next section). Export `registerNotes` from `index.ts` and call it from `registerFeatures()` in `src/app/wiring.ts`.
8. **Put it on screen.** A tab is one entry in `tabList` and one in `paneView` (`src/app/shell/tabs.ts`); the row of tabs drops its labels by container width (`@container tabs` in `src/styles/style.css`), so move those widths by the width of the tab you add and check `tests/e2e/spacing.spec.ts`; palette commands go in `src/app/shell/palette.ts` (`add(label, hint, run)`, or `fromAct(action)` for an action built with `act()` from `src/app/actions.ts`). A dialog is one change in four places, because `modalView` in `src/app/shell/modals.ts` must have a `case` for every `ModalRegistry` entry and the compiler fails until it does: the entry in `state.ts` (`interface ModalRegistry { note: { readonly id: string } }`), its view in `ui/` (`noteModal(m: ModalOf<'note'>)`), its export from `index.ts` and its `case 'note'` in `modalView`. Open it with `openModal({ type: 'note', id })`.
9. **Check.** `npm run check`. If the boundary check complains, the import points the wrong way: use an event or a provider instead of importing up or sideways.

## How to add a kernel seam

Features must not import each other in a cycle, and the kernel never imports a feature. When a dependency would point the wrong way, invert it with a seam owned by the kernel:

| Seam | File | Use it when | Shape |
| --- | --- | --- | --- |
| Event | `src/app/events.ts` | something happened and other features may react (a job ended, an environment was removed, the status changed) | `onX(listener)` and `emitX(...)`; listeners run synchronously in registration order, with no try/catch |
| Provider | `src/app/providers.ts` | a feature needs a function another feature owns (load a session, open a dialog, a git glance, open a file in the editor) | `export let x` that throws `No ... is registered` until `setX(fn)` is called by the owner |
| Renderer | `src/app/scheduler.ts`, `src/app/modal.ts`, `src/app/menu.ts`, `src/app/actions.ts` | the kernel must call something the shell owns | `setRender`, `setModalRenderer`, `setMenuRenderer`, `setJobRunner` |

Steps for a new provider: add its type, the `export let` that throws and its `setX` to `src/app/providers.ts`; call `setX` from the owner's `register.ts`; pin both in `src/app/providers.dom.test.ts` and the real wiring in `src/app/wiring.dom.test.ts`. `openFile`, which lets git open a file in the editor, is the latest one.

Steps for a new event: add the listener type, the array, `onX` and `emitX` to `src/app/events.ts`; emit it where the fact happens; register the listeners in each feature's `register.ts`. The order of `registerFeatures()` (environments, projects, git, terminal, editor) is the order listeners run, so keep it deliberate. Pin the order and the arguments in `src/app/events.test.ts` and the real wiring in `src/app/wiring.dom.test.ts`; providers are tested in `src/app/providers.dom.test.ts`.

## Testing guide

| Kind | Where | Runs in | Put here |
| --- | --- | --- | --- |
| Unit | `*.test.ts` next to the code in `src/` or `scripts/` | Vitest `unit` (Node) | pure logic: `domain/`, `shared/`, parsers, the build checks |
| DOM | `*.dom.test.ts` next to the code | Vitest `dom` (jsdom) | views, services and the shell, with a fake desktop |
| Smoke | `tests/smoke/smoke.test.ts` | Vitest `smoke` (Node with jsdom) | the built page starts against a fake desktop, runs the main flows, spawns the right commands and updates the tray |
| End to end | `tests/e2e/*.spec.ts` | Playwright, Chromium | whole flows in the built page against the mock desktop bridge |

**The fake desktop.** `fakeDesktop(parts)` in `src/platform/fake-desktop.ts` returns a complete typed `Desktop` whose every member rejects or throws with a clear message, except the parts you pass. Install it with `setDesktop()` from `src/platform/desktop.ts`. `src/app/shell/fake-state.ts` resets the state between tests (`resetState`, `fakeEnv`, `fakeProject`, `logIn`).

```ts
const bridge = fakeDesktop({
  os: {
    homedir: () => Promise.resolve('/Users/me'),
    tmpdir: () => Promise.resolve('/tmp'),
    platform: () => Promise.resolve('darwin'),
  },
});
setDesktop(bridge);
```

**The end-to-end fixtures.** `tests/e2e/support/fixtures.ts` exports `test` and `expect`. `openApp(options)` opens the page in a new context with the mock bridge (`tests/e2e/support/mock/`: a fake file system, vtex and git processes, curl and the Master Data API, ptys and native terminals) and waits until it is ready; `app` is the page of a one-page spec, configured with `test.use({ appOptions })`; `errors` collects page errors and every spec ends by asserting it is empty. `tests/e2e/support/helpers.ts` has `shot`, `until`, `requests` and `confirmDialog`. Specs read and drive the app through `window.__lazyvtex` (see [docs/architecture.md](docs/architecture.md#the-test-surface)).

**When a spec fails.** Playwright keeps the trace and a screenshot of every failed test under `test-results/<test>/`. Open the trace with `npx playwright show-trace test-results/<test>/trace.zip` to step through every action, the DOM and the console. `npx playwright show-report playwright-report` opens the HTML report. Locally, `npx playwright test tests/e2e/md.spec.ts --headed` shows the browser.

## Security rules

These protect the user's VTEX login. Never weaken them; a change that touches one needs its tests to stay green and a reviewer who reads it.

| Rule | Where | Pinned by |
| --- | --- | --- |
| The token reaches curl only in the config curl reads from stdin (`-K -`), never as an argument or a file | `HTTP_SCRIPT`, `httpEnv` in `src/platform/http.ts` | `src/platform/http.test.ts`: "sends the headers to curl on stdin, never as an argument", "runs under /bin/sh with -q -g first and keeps the token out of argv" |
| curl runs with `-q -g` and never follows redirects | `HTTP_SCRIPT` | the same test |
| The login goes only to hosts of its own account and to the exact platform list | `tokenHost` in `src/platform/http.ts` | `src/platform/http.test.ts` (`tokenHost`); `tests/e2e/api.spec.ts`, "a new request by hand, and another host never gets the token" |
| Every request that is not GET or HEAD waits for a confirmation that shows the method, the path and the account | `src/features/master-data/service.ts`, `src/features/api-client/request.ts` | `src/features/master-data/service.dom.test.ts` (`mdConfirm`); `tests/e2e/api.spec.ts`, "a POST waits for the confirmation"; `tests/e2e/md.spec.ts` |
| A confirmed write is bound to the account shown and dropped if the login changed | `vtexRequest` in `src/platform/http.ts` | `src/features/master-data/service.dom.test.ts`, "drops a confirmed write when the login changed while confirming"; `tests/e2e/api.spec.ts`, "a write confirmed for one account is dropped when the login changes" |
| GitHub downloads never carry the token | `src/features/api-client/library.ts` uses `httpRequest`, never `vtexRequest` | `tests/e2e/api.spec.ts`, "GitHub never gets the VTEX token" |
| "Copy as cURL" never contains the token | `src/features/api-client/domain/curl.ts` | `src/features/api-client/request.test.ts`, "never contains the token"; `src/features/api-client/domain/curl.test.ts`; `tests/e2e/api.spec.ts` |
| `vtex deploy` runs only from its button after a confirmation; Claude Code may not run it | `src/features/release/`, `claudeCommand` and `PRELOAD` in `src/features/terminal/domain/claude.ts` | `src/features/terminal/domain/claude.test.ts`, "always keeps vtex deploy away from the agent" and `PRELOAD`; `tests/smoke/smoke.test.ts` ("cancel does not deploy", "palette has no deploy") |
| Only allow-listed look options of the user's own Ghostty files and themes reach the terminal engine; a value with a control character is dropped; a theme name with `/`, `\` or `..` is refused and a theme file is only taken from its folders; the app's own lines are written last | `GhosttyLookRules` and `GhosttyUserLook` in `macos/Sources/LazyVtex/Ghostty/GhosttyUserLook.swift`, `TerminalTheme.configText` in `GhosttyConfig.swift` | `--selftest ghosttylook` |
| LazyVtex never reads the token of the `gh` CLI: `gh auth token` is never run and no token is passed to anything | `src/features/pull-requests/domain/github.ts`, `service.ts` | `src/features/pull-requests/pull-requests.dom.test.ts`, "asks gh who is signed in… never for the token" |
| A saved credential goes only to its bound host (`https://api.bitbucket.org/`), only in the configuration curl reads on standard input, never follows a redirect, and nothing returns it to the page | `SecretRules` and `SecretsBridge` in `macos/Sources/LazyVtex/Bridge/` | `--selftest secrets` |
| The Bitbucket token is never kept in page state, a log, a toast or an error, and a credential Bitbucket refuses is not saved | `src/features/pull-requests/service.ts`, `ui/accounts.ts` | `pull-requests.dom.test.ts`, "checks the credential… keeps the token nowhere in the page" and "does not save a credential Bitbucket refuses" |
| A Bitbucket request goes only through `secrets.request`, and the page never adds a header the native app sets or refuses | `src/features/pull-requests/domain/bitbucket.ts`, `service.ts` | `pull-requests.dom.test.ts`, "asks the native app… never adds the credential itself"; `domain/bitbucket.test.ts`, "never gets a header the native app sets or refuses" |
| A pull request is never created before its confirmation, and what is sent is what the confirmation showed | `src/features/pull-requests/service.ts`, `ui/create.ts` | `pull-requests.dom.test.ts`, "never starts a request that was not confirmed"; `tests/e2e/pull-requests.spec.ts` |

## What tests may never do

- Read the real home folder or `~/.vtex`: use `fakeDesktop`, the mock file system of the end-to-end tests, or `LAZYVTEX_FAKE_HOME=$(mktemp -d)` for the native self tests.
- Contact a VTEX host or GitHub: unit tests replace the transport, the mock bridge answers curl (`window.__httpRoutes`), and nothing else goes out.
- Use a real token: build one in the test (`'x.' + base64url(JSON.stringify({ exp })) + '.y'`).
- Leave files behind: write under `os.tmpdir()` with `mkdtemp` and remove the folder after the test.
- Run `--selftest masterdata` or `--selftest api` automatically: they use a real login and are for a person to run by hand.

## Pull requests

Keep a pull request to one change you can explain in a sentence, with its tests and docs. Fill in the checklist of `.github/pull_request_template.md`; `npm run check` must be green.
