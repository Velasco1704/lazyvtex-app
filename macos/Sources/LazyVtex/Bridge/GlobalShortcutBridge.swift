import AppKit
import Carbon.HIToolbox

@MainActor
final class GlobalShortcutBridge: BridgeNamespace {
    let name = "globalShortcut"
    private let pump: EventPump
    private var hotkeys: [String: (ref: EventHotKeyRef, id: UInt32, fn: String)] = [:]
    private var nextId: UInt32 = 1
    private var handler: EventHandlerRef?
    private static weak var current: GlobalShortcutBridge?

    private static let keyCodes: [String: Int] = [
        "A": kVK_ANSI_A, "B": kVK_ANSI_B, "C": kVK_ANSI_C, "D": kVK_ANSI_D, "E": kVK_ANSI_E, "F": kVK_ANSI_F, "G": kVK_ANSI_G,
        "H": kVK_ANSI_H, "I": kVK_ANSI_I, "J": kVK_ANSI_J, "K": kVK_ANSI_K, "L": kVK_ANSI_L, "M": kVK_ANSI_M, "N": kVK_ANSI_N,
        "O": kVK_ANSI_O, "P": kVK_ANSI_P, "Q": kVK_ANSI_Q, "R": kVK_ANSI_R, "S": kVK_ANSI_S, "T": kVK_ANSI_T, "U": kVK_ANSI_U,
        "V": kVK_ANSI_V, "W": kVK_ANSI_W, "X": kVK_ANSI_X, "Y": kVK_ANSI_Y, "Z": kVK_ANSI_Z,
        "0": kVK_ANSI_0, "1": kVK_ANSI_1, "2": kVK_ANSI_2, "3": kVK_ANSI_3, "4": kVK_ANSI_4,
        "5": kVK_ANSI_5, "6": kVK_ANSI_6, "7": kVK_ANSI_7, "8": kVK_ANSI_8, "9": kVK_ANSI_9,
        "SPACE": kVK_Space, "RETURN": kVK_Return, "ENTER": kVK_Return, "TAB": kVK_Tab, "ESCAPE": kVK_Escape,
    ]

    init(pump: EventPump) {
        self.pump = pump
        Self.current = self
    }

    nonisolated func handle(_ call: BridgeCall) async throws -> Any? {
        try await MainActor.run { try self.run(call) }
    }

    private func run(_ call: BridgeCall) throws -> Any? {
        switch call.fn {
        case "register":
            let accel = try call.string(0)
            guard let fn = BridgeValue.function(call.arg(1)) else { throw BridgeError("globalShortcut.register needs a function") }
            unregister(accel)
            guard let (code, mods) = Self.parse(accel) else { throw BridgeError("Unknown shortcut \(accel)") }
            installHandler()
            let id = nextId
            nextId += 1
            var ref: EventHotKeyRef?
            let status = RegisterEventHotKey(UInt32(code), mods, EventHotKeyID(signature: OSType(0x4C56544B), id: id), GetApplicationEventTarget(), 0, &ref)
            guard status == noErr, let ref else { return false }
            hotkeys[accel] = (ref, id, fn)
            return true
        case "unregister":
            unregister(try call.string(0))
            return nil
        case "unregisterAll":
            for key in Array(hotkeys.keys) { unregister(key) }
            return nil
        default:
            throw BridgeError("globalShortcut.\(call.fn) is not available")
        }
    }

    private func unregister(_ accel: String) {
        guard let hk = hotkeys.removeValue(forKey: accel) else { return }
        UnregisterEventHotKey(hk.ref)
    }

    private static func parse(_ accel: String) -> (Int, UInt32)? {
        var mods: UInt32 = 0
        var key: String?
        for part in accel.split(separator: "+").map({ $0.trimmingCharacters(in: .whitespaces).uppercased() }) {
            switch part {
            case "ALT", "OPTION": mods |= UInt32(optionKey)
            case "SHIFT": mods |= UInt32(shiftKey)
            case "CTRL", "CONTROL": mods |= UInt32(controlKey)
            case "CMD", "COMMAND", "META", "SUPER", "CMDORCTRL", "COMMANDORCONTROL": mods |= UInt32(cmdKey)
            default: key = part
            }
        }
        guard let key, let code = keyCodes[key] else { return nil }
        return (code, mods)
    }

    private func installHandler() {
        guard handler == nil else { return }
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
            var hk = EventHotKeyID()
            GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &hk)
            let id = hk.id
            DispatchQueue.main.async {
                MainActor.assumeIsolated { GlobalShortcutBridge.current?.fire(id) }
            }
            return noErr
        }, 1, &spec, nil, &handler)
    }

    private func fire(_ id: UInt32) {
        guard let hk = hotkeys.values.first(where: { $0.id == id }) else { return }
        pump.callFunction(hk.fn)
    }
}
