<div align="center">

# LazyVtex

**Your whole VTEX IO day in one window.**

Several VTEX environments at once, folders full of apps, git, pull requests, releases, workspaces, Master Data, an API client and Claude Code terminals, in a native macOS app.

[![LazyVtex on a Mac](media/cover.png)](media/lazyvtex-demo.mp4)

![LazyVtex in motion](media/teaser.gif)

</div>

---

## Why

Working on VTEX IO means juggling `vtex login`, `vtex switch`, `vtex use`, `vtex link`, git, a code editor, the admin, Master Data and the API docs, often for several stores at the same time. One wrong account or workspace and a command lands in the wrong place.

LazyVtex keeps each store in its own environment, with its own login, account, workspace and folder, and puts everything you do with it a click away. The CLI still does the work; you just stop typing the same commands over and over.

## Highlights

<table>
  <tr>
    <td width="50%"><img src="media/screens/01-projects.png" alt="Projects"><br><b>Projects</b>: every app in the folder, with branch, changes, version in code, last release and what is installed in the workspace.</td>
    <td width="50%"><img src="media/screens/42-linking.png" alt="Linking"><br><b>Link in one click</b>: several <code>vtex link</code> side by side, each in its own environment.</td>
  </tr>
  <tr>
    <td><img src="media/screens/40-ws-picker.png" alt="Workspace picker"><br><b>Workspaces</b>: search, favourites, create, reset, promote. Production and live workspaces are marked.</td>
    <td><img src="media/screens/02-worktree-found.png" alt="Worktrees"><br><b>Worktrees</b>: found by themselves, including the ones Claude Code creates. Pick the copy you work on.</td>
  </tr>
  <tr>
    <td><img src="media/screens/06-git.png" alt="Git"><br><b>Git</b>: changes with diff, commit, history, revert, branches, fetch, pull and push.</td>
    <td><img src="media/screens/07-editor.png" alt="Editor"><br><b>Editor</b>: Monaco, the editor of VS Code, with tabs, find and replace, image and Markdown previews.</td>
  </tr>
  <tr>
    <td><img src="media/screens/20-md-entities.png" alt="Master Data entities"><br><b>Master Data</b>: entities with a padlock that tells who can read or write them without a login.</td>
    <td><img src="media/screens/22-md-document.png" alt="Master Data document"><br><b>Documents</b>: search, edit as a form or as JSON. Every write is confirmed first.</td>
  </tr>
  <tr>
    <td><img src="media/screens/30-api-collections.png" alt="API collections"><br><b>API client</b>: collections from VTEX's public OpenAPI documents, ready for the account you are on.</td>
    <td><img src="media/screens/31-api-response.png" alt="API response"><br><b>Responses</b>: status, time, size, body and headers. Copy as cURL never includes the token.</td>
  </tr>
  <tr>
    <td><img src="media/screens/13-editor-terminal.png" alt="Editor and terminal"><br><b>Claude Code terminals</b>: real terminals (Ghostty) in the app or the whole folder, with session history.</td>
    <td><img src="media/screens/10-settings.png" alt="Settings"><br><b>Settings and shortcuts</b>: <kbd>⌘</kbd><kbd>,</kbd> opens the editor preferences and every shortcut.</td>
  </tr>
</table>

<details>
<summary><b>More screenshots</b></summary>

| | |
| --- | --- |
| ![](media/screens/39-projects-start.png) | ![](media/screens/41-ws-switched.png) |
| ![](media/screens/03-copies-menu.png) | ![](media/screens/04-on-worktree.png) |
| ![](media/screens/05-branches.png) | ![](media/screens/08-editor-selected.png) |
| ![](media/screens/09-editor-commented.png) | ![](media/screens/11-settings-larger.png) |
| ![](media/screens/12-markdown.png) | ![](media/screens/21-md-documents.png) |
| ![](media/screens/23-md-schemas.png) | ![](media/screens/24-md-triggers.png) |
| ![](media/screens/30b-api-ready.png) | |

</details>

Every screenshot and the demo use made-up data (`acme`, `danielv`). No real store is shown.

## What it does

- **Environments**: each one has its own VTEX login, account, workspace and folder, so several stores and several `vtex link` run side by side. Group them (a client, its countries, production and QA of each), give a group a folder, and start Claude Code or a shell there.
- **Projects**: every `manifest.json` is an app. See the version in code, the last release and what the workspace has installed; link, link with `--clean`, unlink, install, setup, `vtex ls`. Apps whose vendor is not the logged-in account are marked.
- **Worktrees**: found anywhere, new ones appear by themselves. A branch already checked out in another copy takes you to that copy.
- **Git**: changes, diff, commit only what you pick, discard, history with release tags, revert a commit, branches with stash, fetch, pull, push, file tree and <kbd>⌘</kbd><kbd>P</kbd> to any file of any app.
- **Pull requests**: for GitHub and Bitbucket Cloud. The Git tab shows the pull request of the branch you are on, with its state, review and checks. Create one from a dialog with a Markdown description editor (Write and Preview, a toolbar for headings, bold, lists, links and code), the target branch picked from a filterable list, and draft.
- **Editor**: Monaco with preview tabs, dirty marks, per-tab undo and scroll, <kbd>⌘</kbd><kbd>/</kbd> comments on any keyboard, 81 languages plus JSONC and `.env`, image viewer, an SVG preview, a Markdown preview (<kbd>⇧</kbd><kbd>⌘</kbd><kbd>V</kbd>) with tables, task lists, highlighted code and the images of the project, and a warning when a file changed on disk.
- **Release**: a checklist before releasing (uncommitted changes, branch not pushed, behind the remote, CHANGELOG), every release type with the resulting version, publish, and **deploy only by hand**, behind a confirmation, with undo.
- **Workspaces and installed apps**: use, create, reset, delete and promote; install, update, uninstall and unlink apps.
- **Master Data**: entities, documents, schemas with a visual and a JSON editor, triggers and indices. Documents are a spreadsheet-style grid: select a range and copy it straight into Excel or Google Sheets. Reads use GET; every change shows method, path and account and waits for you.
- **API client**: VTEX's public OpenAPI collections, Query / Headers / Body / Docs tabs, history of the last 50 requests.
- **Terminals**: Claude Code or a shell, resume past conversations, paste images into the prompt, a floating quick terminal (<kbd>⌘</kbd><kbd>T</kbd>), and a notification when Claude needs you. In the native app they take the font, theme and colours of your own Ghostty configuration.
- **Agents**: every Claude Code session of every environment in one tab, as cards (model, status, running time, tokens) or as a live graph of its sub-agents and the tools they call. It only reads the transcripts Claude Code already keeps.
- **Output**: every command the app runs gets its own tab, with colours, exit code, time and a reply row for prompts.
- **Tools**: dependencies, edition, A/B testing, logs, CLI plugins and the VTEX CLI itself.
- **Keyboard and mouse**: <kbd>⌘</kbd><kbd>K</kbd> runs almost anything, yet every action is also one click away.

## Safety first

- `vtex deploy` runs only from its own button, after a confirmation. It is not in <kbd>⌘</kbd><kbd>K</kbd>, menus or chains.
- Claude Code is not allowed to run `vtex deploy`. What you type yourself is never blocked.
- Every action with fields or a risk shows the exact command and the folder where it runs before anything happens.
- The login token never appears in a process argument and is only sent over https to hosts of the same account and VTEX's own platform hosts.
- A confirmed write is dropped if the environment's login changed before it was sent.
- A pull request is never created before a confirmation that shows the host, the repository and both branches.
- GitHub works through your own `gh` CLI, and its token is never read. A Bitbucket API token is kept in the macOS Keychain, the page can never read it back, and it is only sent to `https://api.bitbucket.org/`.
- A Markdown file is drawn as nodes, never as HTML: raw HTML in it stays text, and opening a preview makes no network request.

## How it runs

The UI is a single HTML page (`dist/index.html`) written in strict TypeScript. It runs in two hosts:

- **Native macOS app** (`macos/`): Swift, a `WKWebView`, and every terminal rendered by [Ghostty](https://github.com/ghostty-org/ghostty)'s engine on the GPU.
- **Claude artifact**: with the desktop capability, using xterm.js for terminals.

A small bridge gives the page the same API in both, so it never needs to know where it runs.

## Build

Requirements: Node.js (see `.nvmrc`), git, and for the native app macOS with Xcode, Zig and the Metal toolchain.

```sh
npm ci
npm run build    # writes dist/index.html
npm run check    # typecheck, lint, format, build, unit, smoke and end-to-end tests
```

Native app:

```sh
brew install zig
xcodebuild -downloadComponent MetalToolchain
git submodule update --init            # ThirdParty/ghostty, pinned to v1.4.0
scripts/bundle-app.sh                  # builds build/LazyVtex.app
open build/LazyVtex.app
```

Everything the app keeps lives in `~/.lazyvtex/`: the environments, the isolated VTEX session of each one and the layout.

## Project layout

```
src/
  app/          kernel and composition: state, scheduler, events, shell, shortcuts
  features/     one folder per feature: agents, api-client, editor, environments, git,
                installed-apps, master-data, output, projects, pull-requests, release,
                terminal, tools, workspace
  platform/     the desktop port, its fake for tests, files, processes, HTTP over curl
  ui/           UI kit with no feature knowledge
  shared/       pure utilities: ANSI, versions, paths, shell quoting, markdown
  styles/       CSS and the Plus Jakarta Sans font
tests/          Playwright end-to-end specs with a mock desktop, and a jsdom smoke test
scripts/        build, Monaco bundle, layer and no-comment checks, Ghostty and app bundling
macos/          the Swift app: Ghostty terminals, the bridge, the web view host
docs/           architecture, known issues, third-party notices
```

Read next: [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/architecture.md](docs/architecture.md).

## Credits

Terminals by [Ghostty](https://github.com/ghostty-org/ghostty) (MIT, see `macos/Resources/LICENSE-ghostty`). Code editor by [Monaco](https://github.com/microsoft/monaco-editor) (MIT). Other notices in [docs/third-party.md](docs/third-party.md).

Built by Daniel Velasco.

## License

[MIT](LICENSE)
