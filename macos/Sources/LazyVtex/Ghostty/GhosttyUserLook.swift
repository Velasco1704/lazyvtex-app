import Foundation

struct GhosttyLookLine: Equatable {
    let key: String
    let value: String

    var text: String { "\(key) = \(value)" }
}

enum GhosttyLookRules {
    static let keys: Set<String> = [
        "font-family", "font-family-bold", "font-family-italic", "font-family-bold-italic",
        "font-size", "font-feature", "font-thicken",
        "theme", "background", "foreground", "palette",
        "cursor-color", "cursor-text", "cursor-style", "cursor-style-blink", "cursor-opacity",
        "selection-background", "selection-foreground",
        "window-padding-x", "window-padding-y", "window-padding-balance",
        "adjust-cell-height", "adjust-cell-width",
        "minimum-contrast", "bold-is-bright",
    ]
    static let valueMax = 512
    static let nameMax = 128
    static let fileMax = 1 << 20
    static let linesMax = 1024
    static let sizeRange = 4.0...96.0

    private static let blanks = CharacterSet(charactersIn: " \t")
    private static let lineEnds = CharacterSet(charactersIn: " \t\r")

    static func oneLine(_ value: String) -> Bool {
        guard value.unicodeScalars.count <= valueMax else { return false }
        return !value.unicodeScalars.contains { scalar in
            switch scalar.properties.generalCategory {
            case .control, .lineSeparator, .paragraphSeparator: return true
            default: return false
            }
        }
    }

    static func lines(_ text: String) -> [GhosttyLookLine] {
        var taken: [GhosttyLookLine] = []
        for raw in text.unicodeScalars.split(separator: "\n") {
            let line = String(raw).trimmingCharacters(in: lineEnds).unicodeScalars
            guard let first = line.first, first != "#", let cut = line.firstIndex(of: "=") else { continue }
            let key = String(line[..<cut]).trimmingCharacters(in: blanks)
            let value = String(line[line.index(after: cut)...]).trimmingCharacters(in: blanks)
            guard keys.contains(key), oneLine(value) else { continue }
            taken.append(GhosttyLookLine(key: key, value: value))
            if taken.count == linesMax { break }
        }
        return taken
    }

    static func unquoted(_ value: String) -> String {
        let scalars = value.unicodeScalars
        guard scalars.count >= 2, scalars.first == "\"", scalars.last == "\"" else { return value }
        return String(scalars.dropFirst().dropLast())
    }

    static func themeName(_ value: String) -> String? {
        let whole = unquoted(value)
        var name = whole
        if whole.contains(",") || whole.contains(":") {
            var modes: [String: String] = [:]
            for part in whole.split(separator: ",") {
                let bits = part.split(separator: ":", maxSplits: 1).map { $0.trimmingCharacters(in: blanks) }
                if bits.count == 2 { modes[bits[0]] = bits[1] }
            }
            guard let chosen = modes["dark"] ?? modes["light"] else { return nil }
            name = chosen
        }
        name = name.trimmingCharacters(in: blanks)
        let bytes = Array(name.utf8)
        let climbs = zip(bytes, bytes.dropFirst()).contains { $0 == 0x2E && $1 == 0x2E }
        let refused = name.isEmpty || name.count > nameMax || bytes.contains(0x2F) || bytes.contains(0x5C) || climbs
        return refused || !oneLine(name) ? nil : name
    }

    static func size(_ value: String) -> Double? {
        guard let size = Double(unquoted(value)), size.isFinite, sizeRange.contains(size) else { return nil }
        return size
    }
}

struct GhosttyUserLook: Equatable {
    var theme = ""
    var themeFound = false
    var themeLines: [GhosttyLookLine] = []
    var userLines: [GhosttyLookLine] = []

    var found: Bool { !themeLines.isEmpty || !userLines.isEmpty }

    var lines: [GhosttyLookLine] { (themeLines + userLines).filter { $0.key != "font-size" } }

    var fontSize: Double? { (themeLines + userLines).filter { $0.key == "font-size" }.compactMap { GhosttyLookRules.size($0.value) }.last }

    var fontFamily: String? {
        var names: [String] = []
        for line in themeLines + userLines where line.key == "font-family" {
            let name = GhosttyLookRules.unquoted(line.value)
            if name.isEmpty { names.removeAll() } else { names.append(name) }
        }
        return names.first
    }

    static func configFiles(home: URL) -> [URL] {
        let xdg = home.appendingPathComponent(".config/ghostty", isDirectory: true)
        let support = home.appendingPathComponent("Library/Application Support/com.mitchellh.ghostty", isDirectory: true)
        return [xdg, support].flatMap { [$0.appendingPathComponent("config"), $0.appendingPathComponent("config.ghostty")] }
    }

    static func themeFolders(home: URL) -> [URL] {
        var folders = [home.appendingPathComponent(".config/ghostty/themes", isDirectory: true)]
        if let shipped = Bundle.main.resourceURL?.appendingPathComponent("themes", isDirectory: true) { folders.append(shipped) }
        folders.append(URL(fileURLWithPath: "/Applications/Ghostty.app/Contents/Resources/ghostty/themes", isDirectory: true))
        return folders
    }

    static func text(of file: URL) -> String? {
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .fileSizeKey]
        guard let facts = try? file.resolvingSymlinksInPath().resourceValues(forKeys: keys), facts.isRegularFile == true, (facts.fileSize ?? 0) <= GhosttyLookRules.fileMax else { return nil }
        guard let data = try? Data(contentsOf: file) else { return nil }
        let text = String(decoding: data, as: UTF8.self)
        return text.hasPrefix("\u{feff}") ? String(text.dropFirst()) : text
    }

    static func themeFile(_ name: String, in folders: [URL]) -> URL? {
        for folder in folders {
            let file = folder.appendingPathComponent(name, isDirectory: false)
            guard file.standardizedFileURL.deletingLastPathComponent().path == folder.standardizedFileURL.path else { continue }
            if text(of: file) != nil { return file }
        }
        return nil
    }

    static func read(home: URL, themeFolders: [URL]? = nil) -> GhosttyUserLook {
        var look = GhosttyUserLook()
        var asked: String?
        for file in configFiles(home: home) {
            guard let text = text(of: file) else { continue }
            for line in GhosttyLookRules.lines(text) {
                if line.key == "theme" { asked = line.value } else { look.userLines.append(line) }
            }
        }
        guard let asked, let name = GhosttyLookRules.themeName(asked) else { return look }
        look.theme = name
        guard let file = themeFile(name, in: themeFolders ?? Self.themeFolders(home: home)), let text = text(of: file) else { return look }
        look.themeFound = true
        look.themeLines = GhosttyLookRules.lines(text).filter { $0.key != "theme" }
        return look
    }
}
