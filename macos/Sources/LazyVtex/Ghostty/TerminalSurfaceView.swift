import AppKit
import GhosttyKit

struct TerminalLaunch {
    var command: String?
    var workingDirectory: String?
    var env: [String: String] = [:]
    var fontSize: Float = 0
    var waitAfterCommand = false
}

@MainActor
protocol TerminalSurfaceDelegate: AnyObject {
    func surfaceTitleChanged(_ view: TerminalSurfaceView, title: String)
    func surfaceBell(_ view: TerminalSurfaceView)
    func surfaceNotification(_ view: TerminalSurfaceView, title: String, body: String)
    func surfaceProgress(_ view: TerminalSurfaceView, state: Int, progress: Int)
    func surfaceChildExited(_ view: TerminalSurfaceView, code: Int?)
    func surfacePwd(_ view: TerminalSurfaceView, pwd: String)
    func surfaceOpenURL(_ view: TerminalSurfaceView, url: String)
    func surfaceSizeChanged(_ view: TerminalSurfaceView, cols: Int, rows: Int)
    func surfaceFocusChanged(_ view: TerminalSurfaceView, focused: Bool)
    func surfaceClosed(_ view: TerminalSurfaceView, processAlive: Bool)
}

final class TerminalSurfaceView: NSView, NSTextInputClient {
    private(set) var surface: ghostty_surface_t?
    weak var delegate: TerminalSurfaceDelegate?
    var keyInterceptor: ((NSEvent) -> Bool)?
    private(set) var focused = false
    private(set) var exited = false
    private var markedText = NSMutableAttributedString()
    private var keyTextAccumulator: [String]?
    private var lastPerformKeyEvent: TimeInterval?
    private var cellSize = CGSize(width: 8, height: 16)
    private var trackingArea: NSTrackingArea?
    private var lastGrid = (0, 0)
    private var cursor: NSCursor = .iBeam

    override var acceptsFirstResponder: Bool { true }
    override var isFlipped: Bool { false }

    init(runtime: GhosttyRuntime, launch: TerminalLaunch) {
        super.init(frame: NSRect(x: 0, y: 0, width: 800, height: 600))
        wantsLayer = true
        var cfg = ghostty_surface_config_new()
        cfg.platform_tag = GHOSTTY_PLATFORM_MACOS
        cfg.platform = ghostty_platform_u(macos: ghostty_platform_macos_s(nsview: Unmanaged.passUnretained(self).toOpaque()))
        cfg.userdata = Unmanaged.passUnretained(self).toOpaque()
        cfg.scale_factor = Double(NSScreen.main?.backingScaleFactor ?? 2)
        cfg.font_size = launch.fontSize
        cfg.wait_after_command = launch.waitAfterCommand
        cfg.context = GHOSTTY_SURFACE_CONTEXT_WINDOW
        let keys = Array(launch.env.keys)
        let cKeys = keys.map { strdup($0) }
        let cValues = keys.map { strdup(launch.env[$0] ?? "") }
        let cCommand = launch.command.map { strdup($0) }
        let cCwd = launch.workingDirectory.map { strdup($0) }
        defer {
            cKeys.forEach { free($0) }
            cValues.forEach { free($0) }
            if let c = cCommand { free(c) }
            if let c = cCwd { free(c) }
        }
        var envs = zip(cKeys, cValues).map { ghostty_env_var_s(key: UnsafePointer($0), value: UnsafePointer($1)) }
        if let c = cCommand { cfg.command = UnsafePointer(c) }
        if let c = cCwd { cfg.working_directory = UnsafePointer(c) }
        surface = envs.withUnsafeMutableBufferPointer { buf -> ghostty_surface_t? in
            cfg.env_vars = buf.baseAddress
            cfg.env_var_count = buf.count
            return ghostty_surface_new(runtime.app, &cfg)
        }
        updateTrackingAreas()
    }

    required init?(coder: NSCoder) { nil }

    deinit {
        if let surface { ghostty_surface_free(surface) }
    }

    func close() {
        guard let s = surface else { return }
        surface = nil
        ghostty_surface_free(s)
        removeFromSuperview()
    }

    var grid: (cols: Int, rows: Int) {
        guard let surface else { return (0, 0) }
        let s = ghostty_surface_size(surface)
        return (Int(s.columns), Int(s.rows))
    }

    var cellWidth: Double {
        guard let surface else { return 0 }
        return Double(ghostty_surface_size(surface).cell_width_px)
    }

    func sendText(_ text: String) {
        guard let surface, !text.isEmpty else { return }
        let len = text.utf8CString.count - 1
        text.withCString { ghostty_surface_text(surface, $0, UInt(len)) }
    }

    @discardableResult
    func setFontSize(_ points: Double) -> Bool {
        guard let surface else { return false }
        let action = String(format: "set_font_size:%.2f", points)
        let len = action.utf8CString.count - 1
        return action.withCString { ghostty_surface_binding_action(surface, $0, UInt(len)) }
    }

    func pressReturn() {
        guard let surface else { return }
        for action in [GHOSTTY_ACTION_PRESS, GHOSTTY_ACTION_RELEASE] {
            var ev = ghostty_input_key_s()
            ev.action = action
            ev.keycode = 0x24
            ev.mods = GHOSTTY_MODS_NONE
            ev.consumed_mods = GHOSTTY_MODS_NONE
            ev.unshifted_codepoint = 13
            if action == GHOSTTY_ACTION_PRESS {
                "\r".withCString { ptr in
                    ev.text = ptr
                    _ = ghostty_surface_key(surface, ev)
                }
            } else {
                _ = ghostty_surface_key(surface, ev)
            }
        }
    }

    func paste(_ text: String) {
        guard let surface, !text.isEmpty else { return }
        let len = text.utf8CString.count - 1
        text.withCString { ghostty_surface_paste_text(surface, $0, UInt(len)) }
    }

    func readText(screen: Bool) -> String {
        guard let surface else { return "" }
        let tag = screen ? GHOSTTY_POINT_SCREEN : GHOSTTY_POINT_VIEWPORT
        let sel = ghostty_selection_s(
            top_left: ghostty_point_s(tag: tag, coord: GHOSTTY_POINT_COORD_TOP_LEFT, x: 0, y: 0),
            bottom_right: ghostty_point_s(tag: tag, coord: GHOSTTY_POINT_COORD_BOTTOM_RIGHT, x: 0, y: 0),
            rectangle: false)
        var text = ghostty_text_s()
        guard ghostty_surface_read_text(surface, sel, &text) else { return "" }
        defer { ghostty_surface_free_text(surface, &text) }
        guard let ptr = text.text else { return "" }
        return String(cString: ptr)
    }

    func setVisible(_ visible: Bool) {
        isHidden = !visible
        if let surface { ghostty_surface_set_occlusion(surface, visible) }
    }

    func handle(action: ghostty_action_s) -> Bool {
        switch action.tag {
        case GHOSTTY_ACTION_SET_TITLE:
            let title = action.action.set_title.title.map { String(cString: $0) } ?? ""
            DispatchQueue.main.async { self.delegate?.surfaceTitleChanged(self, title: title) }
        case GHOSTTY_ACTION_RING_BELL:
            DispatchQueue.main.async { self.delegate?.surfaceBell(self) }
        case GHOSTTY_ACTION_DESKTOP_NOTIFICATION:
            let n = action.action.desktop_notification
            let title = n.title.map { String(cString: $0) } ?? ""
            let body = n.body.map { String(cString: $0) } ?? ""
            DispatchQueue.main.async { self.delegate?.surfaceNotification(self, title: title, body: body) }
        case GHOSTTY_ACTION_PROGRESS_REPORT:
            let p = action.action.progress_report
            let state = Int(p.state.rawValue), progress = Int(p.progress)
            DispatchQueue.main.async { self.delegate?.surfaceProgress(self, state: state, progress: progress) }
        case GHOSTTY_ACTION_SHOW_CHILD_EXITED:
            let code = Int(action.action.child_exited.exit_code)
            DispatchQueue.main.async {
                self.exited = true
                self.delegate?.surfaceChildExited(self, code: code)
            }
        case GHOSTTY_ACTION_PWD:
            let pwd = action.action.pwd.pwd.map { String(cString: $0) } ?? ""
            DispatchQueue.main.async { self.delegate?.surfacePwd(self, pwd: pwd) }
        case GHOSTTY_ACTION_OPEN_URL:
            let u = action.action.open_url
            guard let ptr = u.url else { return true }
            let url = String(decoding: UnsafeRawBufferPointer(start: ptr, count: Int(u.len)), as: UTF8.self)
            DispatchQueue.main.async { self.delegate?.surfaceOpenURL(self, url: url) }
        case GHOSTTY_ACTION_CELL_SIZE:
            let c = action.action.cell_size
            let scale = window?.backingScaleFactor ?? 2
            cellSize = CGSize(width: Double(c.width) / scale, height: Double(c.height) / scale)
        case GHOSTTY_ACTION_MOUSE_SHAPE:
            let shape = action.action.mouse_shape
            DispatchQueue.main.async { self.setCursor(shape) }
        case GHOSTTY_ACTION_RENDER, GHOSTTY_ACTION_MOUSE_VISIBILITY, GHOSTTY_ACTION_MOUSE_OVER_LINK, GHOSTTY_ACTION_RENDERER_HEALTH, GHOSTTY_ACTION_COLOR_CHANGE, GHOSTTY_ACTION_SCROLLBAR, GHOSTTY_ACTION_SELECTION_CHANGED, GHOSTTY_ACTION_INITIAL_SIZE, GHOSTTY_ACTION_SIZE_LIMIT, GHOSTTY_ACTION_KEY_SEQUENCE, GHOSTTY_ACTION_KEY_TABLE, GHOSTTY_ACTION_SECURE_INPUT, GHOSTTY_ACTION_COMMAND_FINISHED, GHOSTTY_ACTION_CONFIG_CHANGE:
            return true
        default:
            return false
        }
        return true
    }

    func surfaceRequestedClose(processAlive: Bool) {
        exited = true
        delegate?.surfaceClosed(self, processAlive: processAlive)
    }

    private func setCursor(_ shape: ghostty_action_mouse_shape_e) {
        switch shape {
        case GHOSTTY_MOUSE_SHAPE_DEFAULT: cursor = .arrow
        case GHOSTTY_MOUSE_SHAPE_POINTER: cursor = .pointingHand
        case GHOSTTY_MOUSE_SHAPE_TEXT: cursor = .iBeam
        case GHOSTTY_MOUSE_SHAPE_CROSSHAIR: cursor = .crosshair
        case GHOSTTY_MOUSE_SHAPE_GRAB: cursor = .openHand
        case GHOSTTY_MOUSE_SHAPE_GRABBING: cursor = .closedHand
        case GHOSTTY_MOUSE_SHAPE_NOT_ALLOWED: cursor = .operationNotAllowed
        case GHOSTTY_MOUSE_SHAPE_EW_RESIZE, GHOSTTY_MOUSE_SHAPE_COL_RESIZE: cursor = .resizeLeftRight
        case GHOSTTY_MOUSE_SHAPE_NS_RESIZE, GHOSTTY_MOUSE_SHAPE_ROW_RESIZE: cursor = .resizeUpDown
        default: cursor = .iBeam
        }
        window?.invalidateCursorRects(for: self)
    }

    override func resetCursorRects() {
        addCursorRect(bounds, cursor: cursor)
    }

    override func setFrameSize(_ newSize: NSSize) {
        super.setFrameSize(newSize)
        pushSize()
    }

    private func pushSize() {
        guard let surface, bounds.width > 1, bounds.height > 1 else { return }
        let px = convertToBacking(bounds.size)
        ghostty_surface_set_size(surface, UInt32(px.width), UInt32(px.height))
        let g = grid
        if g.cols != lastGrid.0 || g.rows != lastGrid.1 {
            lastGrid = (g.cols, g.rows)
            delegate?.surfaceSizeChanged(self, cols: g.cols, rows: g.rows)
        }
    }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        guard let window, let surface else { return }
        if let id = window.screen?.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? UInt32 {
            ghostty_surface_set_display_id(surface, id)
        }
        viewDidChangeBackingProperties()
    }

    override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        guard let window else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        layer?.contentsScale = window.backingScaleFactor
        CATransaction.commit()
        guard let surface, frame.width > 0, frame.height > 0 else { return }
        let fb = convertToBacking(frame)
        ghostty_surface_set_content_scale(surface, fb.width / frame.width, fb.height / frame.height)
        pushSize()
    }

    override func becomeFirstResponder() -> Bool {
        let ok = super.becomeFirstResponder()
        if ok { focusChanged(true) }
        return ok
    }

    override func resignFirstResponder() -> Bool {
        let ok = super.resignFirstResponder()
        if ok { focusChanged(false) }
        return ok
    }

    private func focusChanged(_ value: Bool) {
        guard focused != value else { return }
        focused = value
        if let surface { ghostty_surface_set_focus(surface, value) }
        delegate?.surfaceFocusChanged(self, focused: value)
    }

    override func updateTrackingAreas() {
        if let trackingArea { removeTrackingArea(trackingArea) }
        let area = NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .mouseMoved, .inVisibleRect, .activeAlways], owner: self, userInfo: nil)
        addTrackingArea(area)
        trackingArea = area
        super.updateTrackingAreas()
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        if window?.firstResponder !== self { window?.makeFirstResponder(self) }
        guard let surface else { return }
        _ = ghostty_surface_mouse_button(surface, GHOSTTY_MOUSE_PRESS, GHOSTTY_MOUSE_LEFT, GhosttyInput.mods(event.modifierFlags))
    }

    override func mouseUp(with event: NSEvent) {
        guard let surface else { return }
        _ = ghostty_surface_mouse_button(surface, GHOSTTY_MOUSE_RELEASE, GHOSTTY_MOUSE_LEFT, GhosttyInput.mods(event.modifierFlags))
        ghostty_surface_mouse_pressure(surface, 0, 0)
    }

    override func rightMouseDown(with event: NSEvent) {
        guard let surface, ghostty_surface_mouse_button(surface, GHOSTTY_MOUSE_PRESS, GHOSTTY_MOUSE_RIGHT, GhosttyInput.mods(event.modifierFlags)) else {
            return super.rightMouseDown(with: event)
        }
    }

    override func rightMouseUp(with event: NSEvent) {
        guard let surface, ghostty_surface_mouse_button(surface, GHOSTTY_MOUSE_RELEASE, GHOSTTY_MOUSE_RIGHT, GhosttyInput.mods(event.modifierFlags)) else {
            return super.rightMouseUp(with: event)
        }
    }

    override func otherMouseDown(with event: NSEvent) {
        guard let surface else { return }
        _ = ghostty_surface_mouse_button(surface, GHOSTTY_MOUSE_PRESS, GhosttyInput.mouseButton(event.buttonNumber), GhosttyInput.mods(event.modifierFlags))
    }

    override func otherMouseUp(with event: NSEvent) {
        guard let surface else { return }
        _ = ghostty_surface_mouse_button(surface, GHOSTTY_MOUSE_RELEASE, GhosttyInput.mouseButton(event.buttonNumber), GhosttyInput.mods(event.modifierFlags))
    }

    override func mouseEntered(with event: NSEvent) {
        super.mouseEntered(with: event)
        sendMousePos(event)
    }

    override func mouseExited(with event: NSEvent) {
        guard let surface, NSEvent.pressedMouseButtons == 0 else { return }
        ghostty_surface_mouse_pos(surface, -1, -1, GhosttyInput.mods(event.modifierFlags))
    }

    override func mouseMoved(with event: NSEvent) { sendMousePos(event) }
    override func mouseDragged(with event: NSEvent) { sendMousePos(event) }
    override func rightMouseDragged(with event: NSEvent) { sendMousePos(event) }
    override func otherMouseDragged(with event: NSEvent) { sendMousePos(event) }

    private func sendMousePos(_ event: NSEvent) {
        guard let surface else { return }
        let p = convert(event.locationInWindow, from: nil)
        ghostty_surface_mouse_pos(surface, p.x, frame.height - p.y, GhosttyInput.mods(event.modifierFlags))
    }

    override func scrollWheel(with event: NSEvent) {
        guard let surface else { return }
        var x = event.scrollingDeltaX, y = event.scrollingDeltaY
        let precise = event.hasPreciseScrollingDeltas
        if precise { x *= 2; y *= 2 }
        ghostty_surface_mouse_scroll(surface, x, y, GhosttyInput.scrollMods(precise: precise, phase: event.momentumPhase))
    }

    override func pressureChange(with event: NSEvent) {
        guard let surface else { return }
        ghostty_surface_mouse_pressure(surface, UInt32(event.stage), Double(event.pressure))
    }

    override func keyDown(with event: NSEvent) {
        if let keyInterceptor, keyInterceptor(event) { return }
        guard let surface else {
            interpretKeyEvents([event])
            return
        }
        let translated = GhosttyInput.flags(ghostty_surface_key_translation_mods(surface, GhosttyInput.mods(event.modifierFlags)))
        var mods = event.modifierFlags
        for flag in [NSEvent.ModifierFlags.shift, .control, .option, .command] {
            if translated.contains(flag) { mods.insert(flag) } else { mods.remove(flag) }
        }
        let translationEvent: NSEvent
        if mods == event.modifierFlags {
            translationEvent = event
        } else {
            translationEvent = NSEvent.keyEvent(
                with: event.type, location: event.locationInWindow, modifierFlags: mods, timestamp: event.timestamp,
                windowNumber: event.windowNumber, context: nil, characters: event.characters(byApplyingModifiers: mods) ?? "",
                charactersIgnoringModifiers: event.charactersIgnoringModifiers ?? "", isARepeat: event.isARepeat, keyCode: event.keyCode) ?? event
        }
        let action = event.isARepeat ? GHOSTTY_ACTION_REPEAT : GHOSTTY_ACTION_PRESS
        keyTextAccumulator = []
        defer { keyTextAccumulator = nil }
        let markedBefore = markedText.length > 0
        lastPerformKeyEvent = nil
        interpretKeyEvents([translationEvent])
        syncPreedit(clearIfNeeded: markedBefore)
        let composing = markedText.length > 0 || markedBefore
        if markedBefore, let list = keyTextAccumulator, !list.isEmpty {
            for text in list where !Self.suppress(text, composing: composing) { _ = committedText(action, text: text) }
            return
        }
        if let list = keyTextAccumulator, !list.isEmpty {
            for text in list where !Self.suppress(text, composing: composing) {
                _ = keyAction(action, event: event, translationEvent: translationEvent, text: text)
            }
        } else {
            if Self.suppress(event.characters, composing: composing) { return }
            _ = keyAction(action, event: event, translationEvent: translationEvent, text: translationEvent.ghosttyCharacters, composing: composing)
        }
    }

    override func keyUp(with event: NSEvent) {
        _ = keyAction(GHOSTTY_ACTION_RELEASE, event: event)
    }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        guard event.type == .keyDown, focused else { return false }
        if let keyInterceptor, keyInterceptor(event) { return true }
        if let surface {
            var ev = event.ghosttyKeyEvent(GHOSTTY_ACTION_PRESS)
            var flags = ghostty_binding_flags_e(0)
            let isBinding = (event.characters ?? "").withCString { ptr -> Bool in
                ev.text = ptr
                return ghostty_surface_key_is_binding(surface, ev, &flags)
            }
            if isBinding {
                keyDown(with: event)
                return true
            }
        }
        let equivalent: String
        switch event.charactersIgnoringModifiers {
        case "\r":
            guard event.modifierFlags.contains(.control) else { return false }
            equivalent = "\r"
        case "/":
            guard event.modifierFlags.contains(.control), event.modifierFlags.isDisjoint(with: [.shift, .command, .option]) else { return false }
            equivalent = "_"
        default:
            if event.timestamp == 0 { return false }
            if event.modifierFlags.contains(.command) { return false }
            guard event.modifierFlags.contains(.control) else {
                lastPerformKeyEvent = nil
                return false
            }
            if let last = lastPerformKeyEvent, last == event.timestamp {
                lastPerformKeyEvent = nil
                equivalent = event.characters ?? ""
                break
            }
            lastPerformKeyEvent = event.timestamp
            return false
        }
        guard let final = NSEvent.keyEvent(
            with: .keyDown, location: event.locationInWindow, modifierFlags: event.modifierFlags, timestamp: event.timestamp,
            windowNumber: event.windowNumber, context: nil, characters: equivalent, charactersIgnoringModifiers: equivalent,
            isARepeat: event.isARepeat, keyCode: event.keyCode) else { return false }
        keyDown(with: final)
        return true
    }

    override func flagsChanged(with event: NSEvent) {
        let mod: UInt32
        switch event.keyCode {
        case 0x39: mod = GHOSTTY_MODS_CAPS.rawValue
        case 0x38, 0x3C: mod = GHOSTTY_MODS_SHIFT.rawValue
        case 0x3B, 0x3E: mod = GHOSTTY_MODS_CTRL.rawValue
        case 0x3A, 0x3D: mod = GHOSTTY_MODS_ALT.rawValue
        case 0x37, 0x36: mod = GHOSTTY_MODS_SUPER.rawValue
        default: return
        }
        if hasMarkedText() { return }
        let mods = GhosttyInput.mods(event.modifierFlags)
        var action = GHOSTTY_ACTION_RELEASE
        if mods.rawValue & mod != 0 {
            let raw = event.modifierFlags.rawValue
            let side: Bool
            switch event.keyCode {
            case 0x3C: side = raw & UInt(NX_DEVICERSHIFTKEYMASK) != 0
            case 0x3E: side = raw & UInt(NX_DEVICERCTLKEYMASK) != 0
            case 0x3D: side = raw & UInt(NX_DEVICERALTKEYMASK) != 0
            case 0x36: side = raw & UInt(NX_DEVICERCMDKEYMASK) != 0
            default: side = true
            }
            if side { action = GHOSTTY_ACTION_PRESS }
        }
        _ = keyAction(action, event: event)
    }

    private func keyAction(_ action: ghostty_input_action_e, event: NSEvent, translationEvent: NSEvent? = nil, text: String? = nil, composing: Bool = false) -> Bool {
        guard let surface else { return false }
        var ev = event.ghosttyKeyEvent(action, translationMods: translationEvent?.modifierFlags)
        ev.composing = composing
        if let text = text?.keyEventText {
            return text.withCString { ptr in
                ev.text = ptr
                return ghostty_surface_key(surface, ev)
            }
        }
        return ghostty_surface_key(surface, ev)
    }

    private func committedText(_ action: ghostty_input_action_e, text: String) -> Bool {
        guard let surface else { return false }
        var ev = ghostty_input_key_s()
        ev.action = action
        ev.mods = GHOSTTY_MODS_NONE
        ev.consumed_mods = GHOSTTY_MODS_NONE
        return text.withCString { ptr in
            ev.text = ptr
            return ghostty_surface_key(surface, ev)
        }
    }

    private static func suppress(_ text: String?, composing: Bool) -> Bool {
        guard composing, let text else { return false }
        let scalars = text.unicodeScalars
        guard let first = scalars.first, scalars.index(after: scalars.startIndex) == scalars.endIndex else { return false }
        return first.value < 0x20
    }

    private func syncPreedit(clearIfNeeded: Bool = true) {
        guard let surface else { return }
        if markedText.length > 0 {
            let str = markedText.string
            let len = str.utf8CString.count - 1
            if len > 0 { str.withCString { ghostty_surface_preedit(surface, $0, UInt(len)) } }
        } else if clearIfNeeded {
            ghostty_surface_preedit(surface, nil, 0)
        }
    }

    func hasMarkedText() -> Bool { markedText.length > 0 }

    func markedRange() -> NSRange {
        markedText.length > 0 ? NSRange(location: 0, length: markedText.length) : NSRange(location: NSNotFound, length: 0)
    }

    func selectedRange() -> NSRange {
        guard let surface else { return NSRange(location: NSNotFound, length: 0) }
        var text = ghostty_text_s()
        guard ghostty_surface_read_selection(surface, &text) else { return NSRange(location: NSNotFound, length: 0) }
        defer { ghostty_surface_free_text(surface, &text) }
        return NSRange(location: Int(text.offset_start), length: Int(text.offset_len))
    }

    func setMarkedText(_ string: Any, selectedRange: NSRange, replacementRange: NSRange) {
        if let v = string as? NSAttributedString { markedText = NSMutableAttributedString(attributedString: v) }
        else if let v = string as? String { markedText = NSMutableAttributedString(string: v) }
        if keyTextAccumulator == nil { syncPreedit() }
    }

    func unmarkText() {
        guard markedText.length > 0 else { return }
        markedText.mutableString.setString("")
        syncPreedit()
    }

    func validAttributesForMarkedText() -> [NSAttributedString.Key] { [] }

    func attributedSubstring(forProposedRange range: NSRange, actualRange: NSRangePointer?) -> NSAttributedString? { nil }

    func characterIndex(for point: NSPoint) -> Int { 0 }

    func firstRect(forCharacterRange range: NSRange, actualRange: NSRangePointer?) -> NSRect {
        guard let surface else { return NSRect(origin: frame.origin, size: .zero) }
        var x = 0.0, y = 0.0, w = Double(cellSize.width), h = Double(cellSize.height)
        ghostty_surface_ime_point(surface, &x, &y, &w, &h)
        if range.length == 0, w > 0 {
            w = 0
            x += Double(cellSize.width) * Double(range.location + range.length)
        }
        let viewRect = NSRect(x: x, y: frame.size.height - y, width: w, height: max(h, Double(cellSize.height)))
        let winRect = convert(viewRect, to: nil)
        return window?.convertToScreen(winRect) ?? winRect
    }

    func insertText(_ string: Any, replacementRange: NSRange) {
        guard NSApp.currentEvent != nil else { return }
        let chars: String
        if let v = string as? NSAttributedString { chars = v.string } else if let v = string as? String { chars = v } else { return }
        unmarkText()
        if keyTextAccumulator != nil {
            keyTextAccumulator?.append(chars)
            return
        }
        if !chars.isEmpty { _ = committedText(GHOSTTY_ACTION_PRESS, text: chars) }
    }

    override func doCommand(by selector: Selector) {
        if let last = lastPerformKeyEvent, let current = NSApp.currentEvent, last == current.timestamp {
            NSApp.sendEvent(current)
        }
    }
}
