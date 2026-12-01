import AppKit
import WebKit

@MainActor
final class TerminalSession: TerminalSurfaceDelegate {
    let handle: String
    let holder: TerminalHolder
    let view: TerminalSurfaceView
    let watch: Bool
    let imageDir: String
    private let pump: EventPump
    var lastText = ""
    var lastKey = Date.distantPast
    var visible = false

    init(handle: String, view: TerminalSurfaceView, watch: Bool, imageDir: String, pump: EventPump) {
        self.handle = handle
        self.view = view
        self.watch = watch
        self.imageDir = imageDir
        self.pump = pump
        holder = TerminalHolder(surface: view)
        holder.isHidden = true
        view.delegate = self
    }

    func emit(_ ev: String, _ payload: [String: Any] = [:]) {
        pump.emit(handle, ev, [payload])
    }

    func surfaceTitleChanged(_ view: TerminalSurfaceView, title: String) { emit("title", ["title": title]) }
    func surfaceBell(_ view: TerminalSurfaceView) { emit("bell") }
    func surfaceNotification(_ view: TerminalSurfaceView, title: String, body: String) { emit("notify", ["title": title, "body": body]) }
    func surfaceProgress(_ view: TerminalSurfaceView, state: Int, progress: Int) { emit("progress", ["state": state, "progress": progress]) }
    func surfaceChildExited(_ view: TerminalSurfaceView, code: Int?) { emit("exit", ["code": code as Any]) }
    func surfacePwd(_ view: TerminalSurfaceView, pwd: String) { emit("pwd", ["pwd": pwd]) }
    func surfaceOpenURL(_ view: TerminalSurfaceView, url: String) { emit("openUrl", ["url": url]) }
    func surfaceSizeChanged(_ view: TerminalSurfaceView, cols: Int, rows: Int) { emit("size", ["cols": cols, "rows": rows]) }
    func surfaceFocusChanged(_ view: TerminalSurfaceView, focused: Bool) { emit("focus", ["focused": focused]) }
    func surfaceClosed(_ view: TerminalSurfaceView, processAlive: Bool) {
        if processAlive { emit("exit", ["code": NSNull()]) }
    }
}

@MainActor
final class TerminalBridge: BridgeNamespace {
    let name = "terminal"
    private let layer: TerminalLayerView
    private weak var webView: WKWebView?
    private let pump: EventPump
    private var sessions: [String: TerminalSession] = [:]
    private var poller: Timer?
    private let appShortcuts: Set<String> = ["k", "j", "b", "p", "t"]

    init(layer: TerminalLayerView, webView: WKWebView, pump: EventPump) {
        self.layer = layer
        self.webView = webView
        self.pump = pump
        NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.rereadLook() }
        }
    }

    private var lastLook: [String: Any]?
    private var lookWatcher: String?

    private func rereadLook() {
        guard let lastLook else { return }
        let report = configure(lastLook)
        if let lookWatcher { pump.callFunction(lookWatcher, [report]) }
    }

    var count: Int { sessions.count }

    func session(_ h: String) -> TerminalSession? { sessions[h] }

    nonisolated func handle(_ call: BridgeCall) async throws -> Any? {
        try await MainActor.run { try self.run(call) }
    }

    private func run(_ call: BridgeCall) throws -> Any? {
        switch call.fn {
        case "available":
            return GhosttyRuntime.shared != nil
        case "setOccluders":
            layer.occluders = ((call.arg(0) as? [Any]) ?? []).compactMap { v in Self.rect(v).map { TerminalOccluder(rect: $0, skip: (v as? [String: Any])?["skip"] as? String) } }
            return nil
        case "create":
            return try create(handle: call.requireHandle(), opts: call.object(0))
        case "configure":
            return configure(call.object(0))
        case "fonts":
            return Self.monospaceFamilies()
        case "watchLook":
            lookWatcher = BridgeValue.function(call.arg(0))
            return nil
        default:
            break
        }
        let h = try call.requireHandle()
        guard let s = sessions[h] else {
            if call.fn == "close" { return nil }
            throw BridgeError("This terminal is closed")
        }
        switch call.fn {
        case "setRect":
            guard let r = Self.rect(call.arg(0)) else { return nil }
            let frame = r.integral
            if s.holder.frame != frame { s.holder.frame = frame }
            show(s, true)
            layer.applyOccluders()
            return nil
        case "show":
            show(s, true)
            return nil
        case "hide":
            show(s, false)
            return nil
        case "focus":
            if !s.holder.isHidden { layer.window?.makeFirstResponder(s.view) }
            return nil
        case "blur":
            if layer.window?.firstResponder === s.view, let webView { layer.window?.makeFirstResponder(webView) }
            return nil
        case "text":
            s.view.sendText(try call.string(0))
            return nil
        case "paste":
            s.view.paste(try call.string(0))
            return nil
        case "pressReturn":
            s.view.pressReturn()
            return nil
        case "readText":
            return s.view.readText(screen: (call.object(0)["screen"] as? Bool) ?? false)
        case "close":
            close(s)
            return nil
        default:
            throw BridgeError("terminal.\(call.fn) is not available")
        }
    }

    private static func rect(_ v: Any?) -> CGRect? {
        guard let o = v as? [String: Any] else { return nil }
        func n(_ k: String) -> CGFloat? { (o[k] as? NSNumber).map { CGFloat($0.doubleValue) } }
        guard let x = n("x"), let y = n("y"), let w = n("w") ?? n("width"), let h = n("h") ?? n("height") else { return nil }
        let z = CGFloat(PageZoom.factor)
        return CGRect(x: x * z, y: y * z, width: max(0, w) * z, height: max(0, h) * z)
    }

    private var baseFont = TerminalTheme().fontSize

    func applyZoom(_ factor: Double) {
        for s in sessions.values { s.view.setFontSize(baseFont * factor) }
    }

    static func fontName(_ value: Any?) -> String {
        guard let raw = value as? String else { return "" }
        let name = raw.trimmingCharacters(in: .whitespaces)
        let unsafe = name.unicodeScalars.contains { $0.value < 0x20 || $0.value == 0x7f || "\"'\\".unicodeScalars.contains($0) }
        return name.count > 64 || unsafe ? "" : name
    }

    static func monospaceFamilies() -> [String] {
        var seen = Set<String>()
        for name in NSFontManager.shared.availableFontNames(with: .fixedPitchFontMask) ?? [] {
            guard let family = NSFont(name: name, size: 12)?.familyName, !family.hasPrefix(".") else { continue }
            seen.insert(family)
        }
        return seen.sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    private func configure(_ opts: [String: Any]) -> [String: Any] {
        lastLook = opts
        var theme = TerminalTheme()
        theme.fontFamily = Self.fontName(opts["font"])
        if let size = (opts["fontSize"] as? NSNumber)?.doubleValue, size.isFinite { theme.fontSize = min(20, max(10, size)) }
        if let thicker = opts["thicker"] as? Bool { theme.thicken = thicker }
        let found = GhosttyUserLook.read(home: AppPaths.userHome)
        var offered = theme
        offered.look = found
        if (opts["inherit"] as? Bool) ?? true { theme = offered }
        var report: [String: Any] = [
            "ok": false,
            "found": found.found,
            "theme": found.themeFound ? found.theme : "",
            "missingTheme": found.themeFound ? "" : found.theme,
            "font": offered.effectiveFontFamily,
            "fontSize": offered.effectiveFontSize,
            "background": "",
        ]
        guard let runtime = GhosttyRuntime.shared else { return report }
        let before = runtime.updates
        guard runtime.update(theme: theme) else { return report }
        report["ok"] = true
        report["background"] = runtime.config.background
        if runtime.updates != before || baseFont != theme.effectiveFontSize {
            baseFont = theme.effectiveFontSize
            applyZoom(PageZoom.factor)
        }
        return report
    }

    private func create(handle h: String, opts: [String: Any]) throws -> Any? {
        guard let runtime = GhosttyRuntime.shared else { throw BridgeError("The terminal engine did not start") }
        var env: [String: String] = [:]
        for (k, v) in (opts["env"] as? [String: Any]) ?? [:] { if let s = v as? String { env[k] = s } }
        var launch = TerminalLaunch()
        launch.command = opts["command"] as? String
        launch.workingDirectory = opts["cwd"] as? String
        launch.env = env
        launch.waitAfterCommand = true
        launch.fontSize = Float(baseFont * PageZoom.factor)
        if let fs = opts["fontSize"] as? NSNumber { launch.fontSize = fs.floatValue }
        let view = TerminalSurfaceView(runtime: runtime, launch: launch)
        guard view.surface != nil else { throw BridgeError("Ghostty could not open a terminal") }
        let s = TerminalSession(handle: h, view: view, watch: (opts["watch"] as? Bool) ?? false, imageDir: (opts["imageDir"] as? String) ?? NSTemporaryDirectory(), pump: pump)
        view.keyInterceptor = { [weak self, weak s] event in
            guard let self, let s else { return false }
            return self.intercept(event, session: s)
        }
        s.holder.onDropFiles = { [weak self, weak s] urls in
            guard let self, let s else { return }
            self.dropped(urls, session: s)
        }
        sessions[h] = s
        s.holder.handle = h
        layer.addSubview(s.holder)
        startPolling()
        let g = view.grid
        return ["cols": g.cols, "rows": g.rows]
    }

    private func show(_ s: TerminalSession, _ visible: Bool) {
        guard s.visible != visible || s.holder.isHidden == visible else { return }
        s.visible = visible
        s.holder.isHidden = !visible
        s.view.setVisible(visible)
        if !visible, layer.window?.firstResponder === s.view, let webView { layer.window?.makeFirstResponder(webView) }
    }

    private func close(_ s: TerminalSession) {
        sessions[s.handle] = nil
        if layer.window?.firstResponder === s.view, let webView { layer.window?.makeFirstResponder(webView) }
        s.view.keyInterceptor = nil
        s.view.close()
        s.holder.removeFromSuperview()
        s.emit("dispose")
        if sessions.isEmpty { poller?.invalidate(); poller = nil }
    }

    func closeAll() {
        for s in Array(sessions.values) { close(s) }
    }

    private func intercept(_ event: NSEvent, session s: TerminalSession) -> Bool {
        let mods = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
        if event.keyCode == 0x24 && !s.view.hasMarkedText() { s.emit("enter") }
        if mods.contains(.command) && !mods.contains(.control) && !mods.contains(.option), let key = event.charactersIgnoringModifiers?.lowercased() {
            if appShortcuts.contains(key) {
                forwardToPage(key: key, shift: mods.contains(.shift))
                return true
            }
            if key == "v" && !mods.contains(.shift), pasteImages(into: s) { return true }
        }
        s.lastKey = Date()
        return false
    }

    private func forwardToPage(key: String, shift: Bool) {
        guard let webView else { return }
        layer.window?.makeFirstResponder(webView)
        let js = "document.dispatchEvent(new KeyboardEvent('keydown', { key: '\(key)', code: 'Key\(key.uppercased())', metaKey: true, shiftKey: \(shift), bubbles: true, cancelable: true }))"
        webView.evaluateJavaScript(js)
    }

    private func pasteImages(into s: TerminalSession) -> Bool {
        let board = NSPasteboard.general
        if board.string(forType: .string) != nil {
            let files = (board.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]) ?? []
            let images = files.filter(Self.isImage)
            if images.isEmpty { return false }
            emitImages(images.map { ["path": $0.path, "name": $0.lastPathComponent] }, to: s)
            return true
        }
        let files = (board.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL]) ?? []
        let images = files.filter(Self.isImage)
        if !images.isEmpty {
            emitImages(images.map { ["path": $0.path, "name": $0.lastPathComponent] }, to: s)
            return true
        }
        guard let image = NSImage(pasteboard: board), let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else { return false }
        do {
            try FileManager.default.createDirectory(atPath: s.imageDir, withIntermediateDirectories: true)
            let f = DateFormatter()
            f.dateFormat = "HHmmss"
            let name = "pasted-\(f.string(from: Date())).png"
            let path = (s.imageDir as NSString).appendingPathComponent(String(Int(Date().timeIntervalSince1970 * 1000), radix: 36) + "-" + name)
            try png.write(to: URL(fileURLWithPath: path))
            emitImages([["path": path, "name": name, "bytes": png.count]], to: s)
            return true
        } catch {
            return false
        }
    }

    private static func isImage(_ url: URL) -> Bool {
        ["png", "jpg", "jpeg", "gif", "webp"].contains(url.pathExtension.lowercased())
    }

    private func dropped(_ urls: [URL], session s: TerminalSession) {
        let images = urls.filter(Self.isImage)
        if images.isEmpty {
            s.emit("dropRejected")
            return
        }
        emitImages(images.map { ["path": $0.path, "name": $0.lastPathComponent] }, to: s)
    }

    private func emitImages(_ items: [[String: Any]], to s: TerminalSession) {
        s.emit("images", ["items": items])
    }

    private func startPolling() {
        guard poller == nil else { return }
        poller = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.poll() }
        }
    }

    private func poll() {
        let now = Date()
        for s in sessions.values where s.watch && !s.view.exited {
            let text = s.view.readText(screen: false)
            if text == s.lastText { continue }
            let delta = Self.difference(s.lastText, text)
            s.lastText = text
            if now.timeIntervalSince(s.lastKey) < 0.25 { continue }
            if delta > 0 { s.emit("activity", ["delta": delta]) }
        }
    }

    private static func difference(_ a: String, _ b: String) -> Int {
        let x = Array(a.utf8), y = Array(b.utf8)
        var start = 0
        while start < x.count && start < y.count && x[start] == y[start] { start += 1 }
        var end = 0
        while end < x.count - start && end < y.count - start && x[x.count - 1 - end] == y[y.count - 1 - end] { end += 1 }
        return max(x.count - start - end, y.count - start - end)
    }
}
