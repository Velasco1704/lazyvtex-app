import AppKit

@MainActor
final class MainWindowController: NSObject, NSWindowDelegate {
    let window: NSWindow
    let host: WebHost
    private var trafficLights: CGPoint?

    nonisolated static var webHome: String {
        let env = ProcessInfo.processInfo.environment
        if let fake = env["LAZYVTEX_FAKE_HOME"], !fake.isEmpty { return fake }
        return NSHomeDirectory()
    }

    init(home: String = MainWindowController.webHome) {
        let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = NSSize(width: min(1360, screen.width), height: min(860, screen.height))
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "LazyVtex"
        window.backgroundColor = .black
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed
        window.setFrameAutosaveName("LazyVtexMain")
        let restored = window.setFrameUsingName("LazyVtexMain")
        UserDefaults.standard.set(restored, forKey: "LVWindowRestored")
        if !restored { window.center() }
        host = WebHost(frame: NSRect(origin: .zero, size: window.contentLayoutRect.size))
        super.init()
        window.delegate = self
        let content = NSView(frame: NSRect(origin: .zero, size: size))
        content.autoresizesSubviews = true
        host.webView.frame = content.bounds
        host.webView.autoresizingMask = [.width, .height]
        content.addSubview(host.webView)
        window.contentView = content
        let bridge = host.installBridges(window: window, home: home)
        if GhosttyRuntime.shared != nil { host.installTerminals(in: content) }
        host.followZoom()
        PageZoom.observe { [weak self] _ in self?.placeTrafficLights() }
        bridge.onTrafficLights = { [weak self] p in
            self?.trafficLights = p
            self?.placeTrafficLights()
        }
        host.webView.dragHeight = 0
        bridge.dragHeightChanged = { [weak self] h in self?.host.webView.dragHeight = h }
        bridge.noDragChanged = { [weak self] rects in self?.host.webView.noDrag = rects }
    }

    func show() {
        host.load()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func placeTrafficLights() {
        guard let p = trafficLights, let close = window.standardWindowButton(.closeButton), let bar = close.superview else { return }
        let center = p.y * min(1, PageZoom.factor)
        var x = p.x
        for kind in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
            guard let b = window.standardWindowButton(kind) else { continue }
            let y = bar.frame.height - center - b.frame.height / 2
            b.setFrameOrigin(NSPoint(x: x, y: y))
            x += b.frame.width + 8
        }
    }

    func windowDidResize(_ notification: Notification) { placeTrafficLights() }
    func windowDidEndLiveResize(_ notification: Notification) { placeTrafficLights() }
    func windowDidExitFullScreen(_ notification: Notification) { placeTrafficLights() }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        sender.orderOut(nil)
        return false
    }
}
