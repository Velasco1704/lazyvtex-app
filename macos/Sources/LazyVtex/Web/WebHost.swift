import AppKit
import WebKit

enum WebAssets {
    static var indexURL: URL? {
        let env = ProcessInfo.processInfo.environment
        if let custom = env["LAZYVTEX_HTML"], !custom.isEmpty { return URL(fileURLWithPath: custom) }
        if let bundled = Bundle.main.url(forResource: "index", withExtension: "html") { return bundled }
        var dir = URL(fileURLWithPath: CommandLine.arguments[0]).resolvingSymlinksInPath().deletingLastPathComponent()
        for _ in 0..<6 {
            let candidate = dir.appendingPathComponent("dist/index.html")
            if FileManager.default.fileExists(atPath: candidate.path) { return candidate }
            dir.deleteLastPathComponent()
        }
        return nil
    }

    static var bridgeScript: String {
        let candidates = [
            Bundle.main.url(forResource: "bridge", withExtension: "js"),
            Bundle.main.resourceURL?.appendingPathComponent("LazyVtex_LazyVtex.bundle/bridge.js"),
            Bundle.module.url(forResource: "bridge", withExtension: "js"),
        ]
        for url in candidates.compactMap({ $0 }) {
            if let s = try? String(contentsOf: url, encoding: .utf8) { return s }
        }
        return ""
    }
}

final class AppSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "lazyvtex"
    var pages: [String: String] = [:]

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(BridgeError("No URL")) }
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        var body: Data?
        if let inline = pages[path] {
            body = Data(inline.utf8)
        } else if path == "/index.html", let file = WebAssets.indexURL {
            body = try? Data(contentsOf: file)
        }
        guard let body else {
            let r = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/plain"])!
            task.didReceive(r)
            task.didReceive(Data("Not found".utf8))
            return task.didFinish()
        }
        let headers = ["Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(body)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}
}

final class AppWebView: WKWebView {
    var dragHeight: CGFloat = 0
    var noDrag: [CGRect] = []

    func isDragArea(_ event: NSEvent) -> Bool {
        guard dragHeight > 0 else { return false }
        let p = convert(event.locationInWindow, from: nil)
        let z = max(0.1, pageZoom)
        let page = CGPoint(x: p.x / z, y: (isFlipped ? p.y : bounds.height - p.y) / z)
        guard page.y <= dragHeight else { return false }
        return !noDrag.contains { $0.insetBy(dx: -2, dy: -2).contains(page) }
    }

    override func mouseDown(with event: NSEvent) {
        if isDragArea(event), let window {
            if event.clickCount == 2 { window.zoom(nil) } else { window.performDrag(with: event) }
            return
        }
        super.mouseDown(with: event)
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

@MainActor
final class WebHost: NSObject, WKNavigationDelegate, WKUIDelegate {
    let webView: AppWebView
    let router = BridgeRouter()
    let pump: EventPump
    let schemes = AppSchemeHandler()
    var onLoad: (() -> Void)?
    private(set) var processes: ChildProcessBridge!
    private(set) var terminals: TerminalBridge?
    let terminalLayer = TerminalLayerView()

    func followZoom() {
        PageZoom.observe { [weak self] factor in
            guard let self else { return }
            self.webView.pageZoom = factor
            self.terminals?.applyZoom(factor)
            self.pushZoom()
        }
    }

    private func pushZoom() {
        webView.evaluateJavaScript("document.documentElement.style.setProperty('--zoom', '\(PageZoom.factor)')", completionHandler: nil)
    }

    func installTerminals(in container: NSView) {
        terminalLayer.frame = webView.frame
        terminalLayer.autoresizingMask = [.width, .height]
        container.addSubview(terminalLayer, positioned: .above, relativeTo: webView)
        let bridge = TerminalBridge(layer: terminalLayer, webView: webView, pump: pump)
        terminals = bridge
        router.register(bridge)
    }

    init(frame: NSRect) {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(schemes, forURLScheme: AppSchemeHandler.scheme)
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        let script = WKUserScript(source: WebAssets.bridgeScript, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        config.userContentController.addUserScript(script)
        webView = AppWebView(frame: frame, configuration: config)
        pump = EventPump(webView: webView)
        super.init()
        config.userContentController.addScriptMessageHandler(router, contentWorld: .page, name: "lv")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.setValue(false, forKey: "drawsBackground")
        webView.underPageBackgroundColor = .clear
        if #available(macOS 13.3, *) { webView.isInspectable = true }
    }

    func installBridges(window: NSWindow, home: String) -> WindowBridge {
        let win = WindowBridge(window: window)
        processes = ChildProcessBridge(pump: pump)
        for ns: BridgeNamespace in [FsBridge(), OsBridge(home: home), processes, ShellBridge(), win, TrayBridge(pump: pump), NotificationBridge(), PermissionsBridge(), InstallBridge(), DockBridge(), GlobalShortcutBridge(pump: pump), SecretsBridge()] {
            router.register(ns)
        }
        return win
    }

    func load(path: String = "/index.html") {
        webView.load(URLRequest(url: URL(string: "\(AppSchemeHandler.scheme)://app\(path)")!))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pushZoom()
        onLoad?()
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == AppSchemeHandler.scheme || url.scheme == "about" { return decisionHandler(.allow) }
        if ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? "") { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? "") { NSWorkspace.shared.open(url) }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.runModal()
        completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        completionHandler(panel.runModal() == .OK ? panel.urls : nil)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}
