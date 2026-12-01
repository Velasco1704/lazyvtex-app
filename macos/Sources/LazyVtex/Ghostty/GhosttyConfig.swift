import Foundation
import GhosttyKit

struct TerminalTheme {
    var background = "#101214"
    var backgroundOpacity = 1.0
    var foreground = "#d9dee4"
    var cursor = "#c7eeff"
    var selectionBackground = "#3a4a57"
    var selectionForeground = "#fafafa"
    var palette = [
        "#1d242b", "#ff8a94", "#4ade9a", "#fbbf24", "#8fd0ff", "#c4b5fd", "#5eead4", "#d9dee4",
        "#7f8a97", "#ffb3ba", "#86efac", "#fcd34d", "#c7eeff", "#ddd6fe", "#99f6e4", "#fafafa",
    ]
    var fontSize = 13.0
    var fontFamily = ""
    var thicken = true
    var cellHeightPercent = 30

    var look: GhosttyUserLook?

    var effectiveFontSize: Double { look?.fontSize ?? fontSize }

    var effectiveFontFamily: String { look?.fontFamily ?? fontFamily }

    private var session: [String] {
        [
            "term = xterm-256color",
            "shell-integration = none",
            "confirm-close-surface = false",
            "clipboard-read = deny",
            "clipboard-write = allow",
            "clipboard-paste-protection = false",
            "copy-on-select = false",
            "macos-option-as-alt = true",
        ]
    }

    private var shape: [String] {
        [
            "cursor-style-blink = true",
            "window-padding-x = 6",
            "window-padding-y = 4",
            "window-padding-balance = false",
        ]
    }

    private var pointer: [String] { ["mouse-hide-while-typing = false"] }

    private var letters: [String] {
        [
            "font-size = \(fontSize)",
            "font-thicken = \(thicken)",
            "adjust-cell-height = \(cellHeightPercent)%",
            "background = \(background)",
        ]
    }

    private var opacity: [String] { ["background-opacity = \(backgroundOpacity)"] }

    private var colors: [String] {
        [
            "foreground = \(foreground)",
            "cursor-color = \(cursor)",
            "selection-background = \(selectionBackground)",
            "selection-foreground = \(selectionForeground)",
        ]
    }

    private var keys: [String] {
        [
            "keybind = clear",
            "keybind = super+c=copy_to_clipboard",
            "keybind = super+v=paste_from_clipboard",
            "keybind = super+a=select_all",
            "keybind = super+up=scroll_to_top",
            "keybind = super+down=scroll_to_bottom",
            "keybind = shift+page_up=scroll_page_up",
            "keybind = shift+page_down=scroll_page_down",
        ]
    }

    var ownLines: [String] {
        var lines = session + shape + pointer + letters + opacity + colors + keys
        if !fontFamily.isEmpty { lines.append("font-family = \(fontFamily)") }
        for (i, color) in palette.enumerated() { lines.append("palette = \(i)=\(color)") }
        return lines
    }

    var inheritedLines: [String] {
        guard let look, look.found else { return [] }
        let named = look.fontFamily != nil
        let taken = look.lines.filter { named || $0.key != "font-family" }
        var lines = named ? ["font-family = "] : []
        lines += taken.map(\.text)
        if let size = look.fontSize { lines.append("font-size = \(size)") }
        return lines
    }

    var guardLines: [String] { session + pointer + opacity + keys }

    var configText: String {
        let inherited = inheritedLines
        let lines = inherited.isEmpty ? ownLines : ownLines + inherited + guardLines
        return lines.joined(separator: "\n") + "\n"
    }
}

final class GhosttyConfig {
    let raw: ghostty_config_t
    let diagnostics: [String]
    let text: String

    convenience init?(theme: TerminalTheme, directory: URL) {
        self.init(text: theme.configText, directory: directory)
    }

    init?(text composed: String, directory: URL) {
        let file = directory.appendingPathComponent("ghostty.conf")
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try composed.write(to: file, atomically: true, encoding: .utf8)
        } catch {
            return nil
        }
        guard let cfg = ghostty_config_new() else { return nil }
        ghostty_config_load_file(cfg, file.path)
        ghostty_config_finalize(cfg)
        var found: [String] = []
        for i in 0..<ghostty_config_diagnostics_count(cfg) {
            let d = ghostty_config_get_diagnostic(cfg, i)
            if let m = d.message { found.append(String(cString: m)) }
        }
        raw = cfg
        diagnostics = found
        text = composed
    }

    var background: String {
        var color = ghostty_config_color_s()
        let key = "background"
        guard ghostty_config_get(raw, &color, key, UInt(key.utf8.count)) else { return "" }
        return String(format: "#%02x%02x%02x", color.r, color.g, color.b)
    }

    func choice(_ key: String) -> String? {
        var tag: UnsafePointer<CChar>?
        guard ghostty_config_get(raw, &tag, key, UInt(key.utf8.count)), let tag else { return nil }
        return String(cString: tag)
    }

    deinit {
        ghostty_config_free(raw)
    }
}
