import AppKit

@MainActor
final class SelfTest: NSObject, NSApplicationDelegate, TerminalSurfaceDelegate {
    private let mode: String
    private let arguments: [String]
    private var window: NSWindow?
    private var terminal: TerminalSurfaceView?
    private var report: [String: Any] = [:]
    private var exitCode: Int?

    init(mode: String, arguments: [String]) {
        self.mode = mode
        self.arguments = arguments
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        DispatchQueue.main.asyncAfter(deadline: .now() + (["look", "masterdata", "api"].contains(self.mode) ? 150 : 30)) {
            guard let h = self.host else { return self.finish(false, "timed out") }
            h.webView.evaluateJavaScript("String(window.__p)") { v, _ in
                self.report["lastStep"] = v as? String ?? "?"
                self.finish(false, "timed out")
            }
        }
        switch mode {
        case "surface": surface()
        case "bridge": bridge()
        case "snapshot": snapshot()
        case "terminal": Task { await self.terminal() }
        case "look": Task { await self.look() }
        case "header": Task { await self.header() }
        case "editor": Task { await self.editor() }
        case "ghosttylook": Task { await self.ghosttyLook() }
        case "secrets": Task { await self.secrets() }
        case "masterdata": Task { await self.masterData() }
        case "api": Task { await self.apiClient() }
        default: finish(false, "unknown selftest mode \(mode)")
        }
    }

    private func header() async {
        guard let home = ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], !home.isEmpty else {
            return finish(false, "set LAZYVTEX_FAKE_HOME so the test never reads your real VTEX sessions")
        }
        let h = makeHost(home: home)
        h.load()
        guard await waitFor(h, "window.__lazyvtex && window.__lazyvtex.S.phase === 'ready'", seconds: 15) else { return finish(false, "the page never got ready") }
        try? await Task.sleep(nanoseconds: 600_000_000)
        let web = h.webView
        guard let win = web.window else { return finish(false, "no window") }
        report["dragHeight"] = Double(web.dragHeight)
        report["noDrag"] = web.noDrag.count
        let probe = """
        const sel = 'button, a[href], input, select, [role="button"], [role="tab"]';
        const btns = [...document.querySelectorAll(sel)].map((n) => ({ n, r: n.getBoundingClientRect() })).filter((b) => b.r.width && b.r.top < 28 && b.r.bottom > 0);
        const points = btns.map((b) => ({ x: b.r.left + b.r.width / 2, y: Math.max(2, Math.min(26, b.r.top + b.r.height / 2)), label: (b.n.getAttribute('aria-label') || b.n.textContent || '').trim().slice(0, 24) }));
        let empty = null;
        for (let x = 4; x < innerWidth && !empty; x += 6) { const e = document.elementFromPoint(x, 8); if (e && !e.closest(sel + ', a, label, [tabindex]')) empty = { x, y: 8 }; }
        return { points, empty };
        """
        guard let r = try? await js(h, probe) as? [String: Any], let points = r["points"] as? [[String: Any]], !points.isEmpty else { return finish(false, "no header buttons found in the drag strip") }
        func event(_ x: Double, _ y: Double) -> NSEvent? {
            let local = CGPoint(x: x, y: web.isFlipped ? y : web.bounds.height - y)
            let inWindow = web.convert(local, to: nil)
            return NSEvent.mouseEvent(with: .leftMouseDown, location: inWindow, modifierFlags: [], timestamp: 0, windowNumber: win.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)
        }
        var blocked: [String] = []
        for pt in points {
            guard let x = pt["x"] as? Double, let y = pt["y"] as? Double, let e = event(x, y) else { continue }
            if web.isDragArea(e) { blocked.append(pt["label"] as? String ?? "?") }
        }
        report["buttons"] = points.count
        report["blocked"] = blocked
        var emptyDrags = false
        if let em = r["empty"] as? [String: Any], let x = em["x"] as? Double, let y = em["y"] as? Double, let e = event(x, y) { emptyDrags = web.isDragArea(e); report["emptyAt"] = [x, y] }
        report["emptyDrags"] = emptyDrags
        finish(web.dragHeight > 0 && blocked.isEmpty && emptyDrags, "header buttons take clicks, empty header space drags the window")
    }

    private func editor() async {
        guard let home = ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], !home.isEmpty else {
            return finish(false, "set LAZYVTEX_FAKE_HOME so the test never reads your real VTEX sessions")
        }
        let dir = home + "/editor-selftest"
        let source = "const a = 1;\n"
        do {
            try FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
            try source.write(toFile: dir + "/a.ts", atomically: true, encoding: .utf8)
        } catch { return finish(false, "could not write the test file") }
        MainMenu.install()
        let h = makeHost(home: home)
        h.load()
        guard await waitFor(h, "window.__lazyvtex && window.__lazyvtex.S.phase === 'ready'", seconds: 15) else { return finish(false, "the page never got ready") }
        guard let win = h.webView.window else { return finish(false, "no window") }
        win.styleMask.insert(.closable)
        var checks: [String: Bool] = [:]
        func fail(_ m: String) { report["checks"] = checks; finish(false, m) }
        let text = "window.__lazyvtex.editor.text(window.__lazyvtex.curEnv())"
        _ = try? await js(h, "window.__warns = []; const w = console.warn; console.warn = (...a) => { window.__warns.push(a.map(String).join(' ')); w.apply(console, a); }; window.__lazyvtex.openEditor(window.__lazyvtex.curEnv(), \(jsString(dir)), 'a.ts');")
        checks["opens"] = await waitFor(h, "\(text) === \(jsString(source))")
        guard checks["opens"] == true else { return fail("the file never opened in the editor") }
        checks["monaco"] = (try? await js(h, "return window.__lazyvtex.editor.surface()") as? String) == "monaco"
        guard checks["monaco"] == true else { return fail("the editor did not start Monaco") }
        _ = try? await js(h, "window.__lazyvtex.editor.run('editor.action.commentLine')")
        checks["commentAction"] = await waitFor(h, "\(text) === '// const a = 1;\\n'")
        try? await Task.sleep(nanoseconds: 1_500_000_000)
        let warns = (try? await js(h, "return window.__warns") as? [String]) ?? ["?"]
        report["warnings"] = warns
        checks["worker"] = !warns.contains { $0.lowercased().contains("worker") }
        win.makeFirstResponder(h.webView)
        _ = try? await js(h, "const n = document.querySelector('.monaco-editor .native-edit-context, .monaco-editor textarea'); if (n) n.focus(); return !!n")
        func key(_ chars: String, _ code: UInt16, _ flags: NSEvent.ModifierFlags) {
            for type in [NSEvent.EventType.keyDown, .keyUp] {
                if let e = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: win.windowNumber, context: nil, characters: chars, charactersIgnoringModifiers: chars, isARepeat: false, keyCode: code) { NSApp.sendEvent(e) }
            }
        }
        key("/", 44, .command)
        checks["commentKey"] = await waitFor(h, "\(text) === \(jsString(source))", seconds: 4)
        key("/", 26, [.command, .shift])
        checks["commentKeyShifted"] = await waitFor(h, "\(text) === '// const a = 1;\\n'", seconds: 4)
        key(",", 43, .command)
        checks["settingsKey"] = await waitFor(h, "!!document.querySelector('#over .dialog[aria-label=\"Settings\"]')", seconds: 4)
        key(",", 43, .command)
        checks["settingsKeyCloses"] = await waitFor(h, "!document.querySelector('#over .dialog')", seconds: 4)
        if let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: .command, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: win.windowNumber, context: nil, characters: "w", charactersIgnoringModifiers: "w", isARepeat: false, keyCode: 13) {
            checks["closeKeyGoesToThePageFirst"] = win.performKeyEquivalent(with: e)
        }
        checks["closeKey"] = await waitFor(h, "!!document.querySelector('#over .dialog') || window.__lazyvtex.editor.tabs(window.__lazyvtex.curEnv()).length === 0", seconds: 4)
        try? await Task.sleep(nanoseconds: 500_000_000)
        checks["windowStays"] = win.isVisible
        report["checks"] = checks
        finish(!checks.values.contains(false), "Monaco opens a file, its worker starts, and the comment, settings and close keys reach the page before the menus")
    }

    private func shot(_ h: WebHost, _ path: String) async -> Bool {
        await withCheckedContinuation { done in
            h.webView.takeSnapshot(with: nil) { image, _ in
                guard let image, let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else { return done.resume(returning: false) }
                done.resume(returning: (try? png.write(to: URL(fileURLWithPath: path))) != nil)
            }
        }
    }

    private func masterData() async {
        guard let home = ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], !home.isEmpty else {
            return finish(false, "set LAZYVTEX_FAKE_HOME to a folder with the VTEX session to read")
        }
        let h = makeHost(home: home)
        h.load()
        var checks: [String: Any] = [:]
        func fail(_ m: String) { report["checks"] = checks; finish(false, m) }
        guard await waitFor(h, "window.__lazyvtex && window.__lazyvtex.S.phase === 'ready' && window.__lazyvtex.S.baseEnv", seconds: 15) else { return fail("the page never got ready") }
        let wanted = value(after: "--entity") ?? ""
        let out = value(after: "--out")
        do {
            _ = try await js(h, "window.__seen = []; const { S, render, setHttpTransport } = window.__lazyvtex; setHttpTransport((req, real) => { const m = String(req.method || 'GET').toUpperCase(); window.__seen.push(m + ' ' + req.url.replace(/\\?.*$/, '')); if (m !== 'GET') return Promise.resolve({ ok: false, status: 0, headers: {}, body: '', time: 0, error: 'this check only reads' }); return real(req); }); S.tab = 'masterdata'; render(); return true")
            guard await waitFor(h, "(() => { const { curEnv, mdState } = window.__lazyvtex; return mdState(curEnv()).ents || mdState(curEnv()).err; })()", seconds: 30) else { return fail("the entities never arrived") }
            let ents = try await js(h, "const { curEnv, mdState } = window.__lazyvtex; const md = mdState(curEnv()); return { account: md.account, error: md.err, count: md.ents ? md.ents.length : 0, v2: md.ents ? md.ents.filter((x) => !x.name).length : 0 }") as? [String: Any] ?? [:]
            checks["entities"] = ents
            guard (ents["count"] as? Int ?? 0) > 0 else { return fail("no entities: \(ents["error"] ?? "")") }
            let pick = try await js(h, "const { curEnv, mdState, render } = window.__lazyvtex; const md = mdState(curEnv()), want = \(jsString(wanted)); const e = md.ents.find((x) => x.acronym === want) || md.ents[0]; md.sel = e.acronym; render(); return e.acronym") as? String ?? ""
            guard await waitFor(h, "(() => { const { curEnv, mdEnt, mdState, render } = window.__lazyvtex; render(); const es = mdEnt(mdState(curEnv()), mdState(curEnv()).sel); return (es.schemas || es.err) && (es.res || es.err); })()", seconds: 30) else { return fail("schemas or documents never arrived for \(pick)") }
            _ = try await js(h, "const { render } = window.__lazyvtex; render(); return true")
            try await Task.sleep(nanoseconds: 400_000_000)
            if let out { checks["shotDocuments"] = await shot(h, out + "-documents.png") }
            for view in ["schemas", "triggers", "indices"] {
                _ = try await js(h, "const { curEnv, mdState, render } = window.__lazyvtex; mdState(curEnv()).view = '\(view)'; render(); return true")
                if view == "indices" { _ = await waitFor(h, "(() => { const { curEnv, mdEnt, mdState, render } = window.__lazyvtex; render(); const es = mdEnt(mdState(curEnv()), mdState(curEnv()).sel); return es.idx || es.idxErr; })()", seconds: 30) }
                _ = try await js(h, "const { render } = window.__lazyvtex; render(); return true")
                try await Task.sleep(nanoseconds: 400_000_000)
                if let out { checks["shot" + view.capitalized] = await shot(h, out + "-" + view + ".png") }
            }
            let got = try await js(h, "const { MD, curEnv, mdEnt, mdSchema, mdState } = window.__lazyvtex; const md = mdState(curEnv()), es = mdEnt(md, md.sel), sc = mdSchema(es); return { entity: md.sel, schemas: es.schemas ? es.schemas.map((x) => x.name) : null, schemaError: es.err, properties: sc ? MD.schemaStats(sc.schema).props : 0, triggers: sc ? MD.schemaStats(sc.schema).triggers : 0, rows: es.res ? es.res.rows.length : 0, total: es.res ? es.res.total : null, searchError: es.res ? es.res.err || null : null, indices: es.idx ? es.idx.length : null, indexError: es.idxErr, requests: window.__seen, pageText: document.querySelector('#pane .mdmain').innerText.length }") as? [String: Any] ?? [:]
            checks["read"] = got
            let seen = got["requests"] as? [String] ?? []
            let onlyReads = !seen.isEmpty && seen.allSatisfy { $0.hasPrefix("GET ") }
            checks["onlyReads"] = onlyReads
            report["checks"] = checks
            let ok = onlyReads && got["schemas"] is [Any] && (got["searchError"] is NSNull || got["searchError"] == nil) && got["indices"] is Int
            finish(ok, "Master Data read from the real account, with GET requests only")
        } catch {
            fail("page script failed: \(error)")
        }
    }

    private func apiClient() async {
        guard let home = ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], !home.isEmpty else {
            return finish(false, "set LAZYVTEX_FAKE_HOME to a folder with the VTEX session to read")
        }
        let h = makeHost(home: home)
        h.load()
        var checks: [String: Any] = [:]
        func fail(_ m: String) { report["checks"] = checks; finish(false, m) }
        guard await waitFor(h, "window.__lazyvtex && window.__lazyvtex.S.phase === 'ready' && window.__lazyvtex.S.baseEnv", seconds: 15) else { return fail("the page never got ready") }
        let entity = value(after: "--entity") ?? "CL"
        let big = value(after: "--spec") ?? "VTEX - Checkout API.json"
        do {
            _ = try await js(h, "window.__seen = []; const { S, render, setHttpTransport } = window.__lazyvtex; setHttpTransport((req, real) => { const m = String(req.method || 'GET').toUpperCase(), auth = Object.keys(req.headers || {}).some((k) => k.toLowerCase() === 'vtexidclientautcookie'); window.__seen.push(m + ' ' + new URL(req.url).host + (auth ? ' +login' : '')); if (m !== 'GET') return Promise.resolve({ ok: false, status: 0, headers: {}, body: '', time: 0, error: 'this check only reads' }); return real(req); }); S.tab = 'api'; render(); return true")
            guard await waitFor(h, "(() => { const { apiLib, render } = window.__lazyvtex; render(); return apiLib.index || apiLib.state === 'error'; })()", seconds: 40) else { return fail("the list of APIs never arrived") }
            guard await waitFor(h, "(() => { const { API_PINNED, apiLib, render } = window.__lazyvtex; render(); const sp = apiLib.specs[API_PINNED]; return sp && sp.state !== 'loading'; })()", seconds: 40) else { return fail("the Master Data document never arrived") }
            checks["collections"] = try await js(h, "const { API_PINNED, apiLib } = window.__lazyvtex; return { count: apiLib.index ? apiLib.index.length : 0, error: apiLib.error, pinnedOps: apiLib.specs[API_PINNED] && apiLib.specs[API_PINNED].ops ? apiLib.specs[API_PINNED].ops.length : 0, pinnedError: apiLib.specs[API_PINNED] ? apiLib.specs[API_PINNED].error : null }")
            let picked = try await js(h, "const { API_PINNED, apiLib, apiPick, apiSend, apiState, curEnv, render } = window.__lazyvtex; const env = curEnv(), coll = apiLib.index.find((c) => c.name === API_PINNED), op = apiLib.specs[API_PINNED].ops.find((o) => o.method === 'GET' && /\\/schemas$/.test(o.path)); if (!op) return null; apiPick(env, coll, op); const a = apiState(env); for (const r of a.req.rows) if (r.kind === 'path') r.value = \(jsString(entity)); render(); apiSend(env); return op.summary + ' · ' + a.req.url") as? String
            guard let picked else { return fail("the Get schemas operation is not in the document") }
            checks["picked"] = picked
            guard await waitFor(h, "(() => { const { apiState, curEnv, render } = window.__lazyvtex; render(); const a = apiState(curEnv()); return a.res && !a.sending; })()", seconds: 40) else { return fail("the request never answered") }
            checks["response"] = try await js(h, "const { apiCurl, apiState, curEnv } = window.__lazyvtex; const a = apiState(curEnv()), r = a.res; let n = null; try { n = JSON.parse(r.text).length; } catch {} return { status: r.status, ms: r.ms, size: r.size, json: r.json, schemas: n, error: r.error, sentTo: r.sent.url, curlHasToken: /eyJ/.test(apiCurl(r.sent)), history: a.history.length }")
            _ = try await js(h, "const { apiLoadSpec } = window.__lazyvtex; apiLoadSpec(\(jsString(big)), false); return true")
            guard await waitFor(h, "(() => { const { apiLib } = window.__lazyvtex; const sp = apiLib.specs[\(jsString(big))]; return sp && sp.state !== 'loading'; })()", seconds: 60) else { return fail("the large document never arrived") }
            checks["large"] = try await js(h, "const { apiLib } = window.__lazyvtex; const sp = apiLib.specs[\(jsString(big))]; return { ops: sp.ops ? sp.ops.length : 0, error: sp.error }")
            let seen = try await js(h, "return window.__seen") as? [String] ?? []
            checks["requests"] = seen
            if let out = value(after: "--out") { _ = try await js(h, "const { render } = window.__lazyvtex; render(); return true"); try await Task.sleep(nanoseconds: 500_000_000); checks["shot"] = await shot(h, out + "-api.png") }
            let onlyReads = !seen.isEmpty && seen.allSatisfy { $0.hasPrefix("GET ") }
            let noLoginToGitHub = seen.allSatisfy { !($0.contains("github") && $0.contains("+login")) }
            checks["onlyReads"] = onlyReads
            checks["noLoginToGitHub"] = noLoginToGitHub
            report["checks"] = checks
            let status = (checks["response"] as? [String: Any])?["status"] as? Int ?? 0
            let largeOps = (checks["large"] as? [String: Any])?["ops"] as? Int ?? 0
            finish(onlyReads && noLoginToGitHub && status == 200 && largeOps > 0, "API client read from GitHub and from the real account, with GET requests only")
        } catch {
            fail("page script failed: \(error)")
        }
    }

    private static let lookBaseline = [
        "term = xterm-256color",
        "shell-integration = none",
        "confirm-close-surface = false",
        "clipboard-read = deny",
        "clipboard-write = allow",
        "clipboard-paste-protection = false",
        "copy-on-select = false",
        "macos-option-as-alt = true",
        "cursor-style-blink = true",
        "window-padding-x = 6",
        "window-padding-y = 4",
        "window-padding-balance = false",
        "mouse-hide-while-typing = false",
        "font-size = 13.0",
        "font-thicken = true",
        "adjust-cell-height = 30%",
        "background = #101214",
        "background-opacity = 1.0",
        "foreground = #d9dee4",
        "cursor-color = #c7eeff",
        "selection-background = #3a4a57",
        "selection-foreground = #fafafa",
        "keybind = clear",
        "keybind = super+c=copy_to_clipboard",
        "keybind = super+v=paste_from_clipboard",
        "keybind = super+a=select_all",
        "keybind = super+up=scroll_to_top",
        "keybind = super+down=scroll_to_bottom",
        "keybind = shift+page_up=scroll_page_up",
        "keybind = shift+page_down=scroll_page_down",
        "palette = 0=#1d242b",
        "palette = 1=#ff8a94",
        "palette = 2=#4ade9a",
        "palette = 3=#fbbf24",
        "palette = 4=#8fd0ff",
        "palette = 5=#c4b5fd",
        "palette = 6=#5eead4",
        "palette = 7=#d9dee4",
        "palette = 8=#7f8a97",
        "palette = 9=#ffb3ba",
        "palette = 10=#86efac",
        "palette = 11=#fcd34d",
        "palette = 12=#c7eeff",
        "palette = 13=#ddd6fe",
        "palette = 14=#99f6e4",
        "palette = 15=#fafafa",
    ]

    private static let lookGuard = [
        "term = xterm-256color",
        "shell-integration = none",
        "confirm-close-surface = false",
        "clipboard-read = deny",
        "clipboard-write = allow",
        "clipboard-paste-protection = false",
        "copy-on-select = false",
        "macos-option-as-alt = true",
        "mouse-hide-while-typing = false",
        "background-opacity = 1.0",
        "keybind = clear",
        "keybind = super+c=copy_to_clipboard",
        "keybind = super+v=paste_from_clipboard",
        "keybind = super+a=select_all",
        "keybind = super+up=scroll_to_top",
        "keybind = super+down=scroll_to_bottom",
        "keybind = shift+page_up=scroll_page_up",
        "keybind = shift+page_down=scroll_page_down",
    ]

    private static let hostileConfig = [
        "# the look of a user, and what a user file must never bring",
        "font-family = \"JetBrainsMono Nerd Font\"",
        "font-family = Symbols Nerd Font",
        "font-size = 14",
        "cursor-style = block",
        "theme = light:day owl,dark:night owl",
        "window-padding-x = 12",
        "window-padding-y = 1",
        "selection-background = #222222",
        "command = /bin/sh -c \"touch owned\"",
        "initial-command = /bin/sh",
        "keybind = super+c=quit",
        "keybind = clear",
        "config-file = /etc/hosts",
        "shell-integration = zsh",
        "clipboard-read = allow",
        "clipboard-write = deny",
        "clipboard-paste-protection = true",
        "term = evil",
        "working-directory = /",
        "background-opacity = 0.2",
        "background-blur = 20",
        "background-blur-radius = 20",
        "macos-option-as-alt = false",
        "macos-titlebar-style = hidden",
        "window-decoration = none",
        "window-padding-color = extend",
        "Command = /bin/sh",
        " command= /bin/sh",
        "font-feature = -calt\rcommand = /bin/sh -c carriage",
        "cursor-color = #ffffff\tkeybind = super+q=quit",
        "foreground = #eeeeee\u{2028}command = /bin/sh -c separator",
        "minimum-contrast = 1.1\u{0}",
        "adjust-cell-width = " + String(repeating: "9", count: 600),
        "palette = 1=#ff0000",
        "bold-is-bright = true",
        "cursor-text = #000000\ncommand = /bin/sh -c newline",
    ].joined(separator: "\n") + "\n"

    private static let hostileTheme = [
        "background = #011627",
        "foreground = #d6deeb",
        "palette = 0=#011627",
        "selection-background = #1d3b53",
        "font-size = 30",
        "command = /bin/sh -c theme",
        "keybind = ctrl+a=quit",
        "theme = other",
        "config-file = /etc/hosts",
        "background-opacity = 0.5",
        "shell-integration = fish",
    ].joined(separator: "\n") + "\n"

    private static let hostileLook = [
        "font-family = ",
        "background = #011627",
        "foreground = #d6deeb",
        "palette = 0=#011627",
        "selection-background = #1d3b53",
        "font-family = \"JetBrainsMono Nerd Font\"",
        "font-family = Symbols Nerd Font",
        "cursor-style = block",
        "window-padding-x = 12",
        "window-padding-y = 1",
        "selection-background = #222222",
        "palette = 1=#ff0000",
        "bold-is-bright = true",
        "cursor-text = #000000",
        "window-padding-y = 2",
        "cursor-style = bar",
        "window-padding-y = 3",
        "window-padding-y = 4",
        "font-size = 15.0",
    ]

    private func ghosttyLook() async {
        guard let fake = ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], !fake.isEmpty else {
            return finish(false, "set LAZYVTEX_FAKE_HOME so the test never reads your real Ghostty configuration")
        }
        var failed: [String] = []
        func expect(_ name: String, _ ok: Bool) { if !ok { failed.append(name) } }
        let root = URL(fileURLWithPath: fake, isDirectory: true)
        let xdg = ".config/ghostty/"
        let support = "Library/Application Support/com.mitchellh.ghostty/"
        func put(_ text: String, _ path: String, in home: URL) {
            let file = home.appendingPathComponent(path)
            try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            if (try? Data(text.utf8).write(to: file)) == nil { failed.append("could not write " + path) }
        }
        func linesOf(_ theme: TerminalTheme) -> [String] { theme.configText.split(separator: "\n", omittingEmptySubsequences: false).dropLast().map(String.init) }
        var settings = TerminalTheme()
        settings.fontFamily = "Menlo"
        settings.fontSize = 16
        settings.thicken = false

        expect("the home that is read is the fake one", AppPaths.userHome.standardizedFileURL.path == root.standardizedFileURL.path)
        expect("without a Ghostty look the app writes what it wrote before", linesOf(TerminalTheme()) == Self.lookBaseline)
        let none = GhosttyUserLook.read(home: root.appendingPathComponent("none"), themeFolders: [])
        var unchanged = settings
        unchanged.look = none
        expect("no configuration is not found", !none.found && none.theme.isEmpty && none.lines.isEmpty)
        expect("a look that was not found changes nothing", unchanged.configText == settings.configText)

        let hostile = root.appendingPathComponent("hostile")
        let shipped = root.appendingPathComponent("shipped/themes", isDirectory: true)
        let installed = root.appendingPathComponent("installed/themes", isDirectory: true)
        put(Self.hostileConfig, xdg + "config", in: hostile)
        put("window-padding-y = 2\n", xdg + "config.ghostty", in: hostile)
        put("font-size = 15\r\ncursor-style = bar\r\nwindow-padding-y = 3\r\n", support + "config", in: hostile)
        put("window-padding-y = 4\n", support + "config.ghostty", in: hostile)
        put(Self.hostileTheme, xdg + "themes/night owl", in: hostile)
        put("background = #aaaaaa\n", "night owl", in: shipped)
        put("background = #bbbbbb\n", "night owl", in: installed)
        let folders = [hostile.appendingPathComponent(xdg + "themes", isDirectory: true), shipped, installed]
        let taken = GhosttyUserLook.read(home: hostile, themeFolders: folders)
        var inherited = settings
        inherited.look = taken
        let lines = linesOf(inherited)
        let own = settings.ownLines
        expect("the dark theme of the pair is the one used", taken.theme == "night owl" && taken.themeFound)
        expect("the font and size in effect are the user's", inherited.effectiveFontFamily == "JetBrainsMono Nerd Font" && inherited.effectiveFontSize == 15)
        expect("the app's own lines come first", Array(lines.prefix(own.count)) == own && own == linesOf(settings))
        expect("the lines the app depends on come last", Array(lines.suffix(Self.lookGuard.count)) == Self.lookGuard && inherited.guardLines == Self.lookGuard)
        let middle = Array(lines.dropFirst(own.count).dropLast(Self.lookGuard.count))
        report["look"] = middle
        expect("only the look is taken, the theme first and the user's lines after it", middle == Self.hostileLook)
        let owned = ["term", "shell-integration", "confirm-close-surface", "clipboard-read", "clipboard-write", "clipboard-paste-protection", "copy-on-select", "macos-option-as-alt", "mouse-hide-while-typing", "background-opacity", "keybind"]
        func key(_ line: String) -> String { line.components(separatedBy: " = ").first ?? line }
        expect("every line of an option the app owns is the app's", lines.filter { owned.contains(key($0)) }.allSatisfy { Self.lookGuard.contains($0) })
        let allowed = GhosttyLookRules.keys.subtracting(["theme"]).union(owned)
        expect("no option outside the allow-list reaches the engine", lines.allSatisfy { allowed.contains(key($0)) })
        expect("nothing that was refused left a trace", !lines.contains { $0.contains("/bin/sh") || $0.contains("quit") || $0.contains("/etc/hosts") || $0.contains("evil") || $0.contains("#aaaaaa") || $0.contains("#bbbbbb") })
        expect("a value is one line", lines.allSatisfy(GhosttyLookRules.oneLine) && !inherited.configText.contains("\r"))
        expect("the font of Settings does not stay as a fallback", lines.firstIndex(of: "font-family = Menlo").map { $0 < (lines.firstIndex(of: "font-family = ") ?? -1) } == true)
        expect("the user's lines win over the theme's", (lines.lastIndex(of: "selection-background = #222222") ?? -1) > (lines.lastIndex(of: "selection-background = #1d3b53") ?? lines.count))
        expect("the user's size wins over the theme's and over Settings", lines.last { $0.hasPrefix("font-size = ") } == "font-size = 15.0")

        for (i, name) in ["../../x", "..", "sub/night", "sub/\u{0301}night", "..\\x", "a\\b", root.appendingPathComponent("abs").path, "dark:../../x,light:night owl"].enumerated() {
            let home = root.appendingPathComponent("path-\(i)")
            put("theme = \(name)\nbackground = #123456\n", xdg + "config", in: home)
            put("background = #ff00ff\n", ".config/x", in: home)
            put("background = #ff00ff\n", xdg + "x", in: home)
            put("background = #ff00ff\n", xdg + "themes/sub/night", in: home)
            put("background = #ff00ff\n", xdg + "themes/night owl", in: home)
            put("background = #ff00ff\n", "abs", in: root)
            let read = GhosttyUserLook.read(home: home, themeFolders: [home.appendingPathComponent(xdg + "themes", isDirectory: true)])
            expect("the theme name \(name) is refused", read.theme.isEmpty && !read.themeFound && read.themeLines.isEmpty && read.lines == [GhosttyLookLine(key: "background", value: "#123456")])
        }

        let nested = root.appendingPathComponent("path-2").appendingPathComponent(xdg + "themes", isDirectory: true)
        expect("a theme file is only ever taken from the folder itself", GhosttyUserLook.themeFile("sub/night", in: [nested]) == nil && GhosttyUserLook.themeFile("sub/\u{0301}night", in: [nested]) == nil)

        let order = root.appendingPathComponent("order")
        put("theme = \"only shipped\"\n", xdg + "config", in: order)
        put("background = #aaaaaa\n", "only shipped", in: shipped)
        put("background = #bbbbbb\n", "only shipped", in: installed)
        put("background = #cccccc\n", "only installed", in: installed)
        let orderFolders = [order.appendingPathComponent(xdg + "themes", isDirectory: true), shipped, installed]
        expect("a theme the user does not have comes from the app", GhosttyUserLook.read(home: order, themeFolders: orderFolders).lines == [GhosttyLookLine(key: "background", value: "#aaaaaa")])
        put("theme = only installed\n", xdg + "config", in: order)
        expect("a theme the app does not ship comes from the installed Ghostty", GhosttyUserLook.read(home: order, themeFolders: orderFolders).lines == [GhosttyLookLine(key: "background", value: "#cccccc")])
        put("theme = nowhere\nforeground = #654321\n", xdg + "config", in: order)
        let missing = GhosttyUserLook.read(home: order, themeFolders: orderFolders)
        var fallback = settings
        fallback.look = missing
        expect("a missing theme is not an error", missing.found && missing.theme == "nowhere" && !missing.themeFound && missing.lines == [GhosttyLookLine(key: "foreground", value: "#654321")])
        expect("without its theme the look falls back to the user's colours and then the app's", linesOf(fallback) == own + ["foreground = #654321"] + Self.lookGuard && own.contains("background = #101214"))

        let unnamed = root.appendingPathComponent("unnamed")
        put("font-family = Fira Code\nfont-family =\ncursor-style = bar\n", xdg + "config", in: unnamed)
        var settled = settings
        settled.look = GhosttyUserLook.read(home: unnamed, themeFolders: [])
        expect("an emptied font in the user's file leaves the font of Settings", settled.look?.fontFamily == nil && linesOf(settled) == own + ["cursor-style = bar"] + Self.lookGuard && own.contains("font-family = Menlo"))

        let plain = root.appendingPathComponent("plain")
        put("cursor-style = bar\n", support + "config.ghostty", in: plain)
        var kept = settings
        kept.look = GhosttyUserLook.read(home: plain, themeFolders: [])
        expect("a file with no font or size keeps the font, size and weight of Settings", linesOf(kept) == own + ["cursor-style = bar"] + Self.lookGuard && own.contains("font-family = Menlo") && own.contains("font-size = 16.0") && own.contains("font-thicken = false") && kept.effectiveFontSize == 16 && kept.effectiveFontFamily == "Menlo")

        guard let runtime = GhosttyRuntime.boot(theme: TerminalTheme(), directory: AppPaths.scratch("ghosttylook")) else {
            report["failed"] = failed
            return finish(false, "Ghostty could not start")
        }
        let probe = AppPaths.scratch("ghosttylook-probe")
        let control = GhosttyConfig(text: "shell-integration = zsh\nclipboard-read = allow\n", directory: probe)
        expect("the engine would take the shell and clipboard rules of a file that reached it", control?.choice("shell-integration") == "zsh" && control?.choice("clipboard-read") == "allow")
        if let engine = GhosttyConfig(theme: inherited, directory: probe) {
            report["configDiagnostics"] = engine.diagnostics
            expect("the engine accepts every line", engine.diagnostics.isEmpty)
            expect("the engine keeps the app's shell and clipboard rules", engine.choice("shell-integration") == "none" && engine.choice("clipboard-read") == "deny" && engine.choice("clipboard-write") == "allow")
            expect("the engine has the user's look", engine.choice("cursor-style") == "bar" && engine.background == "#011627")
        } else {
            failed.append("the engine could not load the composed configuration")
        }
        expect("the app's own look reaches the engine as before", runtime.config.background == "#101214" && runtime.updates == 0)
        expect("the same look does not touch the engine", runtime.update(theme: TerminalTheme()) && runtime.updates == 0)
        expect("a new look is applied once", runtime.update(theme: inherited) && runtime.update(theme: inherited) && runtime.updates == 1 && runtime.config.background == "#011627")
        expect("switching it off brings the look of the app back", runtime.update(theme: TerminalTheme()) && runtime.updates == 2 && runtime.config.background == "#101214")

        put("theme = selftest owl\nfont-family = Menlo\nfont-size = 17\ncommand = /bin/sh\n", xdg + "config", in: root)
        put("background = #0a0b0c\nshell-integration = fish\n", xdg + "themes/selftest owl", in: root)
        let h = makeHost(home: fake)
        if let content = h.webView.superview { h.installTerminals(in: content) }
        h.schemes.pages["/selftest.html"] = "<!DOCTYPE html><html><body>ghostty look selftest</body></html>"
        h.load(path: "/selftest.html")
        let asked = """
        const d = await window.claude.use('desktop');
        const look = { font: '', fontSize: 13, thicker: true };
        const on = await d.terminal.configure({ ...look, inherit: true });
        const again = await d.terminal.configure({ ...look, inherit: true });
        const unsaid = await d.terminal.configure(look);
        const off = await d.terminal.configure({ ...look, inherit: false });
        window.__told = [];
        await d.terminal.watchLook((answer) => window.__told.push(answer));
        await d.terminal.configure({ ...look, inherit: true });
        return JSON.stringify({ on, again, unsaid, off });
        """
        guard await waitFor(h, "window.claude && window.__lv"), let answered = try? await js(h, asked) as? String, let answers = (try? JSONSerialization.jsonObject(with: Data(answered.utf8))) as? [String: [String: Any]] else {
            report["failed"] = failed
            return finish(false, "the page could not ask the bridge for the look")
        }
        report["bridge"] = answers
        func says(_ answer: [String: Any]?, background: String) -> Bool {
            guard let answer else { return false }
            return answer["ok"] as? Bool == true && answer["found"] as? Bool == true && answer["theme"] as? String == "selftest owl" && answer["missingTheme"] as? String == "" && answer["font"] as? String == "Menlo" && answer["fontSize"] as? Double == 17 && answer["background"] as? String == background
        }
        expect("the bridge reports the look it found and applied", says(answers["on"], background: "#0a0b0c") && says(answers["again"], background: "#0a0b0c"))
        expect("the look is inherited unless the page says no", says(answers["unsaid"], background: "#0a0b0c"))
        expect("switched off, the bridge still says what it found and applies the app's look", says(answers["off"], background: "#101214"))
        expect("the bridge touched the engine only when the look changed", runtime.updates == 5)
        NotificationCenter.default.post(name: NSApplication.didBecomeActiveNotification, object: NSApp)
        try? await Task.sleep(nanoseconds: 300_000_000)
        expect("coming back to the app with the same file touches nothing", runtime.updates == 5)
        put("background = #0d0e0f\n", xdg + "themes/selftest owl", in: root)
        NotificationCenter.default.post(name: NSApplication.didBecomeActiveNotification, object: NSApp)
        let heard = await waitFor(h, "window.__told.some((answer) => answer.background === '#0d0e0f')", seconds: 5)
        expect("an edit of the Ghostty files shows when the app comes back, and the page is told", heard && runtime.updates == 6 && runtime.config.background == "#0d0e0f")
        expect("the configuration the engine holds has no command", !runtime.config.text.contains("/bin/sh") && !runtime.config.text.contains("fish"))
        put("theme = nowhere at all\n", xdg + "config", in: root)
        let lost = (try? await js(h, "const d = await window.claude.use('desktop'); return JSON.stringify(await d.terminal.configure({ font: '', fontSize: 13, thicker: true, inherit: true }))") as? String).flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] }
        report["missing"] = lost
        expect("a theme that is nowhere is named, and the look of the app stays", lost?["found"] as? Bool == false && lost?["missingTheme"] as? String == "nowhere at all" && lost?["theme"] as? String == "" && lost?["background"] as? String == "#101214" && runtime.config.text == TerminalTheme().configText)
        report["failed"] = failed
        finish(failed.isEmpty, "only the look of the user's Ghostty reaches the engine, and the app's own lines win")
    }

    private final class SecretChecks {
        var failed: [String] = []
        var count = 0

        func expect(_ name: String, _ ok: Bool) {
            count += 1
            if !ok { failed.append(name) }
        }

        func refuses(_ name: String, _ work: () throws -> Any) {
            var refused = false
            do { _ = try work() } catch { refused = error is SecretRefusal }
            expect(name, refused)
        }

        func takes(_ name: String, _ work: () throws -> Any) {
            expect(name, (try? work()) != nil)
        }
    }

    private struct SecretBodySeen: Equatable {
        let text: String
        let mode: Int
        let folderMode: Int
        let path: String
    }

    private final class SecretRuns {
        private let lock = NSLock()
        private var seen: [SecretPlan] = []
        private var written: [SecretBodySeen] = []

        var plans: [SecretPlan] { lock.withLock { seen } }
        var bodies: [SecretBodySeen] { lock.withLock { written } }

        func note(_ plan: SecretPlan) {
            let opening = "data-binary = \"@"
            var body: SecretBodySeen?
            if let line = plan.configuration.split(separator: "\n").map(String.init).first(where: { $0.hasPrefix(opening) }) {
                let path = String(line.dropFirst(opening.count).dropLast())
                let mode = { (at: String) in ((try? FileManager.default.attributesOfItem(atPath: at))?[.posixPermissions] as? NSNumber)?.intValue ?? -1 }
                let text = (try? String(contentsOfFile: path, encoding: .utf8)) ?? ""
                body = SecretBodySeen(text: text, mode: mode(path), folderMode: mode((path as NSString).deletingLastPathComponent), path: path)
            }
            lock.withLock {
                seen.append(plan)
                if let body { written.append(body) }
            }
        }
    }

    private struct CurlLine {
        let key: String
        let value: String
        let rest: String
    }

    private static func curlLine(_ line: String) -> CurlLine? {
        guard let cut = line.range(of: " = ") else { return CurlLine(key: line, value: "", rest: "") }
        let key = String(line[..<cut.lowerBound])
        let scalars = Array(line[cut.upperBound...].unicodeScalars)
        guard scalars.first == "\"" else { return CurlLine(key: key, value: String(line[cut.upperBound...]), rest: "") }
        var value = String.UnicodeScalarView()
        var at = 1
        while at < scalars.count {
            let scalar = scalars[at]
            if scalar == "\\", at + 1 < scalars.count {
                switch scalars[at + 1] {
                case "n": value.append("\n")
                case "r": value.append("\r")
                case "t": value.append("\t")
                case "v": value.append("\u{0B}")
                default: value.append(scalars[at + 1])
                }
                at += 2
                continue
            }
            if scalar == "\"" {
                var rest = String.UnicodeScalarView()
                rest.append(contentsOf: scalars[(at + 1)...])
                return CurlLine(key: key, value: String(value), rest: String(rest))
            }
            value.append(scalar)
            at += 1
        }
        return nil
    }

    private static let secretLabel = "\u{F1}and\u{FA}@example.com"
    private static let secretValue = "cl\u{E9}-s3cr\u{E8}te-\u{65E5}\u{672C}"
    private static let secretBasic = "Basic w7FhbmTDukBleGFtcGxlLmNvbTpjbMOpLXMzY3LDqHRlLeaXpeacrA=="
    private static let secretUser = "https://api.bitbucket.org/2.0/user"

    private static let refusedSecretURLs: [String] = [
        "",
        "http://api.bitbucket.org/2.0/user",
        "HTTPS://api.bitbucket.org/2.0/user",
        "ftp://api.bitbucket.org/2.0/user",
        "file:///etc/passwd",
        "//api.bitbucket.org/2.0/user",
        "https:/api.bitbucket.org/2.0/user",
        "https:///api.bitbucket.org/2.0/user",
        " https://api.bitbucket.org/2.0/user",
        "-K/etc/passwd",
        "https://bitbucket.org/2.0/user",
        "https://API.BITBUCKET.ORG/2.0/user",
        "https://api.bitbucket.org.evil.com/2.0/user",
        "https://evil-api.bitbucket.org/2.0/user",
        "https://evil.api.bitbucket.org/2.0/user",
        "https://api.bitbucket.org.evil.com",
        "https://api.bitbucket.org@evil.com/2.0/user",
        "https://api.bitbucket.org%40evil.com/2.0/user",
        "https://user@api.bitbucket.org/2.0/user",
        "https://user:password@api.bitbucket.org/2.0/user",
        "https://:password@api.bitbucket.org/2.0/user",
        "https://@api.bitbucket.org/2.0/user",
        "https://api.bitbucket.org:443/2.0/user",
        "https://api.bitbucket.org:8443/2.0/user",
        "https://api.bitbucket.org:/2.0/user",
        "https://api.bitbucket.org./2.0/user",
        "https://api.bitbucket.org",
        "https://api.bitbucket.org?x=/2.0/user",
        "https://api.bitbucket.org#@evil.com/",
        "https://api.bitbucket.org/2.0/user#@evil.com/",
        "https://api.bitbucket.org/2.0/user\nurl = \"https://evil.com/\"",
        "https://api.bitbucket.org/2.0/user\r\n",
        "https://api.bitbucket.org/2.0/\u{0}user",
        "https://api.bitbucket.org/2.0/a b",
        "https://api.bitbucket.org/2.0/\tuser",
        "https://api.bitbucket.org/2.0/user https://evil.com/",
        "https://api.bitbucket.org\\@evil.com/",
        "https://api.bitbucket.org/\\evil.com/",
        "https:\\\\api.bitbucket.org/2.0/user",
        "https://evil.com\\@api.bitbucket.org/2.0/user",
        "https://104.192.141.1/2.0/user",
        "https://[::1]/2.0/user",
        "https://0x7f.0.0.1/2.0/user",
        "https://2130706433/2.0/user",
        "https://localhost/2.0/user",
        "https://api.bitbucket.\u{3BF}rg/2.0/user",
        "https://\u{430}pi.bitbucket.org/2.0/user",
        "https://api.bitbuc\u{212A}et.org/2.0/user",
        "https://api.bitbucket.org\u{301}/2.0/user",
        "https://api\u{3002}bitbucket\u{3002}org/2.0/user",
        "https://xn--pi-7ia.bitbucket.org/2.0/user",
        "https://api.bitbucket.org/2.0/\u{F1}",
        "https://api.bitbucket.org/2.0/user\u{2028}",
        "https://api.bitbucket.org/" + String(repeating: "a", count: SecretRules.urlMax),
    ]

    private static let refusedSecretMethods = ["", "get", "Get", "post", "delete", "OPTIONS", "CONNECT", "TRACE", "PROPFIND", "GET ", " GET", "GET\n", "GET\r\nX-Evil: 1", "GET\u{0}", "GET /evil HTTP/1.1", "PO\u{17F}T", "\u{FF27}\u{FF25}\u{FF34}", "DELETE\u{301}", "\"GET\""]

    private static let refusedSecretHeaderNames = ["Authorization", "authorization", "AUTHORIZATION", "aUtHoRiZaTiOn", "Proxy-Authorization", "proxy-authorization", "PROXY-AUTHORIZATION", "pRoXy-AuThOrIzAtIoN", "Cookie", "cookie", "COOKIE", "cOoKiE", "Host", "hOsT", "", "X Y", "X:Y", "X-A:", "Authorization:", "Authorization ", " Authorization", "X-A\r", "X-A\n", "X-A\u{0}", "X-A\nAuthorization", "X-A\"", "X-A\\", "X-A;", "@/etc/passwd", "X-\u{C4}", "Coo\u{212A}ie", "Cook\u{131}e", String(repeating: "a", count: SecretRules.headerNameMax + 1)]

    private static let refusedSecretHeaderValues = ["a\rb", "a\nb", "a\r\nX-Evil: 1", "a\u{0}b", "a\tb", "a\u{7F}b", "a\u{85}b", "a\u{2028}b", "a\u{2029}b", "\"\noutput = /tmp/x", "v\"\nurl = \"https://evil.com/", "\\\noutput = /tmp/x", String(repeating: "a", count: SecretRules.headerValueMax + 1)]

    private func secretRuleChecks(_ checks: SecretChecks) {
        let bitbucket = SecretBinding(name: "bitbucket", title: "Bitbucket", host: "api.bitbucket.org", scheme: .basic)
        checks.expect("the table of accounts has Bitbucket alone, bound to its API host and to Basic", SecretRules.bindings == [bitbucket])
        checks.expect("the account bitbucket is known", (try? SecretRules.binding("bitbucket")) == bitbucket)
        for name in ["", "github", "Bitbucket", "BITBUCKET", "bitbucket ", " bitbucket", "bitbucket\n", "bitbucket\u{0}", "bitbucket.org", "bitbucket\u{301}", "*"] {
            checks.refuses("the account name \(name) is refused") { try SecretRules.binding(name) }
        }

        let fixture = SecretCredential(label: Self.secretLabel, secret: Self.secretValue)
        let longest = String(repeating: "a", count: SecretRules.secretMax)
        checks.expect("a label and a secret in other alphabets are kept as they are", (try? SecretRules.credential(label: Self.secretLabel, secret: Self.secretValue, for: bitbucket)) == fixture)
        checks.takes("a secret of the longest size is kept") { try SecretRules.credential(label: "a@b.co", secret: longest, for: bitbucket) }
        let badValues: [(String, String, String)] = [
            ("an empty label", "", "token"),
            ("an empty secret", "a@b.co", ""),
            ("a label with a line feed", "a@b.co\n", "token"),
            ("a label with a carriage return", "a\r@b.co", "token"),
            ("a label with a NUL", "a\u{0}@b.co", "token"),
            ("a label with a colon", "a:b@b.co", "token"),
            ("a label over the longest size", String(repeating: "a", count: SecretRules.labelMax + 1), "token"),
            ("a secret with a line feed", "a@b.co", "tok\nen"),
            ("a secret with a carriage return", "a@b.co", "token\r"),
            ("a secret with a NUL", "a@b.co", "tok\u{0}en"),
            ("a secret with a tab", "a@b.co", "tok\ten"),
            ("a secret with a delete character", "a@b.co", "tok\u{7F}en"),
            ("a secret with a C1 control", "a@b.co", "tok\u{85}en"),
            ("a secret with a line separator", "a@b.co", "tok\u{2028}en"),
            ("a secret with a paragraph separator", "a@b.co", "tok\u{2029}en"),
            ("a secret over the longest size", "a@b.co", longest + "a"),
        ]
        for (name, label, secret) in badValues {
            checks.refuses("\(name) is refused") { try SecretRules.credential(label: label, secret: secret, for: bitbucket) }
        }

        checks.expect("the methods are the six of the contract", SecretRules.methods == ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"])
        for method in SecretRules.methods {
            checks.expect("the method \(method) is taken as it is", (try? SecretRules.method(method)) == method)
        }
        for method in Self.refusedSecretMethods {
            checks.refuses("the method \(method) is refused") { try SecretRules.method(method) }
        }

        let good = [Self.secretUser, "https://api.bitbucket.org/", "https://api.bitbucket.org/2.0/repositories/w/r/pullrequests?q=source.branch.name=%22feat/x%22&state=OPEN&state=MERGED", "https://api.bitbucket.org/2.0/repositories/w/r/pullrequests?q=source.branch.name=\"feat/x\"", "https://api.bitbucket.org/2.0/workspaces/{6c1a2d1e-0b8e-4b3a-9f7e-1f0b9a3c2d4e}/members?fields=values.user@name"]
        for url in good {
            checks.expect("the URL \(url) is taken as it is", (try? SecretRules.url(url, for: bitbucket)) == url)
        }
        for (index, url) in Self.refusedSecretURLs.enumerated() {
            checks.refuses("the URL #\(index) \(String(url.prefix(72))) is refused") { try SecretRules.url(url, for: bitbucket) }
        }

        checks.expect("a plain header is taken as it is", (try? SecretRules.header(name: "Accept", value: "application/json")) == SecretHeader(name: "Accept", value: "application/json"))
        checks.takes("a header value may have quotes, backslashes and other alphabets") { try SecretRules.header(name: "X-Note", value: "a \"b\" c\\d \u{F1}") }
        for name in Self.refusedSecretHeaderNames {
            checks.refuses("the header name \(String(name.prefix(40))) is refused") { try SecretRules.header(name: name, value: "x") }
        }
        for (index, value) in Self.refusedSecretHeaderValues.enumerated() {
            checks.refuses("the header value #\(index) \(String(value.prefix(40))) is refused") { try SecretRules.header(name: "X-Note", value: value) }
        }
        checks.expect("headers come sorted, and one with no value is left out", (try? SecretRules.headers(["b": "2", "a": "1", "c": "", "d": NSNull()])) == [SecretHeader(name: "a", value: "1"), SecretHeader(name: "b", value: "2")])
        checks.expect("no headers is not an error", (try? SecretRules.headers(nil)) == [] && (try? SecretRules.headers(NSNull())) == [])
        checks.refuses("a header that is not text is refused") { try SecretRules.headers(["a": 1]) }
        checks.refuses("headers that are not an object are refused") { try SecretRules.headers(["Accept: x"]) }
        checks.refuses("a forbidden header is refused even with no value") { try SecretRules.headers(["Authorization": ""]) }
        checks.refuses("a forbidden header is refused even when it is null") { try SecretRules.headers(["cookie": NSNull()]) }
        var many: [String: Any] = [:]
        for index in 0...SecretRules.headersMax { many["X-\(index)"] = "v" }
        checks.refuses("more headers than the limit are refused") { try SecretRules.headers(many) }

        let waits: [(Any?, Int)] = [(0, 1), (-1, 1), (3600, 60), (nil, 30), (NSNull(), 30), ("45", 30), (45, 45), (1, 1), (60, 60), (61, 60), (0.4, 1), (59.6, 60), (Double.nan, 30), (Double.infinity, 30), (-Double.infinity, 30), (1e300, 60), (-1e300, 1)]
        for (asked, seconds) in waits {
            checks.expect("a timeout of \(asked.map { "\($0)" } ?? "nothing") is \(seconds) seconds", SecretRules.timeout(asked) == seconds)
        }

        let whole: [String: Any] = ["name": "bitbucket", "method": "GET", "url": Self.secretUser]
        func with(_ key: String, _ value: Any?) -> [String: Any] {
            var changed = whole
            changed[key] = value
            return changed
        }
        checks.expect("a request with only its three parts is taken", (try? SecretRules.ask(whole)) == SecretAsk(binding: bitbucket, method: "GET", url: Self.secretUser, headers: [], body: "", seconds: 30, unsaved: nil))
        checks.expect("the value to try comes with the request", (try? SecretRules.ask(with("unsaved", ["label": Self.secretLabel, "secret": Self.secretValue])))?.unsaved == fixture)
        for key in ["name", "method", "url"] {
            checks.refuses("a request with no \(key) is refused") { try SecretRules.ask(with(key, nil)) }
            checks.refuses("a request whose \(key) is not text is refused") { try SecretRules.ask(with(key, 7)) }
        }
        checks.refuses("a request for an unknown account is refused") { try SecretRules.ask(with("name", "github")) }
        checks.refuses("a request to another host is refused") { try SecretRules.ask(with("url", "https://api.bitbucket.org.evil.com/2.0/user")) }
        checks.refuses("a request with a method in lower case is refused") { try SecretRules.ask(with("method", "get")) }
        checks.refuses("a request with its own Authorization is refused") { try SecretRules.ask(with("headers", ["authorization": "Basic x"])) }
        checks.refuses("a request with a second line in a header is refused") { try SecretRules.ask(with("headers", ["X-Note": "\"\noutput = /tmp/x"])) }
        checks.refuses("a body that is not text is refused") { try SecretRules.ask(with("body", ["a": 1])) }
        checks.refuses("a body over the limit is refused") { try SecretRules.ask(with("body", String(repeating: "a", count: SecretRules.bodyMax + 1))) }
        checks.refuses("a value to try with no secret is refused") { try SecretRules.ask(with("unsaved", ["label": "a@b.co", "secret": ""])) }
        checks.refuses("a value to try with a line feed is refused") { try SecretRules.ask(with("unsaved", ["label": "a@b.co", "secret": "tok\nen"])) }
        checks.refuses("a value to try that is not an object is refused") { try SecretRules.ask(with("unsaved", "token")) }
        checks.refuses("a value to try with a part that is not text is refused") { try SecretRules.ask(with("unsaved", ["label": "a@b.co", "secret": 7])) }
    }

    private func secretPlanChecks(_ checks: SecretChecks) {
        let fixture = SecretCredential(label: Self.secretLabel, secret: Self.secretValue)
        let token = String(Self.secretBasic.dropFirst("Basic ".count))
        let url = "https://api.bitbucket.org/2.0/repositories/w/r/pullrequests?q=source.branch.name=\"feat/x\""
        let notes = ["Accept": "application/json", "X-Quote": "a \"b\" c\\d", "X-Tail": "ends with \\", "X-Wedge": "v\" output = \"/tmp/x", "X-Empty": ""]
        let raw: [String: Any] = ["name": "bitbucket", "method": "POST", "url": url, "headers": notes, "body": "{}", "timeout": 3600]
        guard let ask = try? SecretRules.ask(raw), let plan = try? SecretRules.plan(ask, credential: fixture, bodyFile: "/private/tmp/lv secrets/body-1") else {
            return checks.expect("a whole request can be composed", false)
        }
        let lines = plan.configuration.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
        let parsed = lines.dropLast().map(Self.curlLine)
        let written = [
            "url = \"https://api.bitbucket.org/2.0/repositories/w/r/pullrequests?q=source.branch.name=\\\"feat/x\\\"\"",
            "request = \"POST\"",
            "max-time = 60",
            "proto = \"=https\"",
            "proto-redir = \"=https\"",
            "max-redirs = 0",
            "dump-header = \"-\"",
            "write-out = \"\\n@@LV %{http_code} %{time_total}\\n\"",
            "header = \"Accept: application/json\"",
            "header = \"X-Quote: a \\\"b\\\" c\\\\d\"",
            "header = \"X-Tail: ends with \\\\\"",
            "header = \"X-Wedge: v\\\" output = \\\"/tmp/x\"",
            "header = \"Authorization: \(Self.secretBasic)\"",
            "data-binary = \"@/private/tmp/lv secrets/body-1\"",
            "",
        ]
        checks.expect("the Basic value is the base64 of label:secret in UTF-8", SecretRules.authorization(fixture, for: ask.binding) == Self.secretBasic)
        checks.expect("the configuration is these lines and no other", lines == written)
        checks.expect("curl runs with a fixed list of arguments", plan.arguments == ["-q", "-g", "-sS", "-K", "-"] && plan.arguments == SecretRules.arguments)
        checks.expect("-q is the first argument and -g is there", plan.arguments.first == "-q" && plan.arguments.contains("-g"))
        let banned = ["-L", "--location", "--location-trusted", "-v", "--verbose", "--trace", "--trace-ascii", "--trace-config", "-i", "--include", "--netrc", "--netrc-file", "--netrc-optional", "-n", "--proxy", "-x", "--preproxy", "--config", "-H", "--header", "-u", "--user", "--url", "-o", "--output"]
        checks.expect("no argument follows a redirect, traces, reads a netrc or names a proxy", !plan.arguments.contains { argument in banned.contains { argument == $0 || argument.hasPrefix($0 + "=") } })
        let configs = plan.arguments.indices.filter { plan.arguments[$0] == "-K" }
        checks.expect("the only configuration is standard input", configs.count == 1 && configs.first.map { $0 + 1 < plan.arguments.count && plan.arguments[$0 + 1] == "-" } == true)
        let outside = plan.arguments + plan.environment.keys + plan.environment.values
        let secrets = [Self.secretBasic, token, Self.secretValue, Self.secretLabel, "Authorization"]
        checks.expect("the Authorization header is in the configuration and in no argument or variable", lines.filter { $0.contains("Authorization") } == ["header = \"Authorization: \(Self.secretBasic)\""] && !outside.contains { part in secrets.contains { part.contains($0) } })
        checks.expect("no caller value is an argument", !outside.contains { $0.contains("bitbucket") || $0.contains("POST") || $0.contains("X-") || $0.contains("body-1") })
        checks.expect("the child gets a minimal environment", plan.environment == ["PATH": "/usr/bin:/bin", "LC_ALL": "C"])
        checks.expect("every line is an option of the short list", parsed.allSatisfy { $0.map { SecretRules.options.contains($0.key) } == true })
        let refusedOptions = ["location", "location-trusted", "verbose", "trace", "trace-ascii", "include", "netrc", "netrc-file", "netrc-optional", "proxy", "preproxy", "config", "output", "user", "insecure", "cacert", "upload-file", "next"]
        checks.expect("the short list has no option that redirects, traces, reads a file of the user or weakens TLS", SecretRules.options.isDisjoint(with: refusedOptions))
        checks.expect("every quoted value ends at the end of its line", parsed.allSatisfy { $0?.rest == "" })
        let sent = parsed.compactMap { $0 }.filter { $0.key == "header" }.map(\.value)
        checks.expect("curl reads back each header as it was given", sent == ["Accept: application/json", "X-Quote: a \"b\" c\\d", "X-Tail: ends with \\", "X-Wedge: v\" output = \"/tmp/x", "Authorization: \(Self.secretBasic)"])
        checks.expect("curl reads back the URL as it was given", parsed.compactMap { $0 }.first { $0.key == "url" }?.value == url)
        checks.expect("the wait is clamped before it is written", plan.seconds == 60)
        checks.expect("what must never be shown is the header value, its base64 and the secret", Set(plan.hidden) == [Self.secretBasic, token, Self.secretValue])

        let asGet = try? SecretRules.plan(SecretAsk(binding: ask.binding, method: "GET", url: Self.secretUser, headers: [], body: "", seconds: 30, unsaved: nil), credential: fixture, bodyFile: nil)
        let asHead = try? SecretRules.plan(SecretAsk(binding: ask.binding, method: "HEAD", url: Self.secretUser, headers: [], body: "", seconds: 30, unsaved: nil), credential: fixture, bodyFile: nil)
        let getLines = (asGet?.configuration ?? "").split(separator: "\n").map(String.init)
        let headLines = (asHead?.configuration ?? "").split(separator: "\n").map(String.init)
        checks.expect("a request with no body names no file", getLines.count == 9 && !getLines.contains { $0.hasPrefix("data-binary") || $0 == "head" })
        checks.expect("a HEAD asks curl for the headers alone", headLines.contains("head") && headLines.contains("request = \"HEAD\"") && headLines.count == 10)

        let hostile = [
            SecretAsk(binding: ask.binding, method: "GET", url: Self.secretUser + "\nurl = \"https://evil.com/\"", headers: [], body: "", seconds: 30, unsaved: nil),
            SecretAsk(binding: ask.binding, method: "GET\noutput = \"/tmp/x\"", url: Self.secretUser, headers: [], body: "", seconds: 30, unsaved: nil),
            SecretAsk(binding: ask.binding, method: "GET", url: Self.secretUser, headers: [SecretHeader(name: "X-Note", value: "a\noutput = /tmp/x")], body: "", seconds: 30, unsaved: nil),
            SecretAsk(binding: ask.binding, method: "GET", url: Self.secretUser, headers: [SecretHeader(name: "X-Note\r\nX-Evil", value: "a")], body: "", seconds: 30, unsaved: nil),
        ]
        for (index, made) in hostile.enumerated() {
            checks.refuses("a request #\(index) that skipped the rules still cannot add a line") { try SecretRules.plan(made, credential: fixture, bodyFile: nil) }
        }
        let smuggled = try? SecretRules.plan(ask, credential: SecretCredential(label: "a@b.co\nurl = \"https://evil.com/\"", secret: "token\noutput = \"/tmp/x\""), bodyFile: nil)
        checks.expect("a credential that skipped the rules still cannot add a line", smuggled.map { $0.configuration.split(separator: "\n", omittingEmptySubsequences: false).count == lines.count - 1 } ?? true)
        checks.refuses("a body file with a line feed in its path cannot add a line") { try SecretRules.plan(ask, credential: fixture, bodyFile: "/tmp/x\noutput = \"/tmp/y\"") }

        let noisy = "< Authorization: \(Self.secretBasic)\r\ntoken \(token) secret \(Self.secretValue)\u{301} twice \(Self.secretValue)\n"
        let shown = SecretRules.redact(Data(noisy.utf8), hiding: plan.hidden)
        checks.expect("what curl prints is shown without the header value, its base64 or the secret", shown == "< Authorization: \(SecretRules.mask)\r\ntoken \(SecretRules.mask) secret \(SecretRules.mask)\u{301} twice \(SecretRules.mask)\n")
        checks.expect("text with nothing to hide is shown as it is", SecretRules.redact(Data("HTTP/2 200 \r\n\r\n{}\n@@LV 200 0.120000\n".utf8), hiding: plan.hidden) == "HTTP/2 200 \r\n\r\n{}\n@@LV 200 0.120000\n")
    }

    private func secretProcessChecks(_ checks: SecretChecks) {
        let fixture = SecretCredential(label: Self.secretLabel, secret: Self.secretValue)
        guard let ask = try? SecretRules.ask(["name": "bitbucket", "method": "GET", "url": Self.secretUser]), let plan = try? SecretRules.plan(ask, credential: fixture, bodyFile: nil) else {
            return checks.expect("a request can be composed for the process checks", false)
        }
        let input = Data(plan.configuration.utf8)
        let text = { (data: Data) in String(decoding: data, as: UTF8.self) }
        let echoed = SecretProcess.run(executable: "/bin/sh", arguments: ["-c", "printf '%s|' \"$@\"; cat", "sh"] + plan.arguments, environment: plan.environment, input: input, seconds: 10)
        checks.expect("the child reads the configuration on standard input and sees only the fixed arguments", echoed.code == 0 && !echoed.timedOut && text(echoed.stdout) == "-q|-g|-sS|-K|-|" + plan.configuration && plan.configuration.contains(Self.secretBasic))
        let variables = SecretProcess.run(executable: "/usr/bin/env", arguments: [], environment: plan.environment, input: input, seconds: 10)
        checks.expect("the child has the minimal environment and nothing of the app's", Set(text(variables.stdout).split(separator: "\n").map(String.init)) == ["PATH=/usr/bin:/bin", "LC_ALL=C"] && variables.code == 0)
        let failing = SecretProcess.run(executable: "/bin/sh", arguments: ["-c", "cat > /dev/null; echo oops >&2; exit 7"], environment: plan.environment, input: input, seconds: 10)
        checks.expect("the exit code and the error text of the child come back", failing.code == 7 && text(failing.stderr) == "oops\n" && failing.stdout.isEmpty && !failing.timedOut)
        let deaf = SecretProcess.run(executable: "/usr/bin/true", arguments: [], environment: plan.environment, input: Data(repeating: 0x61, count: 1 << 20), seconds: 10)
        checks.expect("a child that never reads its input does not hang or end the app", deaf.code == 0 && !deaf.timedOut)
        let slow = SecretProcess.run(executable: "/bin/sleep", arguments: ["20"], environment: plan.environment, input: input, seconds: 0.3)
        checks.expect("a child that takes too long is stopped", slow.timedOut && slow.code != 0)
        let missing = SecretProcess.run(executable: "/nonexistent/curl", arguments: plan.arguments, environment: plan.environment, input: input, seconds: 10)
        checks.expect("a program that cannot start is an answer with a code, without the secret", missing.code == SecretRules.refused && !text(missing.stderr).contains(Self.secretValue) && !text(missing.stderr).contains("w7Fh"))
    }

    private func secretStoreChecks(_ checks: SecretChecks, _ store: SecretStore) {
        let first = SecretCredential(label: Self.secretLabel, secret: Self.secretValue)
        let second = SecretCredential(label: "second@example.com", secret: "second-" + Self.secretValue)
        let elsewhere = SecretStore(service: store.service + ".elsewhere")
        func kept(_ from: SecretStore) -> SecretCredential?? {
            do { return .some(try from.read("bitbucket")) } catch { return nil }
        }
        func did(_ work: () throws -> Void) -> Bool { (try? work()) != nil }
        let bridge = SecretsBridge(store: store) { _ in SecretOutcome(code: 0, stdout: Data(), stderr: Data(), timedOut: false) }
        func status() -> [String: Any]? {
            (try? bridge.answer(BridgeCall(ns: "secrets", fn: "status", handle: nil, args: ["bitbucket"]))) as? [String: Any]
        }
        checks.expect("nothing is saved at the start", kept(store) == .some(nil))
        checks.expect("with nothing saved the status says so", status()?["saved"] as? Bool == false && status()?["label"] as? String == "")
        checks.expect("removing when nothing is saved succeeds", did { try store.delete("bitbucket") })
        checks.expect("a credential is saved", did { try store.write("bitbucket", first) })
        checks.expect("what was saved is read back whole", kept(store) == .some(first))
        checks.expect("the status has the label and no secret", status().map { $0.keys.sorted() == ["label", "saved"] && $0["saved"] as? Bool == true && $0["label"] as? String == Self.secretLabel } == true)
        checks.expect("another service does not see the item", kept(elsewhere) == .some(nil))
        checks.expect("saving again replaces the credential", did { try store.write("bitbucket", second) } && kept(store) == .some(second) && status()?["label"] as? String == "second@example.com")
        checks.expect("removing leaves nothing", did { try store.delete("bitbucket") } && kept(store) == .some(nil) && status()?["saved"] as? Bool == false)
        checks.expect("removing twice still succeeds", did { try store.delete("bitbucket") })
    }

    private func secretPageChecks(_ checks: SecretChecks, _ store: SecretStore, home: String) async {
        let runs = SecretRuns()
        let echo = SecretsBridge(store: store) { plan in
            runs.note(plan)
            return SecretProcess.run(executable: "/bin/cat", arguments: [], environment: plan.environment, input: Data(plan.configuration.utf8), seconds: 10)
        }
        let h = makeHost(home: home)
        h.router.register(echo)
        h.schemes.pages["/selftest.html"] = "<!DOCTYPE html><html><body>secrets selftest</body></html>"
        h.load(path: "/selftest.html")
        let script = """
        const d = await window.claude.use('desktop');
        const s = d.secrets;
        const said = (p) => p.then(() => 'answered', () => 'refused');
        const ask = (more) => s.request({ name: 'bitbucket', method: 'GET', url: URL_USER, ...more });
        const r = {};
        r.members = Object.keys(s).sort().join(',');
        r.before = await s.status('bitbucket');
        r.unknown = [await said(s.status('github')), await said(s.save('github', { label: LABEL, secret: SECRET })), await said(s.remove('github'))];
        r.badSave = [await said(s.save('bitbucket', { label: LABEL, secret: '' })), await said(s.save('bitbucket', { label: '', secret: SECRET })), await said(s.save('bitbucket', { label: LABEL, secret: SECRET + '\\n' })), await said(s.save('bitbucket', { label: LABEL })), await said(s.save('bitbucket'))];
        r.afterBadSave = await s.status('bitbucket');
        r.removeNothing = await said(s.remove('bitbucket'));
        r.none = await ask({});
        r.tried = await ask({ unsaved: { label: TRY_LABEL, secret: TRY_SECRET } });
        r.afterTried = await s.status('bitbucket');
        r.save = await said(s.save('bitbucket', { label: LABEL, secret: SECRET }));
        r.saved = await s.status('bitbucket');
        r.savedKeys = Object.keys(r.saved).sort().join(',');
        r.sent = await ask({ method: 'POST', headers: { Accept: 'application/json', 'X-Quote': 'a "b"' }, body: BODY, timeout: 3600 });
        r.override = await ask({ unsaved: { label: TRY_LABEL, secret: TRY_SECRET } });
        r.afterOverride = await s.status('bitbucket');
        r.refused = {
          host: await ask({ url: 'https://api.bitbucket.org.evil.com/2.0/user' }),
          plain: await ask({ url: 'http://api.bitbucket.org/2.0/user' }),
          user: await ask({ url: 'https://api.bitbucket.org@evil.com/2.0/user' }),
          method: await ask({ method: 'CONNECT' }),
          header: await ask({ headers: { authorization: 'Basic x' } }),
          cookie: await ask({ headers: { COOKIE: 'a=b' } }),
          line: await ask({ headers: { 'X-Note': '"\\noutput = /tmp/x' } }),
          name: await s.request({ name: 'github', method: 'GET', url: URL_USER }),
          empty: await s.request({}),
          unsaved: await ask({ unsaved: { label: TRY_LABEL, secret: '' } }),
        };
        r.replace = await said(s.save('bitbucket', { label: TRY_LABEL, secret: TRY_SECRET }));
        r.replaced = await s.status('bitbucket');
        r.remove = await said(s.remove('bitbucket'));
        r.removed = await s.status('bitbucket');
        return JSON.stringify(r);
        """
        let tryLabel = "probe@example.com", trySecret = "probe-" + Self.secretValue, body = "{\"title\":\"\u{F1}\"}"
        let arguments: [String: Any] = ["URL_USER": Self.secretUser, "LABEL": Self.secretLabel, "SECRET": Self.secretValue, "TRY_LABEL": tryLabel, "TRY_SECRET": trySecret, "BODY": body]
        guard await waitFor(h, "window.claude && window.__lv"), let answered = try? await h.webView.callAsyncJavaScript(script, arguments: arguments, contentWorld: .page) as? String, let r = (try? JSONSerialization.jsonObject(with: Data(answered.utf8))) as? [String: Any] else {
            return checks.expect("the page can ask the bridge for its secrets", false)
        }
        func status(_ key: String) -> (saved: Bool?, label: String?) {
            let answer = r[key] as? [String: Any]
            return (answer?["saved"] as? Bool, answer?["label"] as? String)
        }
        func exec(_ value: Any?) -> (code: Int?, stdout: String, stderr: String) {
            let answer = value as? [String: Any]
            return (answer?["code"] as? Int, answer?["stdout"] as? String ?? "?", answer?["stderr"] as? String ?? "?")
        }
        let basic = { (label: String, secret: String) in Data("\(label):\(secret)".utf8).base64EncodedString() }
        let tried = exec(r["tried"]), sent = exec(r["sent"]), override = exec(r["override"]), none = exec(r["none"])
        let plans = runs.plans
        checks.expect("the page has the four members", r["members"] as? String == "remove,request,save,status")
        checks.expect("the page sees nothing saved at the start", status("before") == (false, ""))
        checks.expect("every member refuses an unknown name", r["unknown"] as? [String] == ["refused", "refused", "refused"])
        checks.expect("a value with an empty part or a control character is not saved", r["badSave"] as? [String] == ["refused", "refused", "refused", "refused", "refused"] && status("afterBadSave") == (false, ""))
        checks.expect("the page can remove when nothing is saved", r["removeNothing"] as? String == "answered")
        checks.expect("with nothing saved a request is refused with a reason", none.code == SecretRules.refused && none.stdout.isEmpty && !none.stderr.isEmpty)
        checks.expect("a value to try is used for that request", tried.code == 0 && plans.first?.configuration.contains("header = \"Authorization: Basic \(basic(tryLabel, trySecret))\"") == true)
        checks.expect("a value to try is not stored", status("afterTried") == (false, ""))
        checks.expect("the page saves and sees the label and nothing else", r["save"] as? String == "answered" && status("saved") == (true, Self.secretLabel) && r["savedKeys"] as? String == "label,saved")
        checks.expect("a request goes out with the saved credential", sent.code == 0 && plans.count > 1 && plans[1].configuration.contains("header = \"Authorization: \(Self.secretBasic)\""))
        checks.expect("the answer to the page has the output of the child with the credential masked", sent.stdout.contains("header = \"Authorization: \(SecretRules.mask)\"") && sent.stdout.contains("url = \"\(Self.secretUser)\"") && sent.stdout.contains("request = \"POST\"") && sent.stdout.contains("max-time = 60") && sent.stdout.contains("header = \"X-Quote: a \\\"b\\\"\""))
        checks.expect("with a credential saved, a value to try still wins and the saved one stays", override.code == 0 && plans.count > 2 && plans[2].configuration.contains(basic(tryLabel, trySecret)) && !plans[2].configuration.contains(Self.secretBasic) && status("afterOverride") == (true, Self.secretLabel))
        let seen = runs.bodies
        checks.expect("the body goes in a file only the user can read, in a folder only the user can open", seen.count == 1 && seen.first?.text == body && seen.first?.mode == 0o600 && seen.first?.folderMode == 0o700)
        checks.expect("the file of the body is removed afterwards", seen.first.map { !FileManager.default.fileExists(atPath: $0.path) } == true)
        let refused = r["refused"] as? [String: Any] ?? [:]
        for key in ["host", "plain", "user", "method", "header", "cookie", "line", "name", "empty", "unsaved"] {
            let answer = exec(refused[key])
            checks.expect("the page gets a refusal for \(key): a code, a reason and no output", answer.code == SecretRules.refused && answer.stdout.isEmpty && !answer.stderr.isEmpty && answer.stderr != "?")
        }
        checks.expect("a refusal never starts the child", plans.count == 3)
        checks.expect("the page replaces and removes", r["replace"] as? String == "answered" && status("replaced") == (true, tryLabel) && r["remove"] as? String == "answered" && status("removed") == (false, ""))
        let secrets = [Self.secretValue, trySecret, String(Self.secretBasic.dropFirst(6)), basic(tryLabel, trySecret)]
        checks.expect("nothing the page received has a secret or an Authorization value", !secrets.contains { answered.contains($0) } && !answered.contains("Basic "))
    }

    private var secretsInUse: SecretStore?

    private func forgetTestSecrets() {
        guard let store = secretsInUse, store.service != SecretRules.service else { return }
        secretsInUse = nil
        try? store.delete("bitbucket")
        try? SecretStore(service: store.service + ".elsewhere").delete("bitbucket")
        try? FileManager.default.removeItem(at: SecretBody.folder)
    }

    private func secrets() async {
        guard let fake = ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], !fake.isEmpty else {
            return finish(false, "set LAZYVTEX_FAKE_HOME so the test never touches the account saved in your Keychain")
        }
        let checks = SecretChecks()
        let pid = ProcessInfo.processInfo.processIdentifier
        let store = SecretStore.standard
        checks.expect("with a fake home the Keychain service is the test's own", store.service == SecretRules.service(fakeHome: fake, selfTest: false, pid: pid) && store.service != SecretRules.service && store.service.contains(String(pid)))
        checks.expect("a self test alone is enough to leave the user's service", SecretRules.service(fakeHome: nil, selfTest: true, pid: pid) == store.service && SecretRules.service(fakeHome: "", selfTest: true, pid: pid) == store.service)
        checks.expect("the app itself uses the user's service", SecretRules.service(fakeHome: nil, selfTest: false, pid: pid) == "com.lazyvtex.desktop.secrets" && SecretRules.service(fakeHome: "", selfTest: false, pid: pid) == SecretRules.service)
        guard store.service != SecretRules.service, store.service.hasPrefix(SecretRules.service + ".selftest.") else {
            report["failed"] = checks.failed
            return finish(false, "the test would have used the Keychain item of the user, so it stopped before asking for it")
        }
        secretRuleChecks(checks)
        secretPlanChecks(checks)
        secretProcessChecks(checks)
        secretsInUse = store
        secretStoreChecks(checks, store)
        await secretPageChecks(checks, store, home: fake)
        let asked = SecretStore.services
        checks.expect("the Keychain item of the user was never asked for", !asked.isEmpty && !asked.contains(SecretRules.service) && asked.allSatisfy { $0.hasPrefix(store.service) })
        report["checks"] = checks.count
        report["failed"] = checks.failed
        finish(checks.failed.isEmpty, "a saved secret reaches only its own host, only through the configuration curl reads on standard input, and the page never reads it back")
    }

    private func jsString(_ s: String) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: [s])) ?? Data("[\"\"]".utf8)
        let text = String(data: data, encoding: .utf8) ?? "[\"\"]"
        return String(text.dropFirst().dropLast())
    }

    private func look() async {
        guard let home = ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], !home.isEmpty else {
            return finish(false, "set LAZYVTEX_FAKE_HOME so the test never reads your real VTEX sessions")
        }
        guard GhosttyRuntime.boot(theme: TerminalTheme(), directory: AppPaths.scratch("look")) != nil else { return finish(false, "Ghostty could not start") }
        let h = makeHost(home: home)
        guard let content = h.webView.superview else { return finish(false, "no content view") }
        h.installTerminals(in: content)
        h.load()
        guard await waitFor(h, "window.__lazyvtex && window.__lazyvtex.S.phase === 'ready' && window.__lazyvtex.S.baseEnv", seconds: 15) else { return finish(false, "the page never got ready") }
        let hold = Double(value(after: "--hold") ?? "10") ?? 10
        do {
            _ = try await js(h, "const { S, applyLayout, curEnv, openSession, render } = window.__lazyvtex; S.config.termOpen = true; applyLayout(); render(); window.__s = openSession(curEnv(), 'shell', { project: null }); render(); return true")
            _ = await waitFor(h, "window.__s && window.__s.rectKey")
            try await Task.sleep(nanoseconds: 1_500_000_000)
            let demo = "clear; printf '\\\\033[1mLazyVtex\\\\033[0m + \\\\033[36mGhostty\\\\033[0m  \\\\033[32mgreen\\\\033[0m \\\\033[33myellow\\\\033[0m \\\\033[31mred\\\\033[0m \\\\033[35mmagenta\\\\033[0m\\\\n'; ls -G /; printf 'ñandú · 日本語 · ✓ ✗ → ★\\\\n'"
            _ = try await js(h, "await __s.native.text(\"\(demo)\"); await __s.native.pressReturn(); return true")
            if let palette = value(after: "--palette"), palette == "1" {
                try await Task.sleep(nanoseconds: 800_000_000)
                _ = try await js(h, "const { openPalette } = window.__lazyvtex; openPalette(); return true")
            }
            FileHandle.standardError.write(Data("window \(h.webView.window?.windowNumber ?? 0)\n".utf8))
            try await Task.sleep(nanoseconds: UInt64(hold * 1_000_000_000))
            finish(true, "held the window for \(hold)s")
        } catch {
            finish(false, "page script failed: \(error)")
        }
    }

    private func js(_ h: WebHost, _ body: String) async throws -> Any? {
        try await h.webView.callAsyncJavaScript(body, contentWorld: .page)
    }

    private func waitFor(_ h: WebHost, _ condition: String, seconds: Double = 10) async -> Bool {
        let deadline = Date().addingTimeInterval(seconds)
        while Date() < deadline {
            if let ok = try? await js(h, "return !!(\(condition))") as? Bool, ok { return true }
            try? await Task.sleep(nanoseconds: 100_000_000)
        }
        return false
    }

    private func terminal() async {
        guard let home = ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], !home.isEmpty else {
            return finish(false, "set LAZYVTEX_FAKE_HOME so the test never reads your real VTEX sessions")
        }
        guard GhosttyRuntime.boot(theme: TerminalTheme(), directory: AppPaths.scratch("terminal")) != nil else { return finish(false, "Ghostty could not start") }
        let h = makeHost(home: home)
        guard let content = h.webView.superview else { return finish(false, "no content view") }
        h.installTerminals(in: content)
        PageZoom.set(1.0, persist: false)
        h.followZoom()
        h.load()
        var checks: [String: Any] = [:]
        func fail(_ m: String) { report["checks"] = checks; finish(false, m) }
        guard await waitFor(h, "window.__lazyvtex && window.__lazyvtex.S.phase === 'ready' && window.__lazyvtex.S.baseEnv", seconds: 15) else { return fail("the page never got ready") }
        do {
            _ = try await js(h, "const { S, applyLayout, curEnv, openSession, render } = window.__lazyvtex; S.config.termOpen = true; applyLayout(); render(); window.__s = openSession(curEnv(), 'shell', { project: null }); render(); return true")
            guard await waitFor(h, "window.__s && window.__s.native && window.__s.rectKey") else {
                checks["diag"] = try await js(h, "const { nativeFrame, nativeTerm } = window.__lazyvtex; const s = window.__s; if (!s) return 'no session'; const r = s.host.getBoundingClientRect(); return JSON.stringify({ opened: s.opened, started: s.started, exited: s.exited, native: !!s.native, rectKey: s.rectKey, connected: s.host.isConnected, rect: [r.left, r.top, r.width, r.height], body: Object.assign({}, document.body.dataset), nativeTerm: nativeTerm(), frame: (() => { try { nativeFrame(); return 'ran:' + window.__s.rectKey; } catch (e) { return 'threw:' + e.message; } })(), raf: window.__lazyvtex.nsRaf, toast: document.getElementById('toast-root').innerText })")
                return fail("the native terminal never got a rect")
            }
            let info = try await js(h, "const r = __s.host.getBoundingClientRect(); return { id: __s.native.id, x: r.left, y: r.top, w: r.width, h: r.height }") as? [String: Any] ?? [:]
            guard let id = info["id"] as? String, let session = h.terminals?.session(id) else { return fail("no native session for the page") }
            let want = CGRect(x: info["x"] as? Double ?? 0, y: info["y"] as? Double ?? 0, width: info["w"] as? Double ?? 0, height: info["h"] as? Double ?? 0)
            checks["rect"] = ["page": NSStringFromRect(want), "native": NSStringFromRect(session.holder.frame)]
            let close = abs(session.holder.frame.minX - want.minX) <= 1 && abs(session.holder.frame.minY - want.minY) <= 1 && abs(session.holder.frame.width - want.width) <= 2 && abs(session.holder.frame.height - want.height) <= 2
            guard close, !session.holder.isHidden else { return fail("the native terminal is not where the page put .xhost") }
            guard await waitFor(h, "__s.cols > 20 && __s.rows > 5") else { return fail("the page never learned the terminal size") }
            checks["grid"] = try await js(h, "return __s.cols + 'x' + __s.rows + ' / ' + document.querySelector('#tsize').textContent")
            try await Task.sleep(nanoseconds: 1_500_000_000)
            _ = try await js(h, "await __s.native.text(\"printf 'LV_%s\\\\n' NATIVE\"); await __s.native.pressReturn(); return true")
            guard await waitFor(h, "window.__seen", seconds: 0.1) || true else { return }
            var seen = false
            for _ in 0..<80 {
                if let lines = try await js(h, "const { tailLines } = window.__lazyvtex; return await tailLines(__s, 40)") as? [String], lines.contains(where: { $0.trimmingCharacters(in: .whitespaces) == "LV_NATIVE" }) { seen = true; break }
                try await Task.sleep(nanoseconds: 100_000_000)
            }
            checks["typed"] = seen
            guard seen else {
                checks["tail"] = try await js(h, "const { tailLines } = window.__lazyvtex; return await tailLines(__s, 12)")
                return fail("LV_NATIVE never came back from the native terminal")
            }
            let cellBefore = session.view.cellWidth
            let win = h.webView.window
            let sizeBefore = win?.contentView?.bounds.size ?? .zero
            win?.setContentSize(NSSize(width: 2600, height: 1000))
            PageZoom.set(2.0, persist: false)
            try await Task.sleep(nanoseconds: 1_200_000_000)
            let zoomed = try await js(h, "const r = __s.host.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }") as? [String: Any] ?? [:]
            let zw = CGRect(x: (zoomed["x"] as? Double ?? 0) * 2, y: (zoomed["y"] as? Double ?? 0) * 2, width: (zoomed["w"] as? Double ?? 0) * 2, height: (zoomed["h"] as? Double ?? 0) * 2)
            let zf = session.holder.frame
            let cellRatio = cellBefore > 0 ? session.view.cellWidth / cellBefore : 0
            checks["zoom"] = ["page": NSStringFromRect(zw), "native": NSStringFromRect(zf), "cells": "\(cellBefore)->\(session.view.cellWidth)", "hidden": session.holder.isHidden]
            let zoomOk = zw.width > 0 && !session.holder.isHidden && abs(zf.minX - zw.minX) <= 2 && abs(zf.minY - zw.minY) <= 2 && abs(zf.width - zw.width) <= 3 && abs(zf.height - zw.height) <= 3 && cellRatio > 1.6
            PageZoom.set(1.0, persist: false)
            win?.setContentSize(sizeBefore)
            try await Task.sleep(nanoseconds: 800_000_000)
            checks["zoomReset"] = abs(session.view.cellWidth - cellBefore) < 0.5
            guard zoomOk, checks["zoomReset"] as? Bool == true else { return fail("the native terminal did not follow the page zoom") }
            let center = CGPoint(x: session.holder.frame.midX, y: session.holder.frame.midY)
            checks["hitBefore"] = h.terminalLayer.hitTest(h.terminalLayer.convert(center, to: content)) != nil
            _ = try await js(h, "const { openPalette } = window.__lazyvtex; openPalette(); return true")
            guard await waitFor(h, "document.getElementById('palette-root').children.length > 0") else { return fail("the palette did not open") }
            try await Task.sleep(nanoseconds: 300_000_000)
            checks["occluders"] = h.terminalLayer.occluders.count
            let paletteRect = try await js(h, "const r = document.getElementById('palette-root').firstElementChild.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }") as? [String: Any] ?? [:]
            let pp = CGPoint(x: paletteRect["x"] as? Double ?? 0, y: paletteRect["y"] as? Double ?? 0)
            checks["hitUnderPalette"] = h.terminalLayer.hitTest(h.terminalLayer.convert(pp, to: content)) != nil
            checks["holes"] = session.holder.holes.count
            _ = try await js(h, "const { closePalette } = window.__lazyvtex; closePalette(); return true")
            try await Task.sleep(nanoseconds: 400_000_000)
            checks["occludersAfter"] = h.terminalLayer.occluders.count
            _ = try await js(h, "const { toggleQuick } = window.__lazyvtex; toggleQuick(true); return true")
            guard await waitFor(h, "(() => { const { curEnv, tx } = window.__lazyvtex; return tx(curEnv()).quick && tx(curEnv()).quick.native && tx(curEnv()).quick.rectKey; })()") else { return fail("the quick terminal never got a rect") }
            try await Task.sleep(nanoseconds: 500_000_000)
            let qi = try await js(h, "const { curEnv, tx } = window.__lazyvtex; const q = tx(curEnv()).quick, r = q.host.getBoundingClientRect(), p = document.querySelector('#quick-root .qterm').getBoundingClientRect(); return { id: q.native.id, x: r.left, y: r.top, w: r.width, h: r.height, py: p.top + 12, px: p.left + p.width / 2 }") as? [String: Any] ?? [:]
            guard let qid = qi["id"] as? String, let quick = h.terminals?.session(qid) else { return fail("no native session for the quick terminal") }
            let qWant = CGRect(x: qi["x"] as? Double ?? 0, y: qi["y"] as? Double ?? 0, width: qi["w"] as? Double ?? 0, height: qi["h"] as? Double ?? 0)
            let qFrame = quick.holder.frame
            let inLayer = { (p: CGPoint) in h.terminalLayer.convert(p, to: content) }
            let hitQuick = h.terminalLayer.hitTest(inLayer(CGPoint(x: qFrame.midX, y: qFrame.midY)))
            let hitHeader = h.terminalLayer.hitTest(inLayer(CGPoint(x: qi["px"] as? Double ?? 0, y: qi["py"] as? Double ?? 0)))
            checks["quick"] = ["page": NSStringFromRect(qWant), "native": NSStringFromRect(qFrame), "dockHoles": session.holder.holes.count, "quickHoles": quick.holder.holes.count, "hitQuick": hitQuick.map { $0.isDescendant(of: quick.holder) } ?? false, "hitHeader": hitHeader == nil]
            let quickOk = abs(qFrame.minX - qWant.minX) <= 1 && abs(qFrame.minY - qWant.minY) <= 1 && abs(qFrame.width - qWant.width) <= 2 && !quick.holder.isHidden && session.holder.holes.count > 0 && quick.holder.holes.isEmpty && hitQuick?.isDescendant(of: quick.holder) == true && hitHeader == nil
            guard quickOk else { report["checks"] = checks; return fail("the quick terminal is not on top of the dock terminal") }
            _ = try await js(h, "const { render, toggleQuick } = window.__lazyvtex; toggleQuick(false); render(); return true")
            try await Task.sleep(nanoseconds: 500_000_000)
            checks["quickHidden"] = quick.holder.isHidden && h.terminalLayer.occluders.isEmpty && h.terminals?.session(qid) != nil
            guard checks["quickHidden"] as? Bool == true else { report["checks"] = checks; return fail("hiding the quick terminal did not hide it") }
            _ = try await js(h, "const { closeSession, curEnv, render } = window.__lazyvtex; closeSession(curEnv(), __s); render(); return true")
            try await Task.sleep(nanoseconds: 400_000_000)
            checks["closed"] = h.terminals?.session(id) == nil && session.holder.superview == nil
            report["checks"] = checks
            let ok = checks["hitBefore"] as? Bool == true && (checks["occluders"] as? Int ?? 0) > 0 && checks["hitUnderPalette"] as? Bool == false && checks["occludersAfter"] as? Int == 0 && checks["closed"] as? Bool == true
            finish(ok, "native Ghostty terminal driven from the real page")
        } catch {
            fail("page script failed: \(error)")
        }
    }

    private var host: WebHost?

    private func value(after flag: String) -> String? {
        guard let i = arguments.firstIndex(of: flag), i + 1 < arguments.count else { return nil }
        return arguments[i + 1]
    }

    private func makeHost(home: String) -> WebHost {
        let win = makeWindow()
        win.setContentSize(NSSize(width: 1360, height: 860))
        let h = WebHost(frame: win.contentView?.bounds ?? .zero)
        h.webView.autoresizingMask = [.width, .height]
        win.contentView?.addSubview(h.webView)
        let wb = h.installBridges(window: win, home: home)
        wb.dragHeightChanged = { [weak h] v in h?.webView.dragHeight = v }
        wb.noDragChanged = { [weak h] r in h?.webView.noDrag = r }
        host = h
        return h
    }

    private func bridge() {
        let dir = AppPaths.scratch("bridge").path
        let h = makeHost(home: dir)
        h.schemes.pages["/selftest.html"] = "<!DOCTYPE html><html><body>bridge selftest</body></html>"
        h.onLoad = { [weak self] in
            guard let self else { return }
            h.onLoad = nil
            let script = """
            const d = await window.claude.use('desktop');
            window.__p = "const d = await window.claude.use('deskt";
            const dir = DIR + '/work';
            window.__p = "const dir = DIR + '/work';";
            const r = {};
            r.native = d.native === true;
            window.__p = 'r.native = d.native === true;';
            r.home = await d.os.homedir();
            window.__p = 'r.home = await d.os.homedir();';
            r.platform = await d.os.platform();
            window.__p = 'r.platform = await d.os.platform();';
            await d.fs.mkdir(dir + '/a/b', { recursive: true });
            window.__p = "await d.fs.mkdir(dir + '/a/b', { recursi";
            await d.fs.writeFile(dir + '/a/t.txt', 'hola ñandú');
            window.__p = "await d.fs.writeFile(dir + '/a/t.txt', '";
            r.text = await d.fs.readFile(dir + '/a/t.txt', 'utf8');
            window.__p = "r.text = await d.fs.readFile(dir + '/a/t";
            await d.fs.writeFile(dir + '/a/bin', new Uint8Array([0, 1, 2, 255]));
            window.__p = "await d.fs.writeFile(dir + '/a/bin', new";
            r.b64 = await d.fs.readFile(dir + '/a/bin', 'base64');
            window.__p = "r.b64 = await d.fs.readFile(dir + '/a/bi";
            const st = await d.fs.stat(dir + '/a/t.txt');
            window.__p = "const st = await d.fs.stat(dir + '/a/t.t";
            r.stat = [st.isFile, st.isDirectory, st.size, typeof st.mtimeMs];
            window.__p = 'r.stat = [st.isFile, st.isDirectory, st.';
            r.ls = (await d.fs.readdir(dir + '/a')).map((e) => e.name + ':' + (e.isDirectory ? 'd' : e.isFile ? 'f' : '?'));
            window.__p = "r.ls = (await d.fs.readdir(dir + '/a')).";
            r.exists = [await d.fs.exists(dir + '/a/t.txt'), await d.fs.exists(dir + '/nope')];
            window.__p = "r.exists = [await d.fs.exists(dir + '/a/";
            try { await d.fs.readFile(dir + '/nope', 'utf8'); r.missing = 'no error'; } catch (e) { r.missing = e.message; }
            await d.fs.copyFile(dir + '/a/t.txt', dir + '/a/c.txt');
            window.__p = "await d.fs.copyFile(dir + '/a/t.txt', di";
            r.copy = await d.fs.readFile(dir + '/a/c.txt', 'utf8');
            window.__p = "r.copy = await d.fs.readFile(dir + '/a/c";
            r.real = await d.fs.realpath(dir + '/a/../a/t.txt');
            window.__p = "r.real = await d.fs.realpath(dir + '/a/.";
            const ex = await d.childProcess.exec('printf "$X:%s" "$(pwd)"; echo oops >&2; exit 3', { cwd: dir, env: { X: 'env', PATH: '/usr/bin:/bin' } });
            window.__p = "const ex = await d.childProcess.exec('pr";
            r.exec = [ex.stdout, ex.stderr.trim(), ex.code];
            window.__p = 'r.exec = [ex.stdout, ex.stderr.trim(), e';
            const slow = await d.childProcess.exec('sleep 5', { timeout: 300 });
            window.__p = "const slow = await d.childProcess.exec('";
            r.timeout = [slow.code, /Timed out/.test(slow.stderr)];
            window.__p = 'r.timeout = [slow.code, /Timed out/.test';
            r.spawn = await new Promise((res) => {
              const p = d.childProcess.spawn('/bin/sh', ['-c', 'read x; printf "got:%s" "$x"; echo err >&2; exit 4'], { cwd: dir });
              window.__p = "const p = d.childProcess.spawn('/bin/sh'";
              let o = '', e = '', exit = null;
              p.stdout.on('data', (c) => { o += c; });
              p.stderr.on('data', (c) => { e += c; });
              p.on('exit', (c) => { exit = c; });
              p.on('close', (c) => res([o, e.trim(), c, exit]));
              p.stdin.write('ñandú\\n');
            });
            r.order = await new Promise((res) => {
              const p = d.childProcess.spawn('/bin/cat', [], {});
              let o = '';
              p.stdout.on('data', (c) => { o += c; });
              p.on('close', () => res(o));
              for (let i = 1; i <= 20; i++) p.stdin.write(String(i % 10));
              p.stdin.end();
            });
            r.kill = await new Promise((res) => {
              const p = d.childProcess.spawn('sleep', ['30'], {});
              window.__p = "const p = d.childProcess.spawn('sleep', ";
              p.on('close', (c) => res(c));
              setTimeout(() => p.kill(), 200);
            });
            r.big = await new Promise((res) => {
              const p = d.childProcess.spawn('/bin/sh', ['-c', 'i=0; while [ $i -lt 20000 ]; do echo "línea $i ñ"; i=$((i+1)); done'], {});
              window.__p = "const p = d.childProcess.spawn('/bin/sh'";
              let n = 0, lines = 0, bad = 0;
              p.stdout.on('data', (c) => { n += c.length; lines += (c.match(/\\n/g) || []).length; if (c.includes('\\ufffd')) bad++; });
              p.on('close', () => res([lines, bad]));
            });
            let err = null;
            try { await d.childProcess.spawn('/nonexistent/bin', [], {}).pid; } catch (e) { err = e.message; }
            r.spawnError = !!err;
            window.__p = 'r.spawnError = !!err;';
            r.hotkey = await d.globalShortcut.register('Alt+Shift+F9x', () => {}).then(() => 'registered', (e) => 'refused');
            r.hotkeyOk = await d.globalShortcut.register('Ctrl+Alt+Shift+Cmd+J', () => {});
            await d.globalShortcut.unregisterAll();
            r.tray = await d.tray.set({ title: '2 linking', toolTip: 'test', menu: [{ label: 'Show', click: () => {} }, { type: 'separator' }, { label: 'Sub', submenu: [{ label: 'x', enabled: false }] }] });
            await d.tray.remove();
            r.permissions = await d.permissions.state('full-access');
            window.__p = 'r.permissions = await d.permissions.stat';
            r.install = await d.install.state();
            window.__p = 'r.install = await d.install.state();';
            return JSON.stringify(r);
            """
            h.webView.callAsyncJavaScript(script, arguments: ["DIR": dir], in: nil, in: .page) { result in
                switch result {
                case .failure(let e):
                    self.finish(false, "page script failed: \(e)")
                case .success(let v):
                    guard let s = v as? String, let data = s.data(using: .utf8), let r = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                        return self.finish(false, "bad result \(String(describing: v))")
                    }
                    self.report["result"] = r
                    self.finish(self.checkBridge(r, dir: dir), "bridge calls from the page")
                }
            }
        }
        h.load(path: "/selftest.html")
    }

    private func checkBridge(_ r: [String: Any], dir: String) -> Bool {
        var failed: [String] = []
        func expect(_ name: String, _ ok: Bool) { if !ok { failed.append(name) } }
        let work = dir + "/work"
        expect("native", r["native"] as? Bool == true)
        expect("home", r["home"] as? String == dir)
        expect("platform", r["platform"] as? String == "darwin")
        expect("text", r["text"] as? String == "hola ñandú")
        expect("b64", r["b64"] as? String == "AAEC/w==")
        let st = r["stat"] as? [Any] ?? []
        expect("stat", st.count == 4 && st[0] as? Bool == true && st[1] as? Bool == false && (st[2] as? Int) == "hola ñandú".utf8.count && st[3] as? String == "number")
        expect("ls", (r["ls"] as? [String]) == ["b:d", "bin:f", "t.txt:f"])
        expect("exists", (r["exists"] as? [Bool]) == [true, false])
        expect("missing", (r["missing"] as? String)?.hasPrefix("ENOENT") == true)
        expect("copy", r["copy"] as? String == "hola ñandú")
        expect("real", (r["real"] as? String)?.hasSuffix("/work/a/t.txt") == true)
        let ex = r["exec"] as? [Any] ?? []
        expect("exec", ex.count == 3 && (ex[0] as? String)?.hasPrefix("env:") == true && (ex[0] as? String)?.hasSuffix("/work") == true && ex[1] as? String == "oops" && ex[2] as? Int == 3)
        let to = r["timeout"] as? [Any] ?? []
        expect("timeout", to.count == 2 && to[1] as? Bool == true)
        let sp = r["spawn"] as? [Any] ?? []
        expect("spawn", sp.count == 4 && sp[0] as? String == "got:ñandú" && sp[1] as? String == "err" && sp[2] as? Int == 4 && sp[3] as? Int == 4)
        expect("order", r["order"] as? String == "12345678901234567890")
        expect("kill", r["kill"] is NSNull)
        let big = r["big"] as? [Int] ?? []
        expect("big", big == [20000, 0])
        expect("spawnError", r["spawnError"] as? Bool == true)
        expect("hotkey", r["hotkey"] as? String == "refused")
        expect("hotkeyOk", r["hotkeyOk"] as? Bool == true)
        expect("tray", r["tray"] as? Bool == true)
        expect("permissions", r["permissions"] as? String == "granted")
        expect("install", r["install"] as? String == "installed")
        _ = work
        report["failed"] = failed
        return failed.isEmpty
    }

    private func snapshot() {
        guard let home = ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], !home.isEmpty else {
            return finish(false, "set LAZYVTEX_FAKE_HOME so the snapshot never reads your real VTEX sessions")
        }
        let out = value(after: "--out") ?? (FileManager.default.temporaryDirectory.appendingPathComponent("lazyvtex-snapshot.png").path)
        let wait = Double(value(after: "--wait") ?? "4") ?? 4
        let h = makeHost(home: home)
        h.onLoad = { [weak self] in
            guard let self else { return }
            h.onLoad = nil
            DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
                h.webView.evaluateJavaScript("JSON.stringify({gate: (window.__lazyvtex && window.__lazyvtex.S.gate) ? window.__lazyvtex.S.gate.kind : null, phase: window.__lazyvtex ? window.__lazyvtex.S.phase : null, text: document.body.innerText.slice(0, 400)})") { v, _ in
                    if let s = v as? String { self.report["page"] = s }
                    h.webView.takeSnapshot(with: nil) { image, error in
                        guard let image, let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else {
                            return self.finish(false, "snapshot failed: \(String(describing: error))")
                        }
                        do {
                            try png.write(to: URL(fileURLWithPath: out))
                            self.report["out"] = out
                            self.finish(true, "snapshot written")
                        } catch {
                            self.finish(false, "could not write \(out)")
                        }
                    }
                }
            }
        }
        h.load()
    }

    private func finish(_ ok: Bool, _ message: String) {
        forgetTestSecrets()
        report["ok"] = ok
        report["mode"] = mode
        report["message"] = message
        let data = (try? JSONSerialization.data(withJSONObject: report, options: [.sortedKeys])) ?? Data()
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data("\n".utf8))
        terminal?.close()
        exit(ok ? 0 : 1)
    }

    private func makeWindow() -> NSWindow {
        let win = NSWindow(contentRect: NSRect(x: 80, y: 80, width: 900, height: 520), styleMask: [.titled, .resizable], backing: .buffered, defer: false)
        win.title = "LazyVtex selftest"
        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        window = win
        return win
    }

    private func surface() {
        guard let runtime = GhosttyRuntime.boot(theme: TerminalTheme(), directory: AppPaths.scratch("selftest")) else {
            return finish(false, "Ghostty could not start")
        }
        report["configDiagnostics"] = runtime.config.diagnostics
        let win = makeWindow()
        let view = TerminalSurfaceView(runtime: runtime, launch: TerminalLaunch(command: "/bin/zsh -f", workingDirectory: NSTemporaryDirectory(), env: ["PS1": "lv$ "]))
        view.delegate = self
        view.frame = win.contentView?.bounds ?? .zero
        view.autoresizingMask = [.width, .height]
        win.contentView?.addSubview(view)
        win.makeFirstResponder(view)
        terminal = view
        guard view.surface != nil else { return finish(false, "ghostty_surface_new returned nil") }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) {
            view.sendText("printf 'LV_%s\\n' OK")
            view.pressReturn()
            self.poll(view, until: Date().addingTimeInterval(10))
        }
    }

    private func poll(_ view: TerminalSurfaceView, until deadline: Date) {
        let text = view.readText(screen: false)
        let lines = text.split(separator: "\n").map(String.init)
        if lines.contains(where: { $0.trimmingCharacters(in: .whitespaces) == "LV_OK" }) {
            let g = view.grid
            report["grid"] = "\(g.cols)x\(g.rows)"
            report["tail"] = Array(lines.suffix(4))
            return finish(g.cols > 10 && g.rows > 5, "read LV_OK back from the Ghostty surface")
        }
        if Date() > deadline {
            report["tail"] = Array(lines.suffix(6))
            return finish(false, "LV_OK never appeared")
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self.poll(view, until: deadline) }
    }

    func surfaceTitleChanged(_ view: TerminalSurfaceView, title: String) {}
    func surfaceBell(_ view: TerminalSurfaceView) {}
    func surfaceNotification(_ view: TerminalSurfaceView, title: String, body: String) {}
    func surfaceProgress(_ view: TerminalSurfaceView, state: Int, progress: Int) {}
    func surfaceChildExited(_ view: TerminalSurfaceView, code: Int?) { exitCode = code }
    func surfacePwd(_ view: TerminalSurfaceView, pwd: String) {}
    func surfaceOpenURL(_ view: TerminalSurfaceView, url: String) {}
    func surfaceSizeChanged(_ view: TerminalSurfaceView, cols: Int, rows: Int) {}
    func surfaceFocusChanged(_ view: TerminalSurfaceView, focused: Bool) {}
    func surfaceClosed(_ view: TerminalSurfaceView, processAlive: Bool) {}
}
