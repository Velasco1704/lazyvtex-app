import AppKit
import UserNotifications

final class OsBridge: BridgeNamespace {
    let name = "os"
    private let home: String

    init(home: String) {
        self.home = home
    }

    func handle(_ call: BridgeCall) async throws -> Any? {
        switch call.fn {
        case "homedir": return home
        case "tmpdir": return (NSTemporaryDirectory() as NSString).standardizingPath
        case "platform": return "darwin"
        default: throw BridgeError("os.\(call.fn) is not available")
        }
    }
}

final class ShellBridge: BridgeNamespace {
    let name = "shell"

    func handle(_ call: BridgeCall) async throws -> Any? {
        let target = try call.string(0)
        switch call.fn {
        case "trashItem":
            let url = URL(fileURLWithPath: target)
            guard FileManager.default.fileExists(atPath: target) else { throw BridgeError("ENOENT: no such file or directory, \(target)") }
            try FileManager.default.trashItem(at: url, resultingItemURL: nil)
            return nil
        case "openPath":
            let ok = await MainActor.run { NSWorkspace.shared.open(URL(fileURLWithPath: target)) }
            if !ok { throw BridgeError("Could not open \(target)") }
            return ""
        case "showItemInFolder":
            await MainActor.run { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: target)]) }
            return nil
        case "openExternal":
            guard let url = URL(string: target), ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? "") else { throw BridgeError("Only web links can be opened") }
            _ = await MainActor.run { NSWorkspace.shared.open(url) }
            return nil
        default:
            throw BridgeError("shell.\(call.fn) is not available")
        }
    }
}

enum DataURL {
    static func image(_ s: String?) -> NSImage? {
        guard let s, s.hasPrefix("data:"), let comma = s.firstIndex(of: ","), s[..<comma].hasSuffix(";base64") else { return nil }
        guard let data = Data(base64Encoded: String(s[s.index(after: comma)...])) else { return nil }
        return NSImage(data: data)
    }
}

@MainActor
final class WindowBridge: BridgeNamespace {
    let name = "window"
    private weak var window: NSWindow?
    var onTrafficLights: ((CGPoint) -> Void)?
    var dragHeightChanged: ((CGFloat) -> Void)?
    var noDragChanged: (([CGRect]) -> Void)?

    init(window: NSWindow) {
        self.window = window
    }

    nonisolated func handle(_ call: BridgeCall) async throws -> Any? {
        try await MainActor.run { try self.run(call) }
    }

    private func run(_ call: BridgeCall) throws -> Any? {
        guard let window else { throw BridgeError("The window is gone") }
        switch call.fn {
        case "show":
            NSApp.activate(ignoringOtherApps: true)
            if window.isMiniaturized { window.deminiaturize(nil) }
            window.makeKeyAndOrderFront(nil)
            return nil
        case "setOptions":
            let o = call.object(0)
            if (o["titleBarStyle"] as? String) == "hiddenInset" || (o["titleBarStyle"] as? String) == "hidden" {
                let frame = window.frame
                window.styleMask.insert(.fullSizeContentView)
                window.setFrame(frame, display: false)
                window.titlebarAppearsTransparent = true
                window.titleVisibility = .hidden
            }
            if let h = o["dragHeight"] as? NSNumber { dragHeightChanged?(CGFloat(h.doubleValue)) }
            let minW = (o["minWidth"] as? NSNumber)?.doubleValue, minH = (o["minHeight"] as? NSNumber)?.doubleValue
            if minW != nil || minH != nil { window.contentMinSize = NSSize(width: minW ?? 0, height: minH ?? 0) }
            if let w = (o["width"] as? NSNumber)?.doubleValue, let h = (o["height"] as? NSNumber)?.doubleValue, !UserDefaults.standard.bool(forKey: "LVWindowRestored") {
                let screen = window.screen?.visibleFrame ?? NSScreen.main?.visibleFrame ?? .zero
                let size = NSSize(width: min(w, screen.width), height: min(h, screen.height))
                window.setContentSize(size)
                window.center()
            }
            if let bg = o["backgroundColor"] as? String, let c = NSColor(hex: bg) { window.backgroundColor = c }
            if let tl = o["trafficLightPosition"] as? [String: Any], let x = (tl["x"] as? NSNumber)?.doubleValue, let y = (tl["y"] as? NSNumber)?.doubleValue {
                onTrafficLights?(CGPoint(x: x, y: y))
            }
            return ["applied": "now", "reloading": false, "options": o]
        case "setNoDrag":
            let rects = ((call.arg(0) as? [Any]) ?? []).compactMap { v -> CGRect? in
                guard let o = v as? [String: Any], let x = (o["x"] as? NSNumber)?.doubleValue, let y = (o["y"] as? NSNumber)?.doubleValue, let w = (o["w"] as? NSNumber)?.doubleValue, let h = (o["h"] as? NSNumber)?.doubleValue else { return nil }
                return CGRect(x: x, y: y, width: w, height: h)
            }
            noDragChanged?(rects)
            return nil
        default:
            throw BridgeError("window.\(call.fn) is not available")
        }
    }
}

extension NSColor {
    convenience init?(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        guard s.count == 6 || s.count == 8, let v = UInt64(s, radix: 16) else { return nil }
        let r, g, b, a: Double
        if s.count == 6 {
            r = Double((v >> 16) & 0xFF) / 255; g = Double((v >> 8) & 0xFF) / 255; b = Double(v & 0xFF) / 255; a = 1
        } else {
            r = Double((v >> 24) & 0xFF) / 255; g = Double((v >> 16) & 0xFF) / 255; b = Double((v >> 8) & 0xFF) / 255; a = Double(v & 0xFF) / 255
        }
        self.init(srgbRed: r, green: g, blue: b, alpha: a)
    }
}

@MainActor
final class TrayBridge: NSObject, BridgeNamespace {
    let name = "tray"
    private let pump: EventPump
    private var item: NSStatusItem?
    private var actions: [NSMenuItem: Any] = [:]

    init(pump: EventPump) {
        self.pump = pump
    }

    nonisolated func handle(_ call: BridgeCall) async throws -> Any? {
        await MainActor.run { self.run(call) }
    }

    private func run(_ call: BridgeCall) -> Any? {
        switch call.fn {
        case "remove":
            if let item { NSStatusBar.system.removeStatusItem(item) }
            item = nil
            return nil
        default:
            let o = call.object(0)
            let status = item ?? NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
            item = status
            let title = (o["title"] as? String) ?? ""
            if let icon = DataURL.image(o["icon"] as? String) {
                icon.size = NSSize(width: 18, height: 18)
                icon.isTemplate = true
                status.button?.image = icon
                status.button?.imagePosition = title.isEmpty ? .imageOnly : .imageLeft
            } else {
                status.button?.image = nil
            }
            status.button?.title = title.isEmpty ? "" : " " + title
            status.button?.toolTip = o["toolTip"] as? String
            actions = [:]
            status.menu = build((o["menu"] as? [Any]) ?? [])
            return true
        }
    }

    private func build(_ items: [Any]) -> NSMenu {
        let menu = NSMenu()
        menu.autoenablesItems = false
        for raw in items {
            guard let o = raw as? [String: Any] else { continue }
            if (o["type"] as? String) == "separator" {
                menu.addItem(.separator())
                continue
            }
            let mi = NSMenuItem(title: (o["label"] as? String) ?? "", action: nil, keyEquivalent: "")
            mi.isEnabled = (o["enabled"] as? Bool) ?? true
            if let sub = o["submenu"] as? [Any] {
                mi.submenu = build(sub)
            } else if let fn = BridgeValue.function(o["click"]) {
                mi.target = self
                mi.action = #selector(clicked(_:))
                actions[mi] = fn
            } else if let href = o["href"] as? String {
                mi.target = self
                mi.action = #selector(clicked(_:))
                actions[mi] = URL(string: href) as Any
            }
            menu.addItem(mi)
        }
        return menu
    }

    @objc private func clicked(_ sender: NSMenuItem) {
        switch actions[sender] {
        case let fn as String: pump.callFunction(fn)
        case let url as URL where ["http", "https"].contains(url.scheme?.lowercased() ?? ""): NSWorkspace.shared.open(url)
        default: break
        }
    }
}

final class NotificationBridge: NSObject, BridgeNamespace, UNUserNotificationCenterDelegate {
    let name = "notification"
    private var authorized: Bool?

    var available: Bool { Bundle.main.bundleIdentifier != nil && Bundle.main.bundleURL.pathExtension == "app" }

    func handle(_ call: BridgeCall) async throws -> Any? {
        let o = call.object(0)
        guard available else { return false }
        let center = UNUserNotificationCenter.current()
        if authorized == nil {
            center.delegate = self
            authorized = (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false
        }
        guard authorized == true else { return false }
        let content = UNMutableNotificationContent()
        content.title = (o["title"] as? String) ?? "LazyVtex"
        content.body = (o["body"] as? String) ?? ""
        content.sound = .default
        try await center.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
        return true
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        await MainActor.run {
            NSApp.activate(ignoringOtherApps: true)
            NSApp.windows.first { $0.isVisible || $0.isMiniaturized }?.makeKeyAndOrderFront(nil)
        }
    }
}

final class PermissionsBridge: BridgeNamespace {
    let name = "permissions"
    private let all = ["full-access": "granted", "notifications": "granted", "menu-bar": "granted", "shortcuts": "granted", "overlay": "unavailable"]

    func handle(_ call: BridgeCall) async throws -> Any? {
        switch call.fn {
        case "state":
            if let n = call.optString(0) { return all[n] ?? "unavailable" }
            return all
        case "request":
            return all
        case "manage":
            if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles") {
                _ = await MainActor.run { NSWorkspace.shared.open(url) }
            }
            return nil
        default:
            throw BridgeError("permissions.\(call.fn) is not available")
        }
    }
}

final class InstallBridge: BridgeNamespace {
    let name = "install"

    func handle(_ call: BridgeCall) async throws -> Any? { "installed" }
}

final class DockBridge: BridgeNamespace {
    let name = "dock"

    func handle(_ call: BridgeCall) async throws -> Any? {
        if Bundle.main.object(forInfoDictionaryKey: "CFBundleIconName") != nil { return ["written": false, "reason": "the app bundle has its own icon"] }
        guard let image = DataURL.image(call.optString(0)) else { return ["written": false] }
        await MainActor.run { NSApp.applicationIconImage = image }
        return ["written": true]
    }
}
