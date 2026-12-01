import AppKit
import GhosttyKit
import UniformTypeIdentifiers

final class GhosttyRuntime {
    static private(set) var shared: GhosttyRuntime?

    let app: ghostty_app_t
    private(set) var config: GhosttyConfig
    private(set) var updates = 0
    private let directory: URL

    static func boot(theme: TerminalTheme, directory: URL) -> GhosttyRuntime? {
        if let shared { return shared }
        if ghostty_init(UInt(CommandLine.argc), CommandLine.unsafeArgv) != GHOSTTY_SUCCESS { return nil }
        guard let config = GhosttyConfig(theme: theme, directory: directory) else { return nil }
        guard let runtime = GhosttyRuntime(config: config, directory: directory) else { return nil }
        shared = runtime
        return runtime
    }

    private init?(config: GhosttyConfig, directory: URL) {
        self.config = config
        self.directory = directory
        var rt = ghostty_runtime_config_s(
            userdata: nil,
            supports_selection_clipboard: false,
            wakeup_cb: { _ in DispatchQueue.main.async { GhosttyRuntime.shared?.tick() } },
            action_cb: { _, target, action in GhosttyRuntime.handle(target: target, action: action) },
            read_clipboard_cb: { userdata, location, state, mimes, count, list in
                GhosttyRuntime.readClipboard(userdata, location: location, state: state, mimes: mimes, count: count, list: list)
            },
            confirm_read_clipboard_cb: { userdata, confirm, state, request in
                GhosttyRuntime.confirmReadClipboard(userdata, confirm: confirm, state: state, request: request)
            },
            write_clipboard_cb: { _, location, content, count, _ in
                GhosttyRuntime.writeClipboard(location: location, content: content, count: count)
            },
            close_surface_cb: { userdata, alive in
                guard let view = GhosttyRuntime.view(userdata) else { return }
                DispatchQueue.main.async { view.surfaceRequestedClose(processAlive: alive) }
            }
        )
        guard let app = ghostty_app_new(&rt, config.raw) else { return nil }
        self.app = app
        ghostty_app_set_focus(app, NSApp.isActive)
        let center = NotificationCenter.default
        center.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [app] _ in ghostty_app_set_focus(app, true) }
        center.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: .main) { [app] _ in ghostty_app_set_focus(app, false) }
        center.addObserver(forName: NSTextInputContext.keyboardSelectionDidChangeNotification, object: nil, queue: .main) { [app] _ in ghostty_app_keyboard_changed(app) }
    }

    @discardableResult
    func update(theme: TerminalTheme) -> Bool {
        if theme.configText == config.text { return true }
        guard let next = GhosttyConfig(theme: theme, directory: directory) else { return false }
        ghostty_app_update_config(app, next.raw)
        config = next
        updates += 1
        return true
    }

    func tick() {
        ghostty_app_tick(app)
    }

    static func view(_ userdata: UnsafeMutableRawPointer?) -> TerminalSurfaceView? {
        guard let userdata else { return nil }
        return Unmanaged<TerminalSurfaceView>.fromOpaque(userdata).takeUnretainedValue()
    }

    static func view(surface: ghostty_surface_t?) -> TerminalSurfaceView? {
        guard let surface else { return nil }
        return view(ghostty_surface_userdata(surface))
    }

    static func handle(target: ghostty_target_s, action: ghostty_action_s) -> Bool {
        guard target.tag == GHOSTTY_TARGET_SURFACE, let view = view(surface: target.target.surface) else {
            switch action.tag {
            case GHOSTTY_ACTION_QUIT, GHOSTTY_ACTION_NEW_WINDOW, GHOSTTY_ACTION_NEW_TAB, GHOSTTY_ACTION_CLOSE_ALL_WINDOWS, GHOSTTY_ACTION_OPEN_CONFIG, GHOSTTY_ACTION_RELOAD_CONFIG:
                return true
            default:
                return false
            }
        }
        return view.handle(action: action)
    }

    static func pasteboard(_ location: ghostty_clipboard_e) -> NSPasteboard? {
        location == GHOSTTY_CLIPBOARD_STANDARD ? .general : nil
    }

    static func pasteboardType(mime: String) -> NSPasteboard.PasteboardType? {
        if mime == "text/plain" || mime.hasPrefix("text/plain;") { return .string }
        guard let type = UTType(mimeType: mime) else { return nil }
        return NSPasteboard.PasteboardType(type.identifier)
    }

    static func readClipboard(_ userdata: UnsafeMutableRawPointer?, location: ghostty_clipboard_e, state: UnsafeMutableRawPointer?, mimes: UnsafePointer<UnsafePointer<CChar>?>?, count: Int, list: Bool) -> ghostty_clipboard_read_result_e {
        guard let view = view(userdata), let surface = view.surface, let board = pasteboard(location) else { return GHOSTTY_CLIPBOARD_READ_UNSUPPORTED }
        var contents: [(String, Data)] = []
        var seen = Set<String>()
        if let mimes {
            for i in 0..<count {
                guard let ptr = mimes[i] else { continue }
                let mime = String(cString: ptr)
                guard seen.insert(mime).inserted, let type = pasteboardType(mime: mime) else { continue }
                if type == .string, let text = board.string(forType: .string) {
                    contents.append((mime, Data(text.utf8)))
                } else if let data = board.data(forType: type) {
                    contents.append((mime, data))
                }
            }
        }
        var available: [String] = []
        if list {
            for type in board.types ?? [] {
                if type == .string { available.append("text/plain") } else if let mime = UTType(type.rawValue)?.preferredMIMEType { available.append(mime) }
            }
        }
        if contents.isEmpty && !list { return GHOSTTY_CLIPBOARD_READ_UNAVAILABLE }
        complete(surface, contents: contents, available: available, state: state, confirmed: false)
        return GHOSTTY_CLIPBOARD_READ_STARTED
    }

    static func confirmReadClipboard(_ userdata: UnsafeMutableRawPointer?, confirm: UnsafePointer<ghostty_clipboard_confirm_s>?, state: UnsafeMutableRawPointer?, request: ghostty_clipboard_request_e) {
        guard let view = view(userdata), let surface = view.surface else { return }
        guard request == GHOSTTY_CLIPBOARD_REQUEST_PASTE, let confirm else {
            ghostty_surface_deny_clipboard_request(surface, state)
            return
        }
        var done = ghostty_clipboard_complete_s(
            contents: confirm.pointee.contents,
            contents_len: confirm.pointee.contents_len,
            available: confirm.pointee.available,
            available_len: confirm.pointee.available_len,
            confirmed: true,
            remember: false)
        ghostty_surface_complete_clipboard_request(surface, &done, state)
    }

    static func complete(_ surface: ghostty_surface_t, contents: [(String, Data)], available: [String], state: UnsafeMutableRawPointer?, confirmed: Bool) {
        var strings: [UnsafeMutablePointer<CChar>] = []
        var buffers: [UnsafeMutableRawPointer] = []
        defer {
            strings.forEach { free($0) }
            buffers.forEach { $0.deallocate() }
        }
        var items: [ghostty_clipboard_content_s] = []
        for (mime, data) in contents {
            guard let m = strdup(mime) else { continue }
            strings.append(m)
            let buf = UnsafeMutableRawPointer.allocate(byteCount: max(data.count, 1), alignment: 1)
            buffers.append(buf)
            data.withUnsafeBytes { src in if let base = src.baseAddress { buf.copyMemory(from: base, byteCount: src.count) } }
            items.append(ghostty_clipboard_content_s(mime: m, data: buf.assumingMemoryBound(to: CChar.self), len: data.count))
        }
        var avail: [UnsafePointer<CChar>?] = []
        for mime in available {
            guard let m = strdup(mime) else { continue }
            strings.append(m)
            avail.append(UnsafePointer(m))
        }
        items.withUnsafeBufferPointer { itemPtr in
            avail.withUnsafeBufferPointer { availPtr in
                var done = ghostty_clipboard_complete_s(
                    contents: itemPtr.baseAddress,
                    contents_len: itemPtr.count,
                    available: availPtr.baseAddress,
                    available_len: availPtr.count,
                    confirmed: confirmed,
                    remember: false)
                ghostty_surface_complete_clipboard_request(surface, &done, state)
            }
        }
    }

    static func writeClipboard(location: ghostty_clipboard_e, content: UnsafePointer<ghostty_clipboard_content_s>?, count: Int) {
        guard let board = pasteboard(location), let content, count > 0 else { return }
        var pairs: [(NSPasteboard.PasteboardType, Data)] = []
        for i in 0..<count {
            let item = content[i]
            guard let mimePtr = item.mime, let type = pasteboardType(mime: String(cString: mimePtr)) else { continue }
            let data = item.data.map { Data(bytes: $0, count: item.len) } ?? Data()
            pairs.append((type, data))
        }
        guard !pairs.isEmpty else { return }
        DispatchQueue.main.async {
            board.declareTypes(pairs.map { $0.0 }, owner: nil)
            for (type, data) in pairs { board.setData(data, forType: type) }
        }
    }
}
