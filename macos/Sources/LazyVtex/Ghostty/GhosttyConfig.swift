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
    var fontSize = 12.5
    var cellHeightPercent = 30

    var configText: String {
        var lines = [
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
            "font-size = \(fontSize)",
            "adjust-cell-height = \(cellHeightPercent)%",
            "background = \(background)",
            "background-opacity = \(backgroundOpacity)",
            "foreground = \(foreground)",
            "cursor-color = \(cursor)",
            "selection-background = \(selectionBackground)",
            "selection-foreground = \(selectionForeground)",
            "keybind = clear",
            "keybind = super+c=copy_to_clipboard",
            "keybind = super+v=paste_from_clipboard",
            "keybind = super+a=select_all",
            "keybind = super+up=scroll_to_top",
            "keybind = super+down=scroll_to_bottom",
            "keybind = shift+page_up=scroll_page_up",
            "keybind = shift+page_down=scroll_page_down",
        ]
        for (i, color) in palette.enumerated() { lines.append("palette = \(i)=\(color)") }
        return lines.joined(separator: "\n") + "\n"
    }
}

final class GhosttyConfig {
    let raw: ghostty_config_t
    let diagnostics: [String]

    init?(theme: TerminalTheme, directory: URL) {
        let file = directory.appendingPathComponent("ghostty.conf")
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try theme.configText.write(to: file, atomically: true, encoding: .utf8)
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
    }

    deinit {
        ghostty_config_free(raw)
    }
}
