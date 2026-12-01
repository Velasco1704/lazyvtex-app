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
