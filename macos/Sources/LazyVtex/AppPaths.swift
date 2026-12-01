import Foundation

enum AppPaths {
    static var home: URL {
        if let custom = ProcessInfo.processInfo.environment["LAZYVTEX_NATIVE_HOME"], !custom.isEmpty {
            return URL(fileURLWithPath: custom, isDirectory: true)
        }
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".lazyvtex/native", isDirectory: true)
    }

    static var userHome: URL {
        URL(fileURLWithPath: MainWindowController.webHome, isDirectory: true)
    }

    static func scratch(_ name: String) -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("lazyvtex-\(name)-\(ProcessInfo.processInfo.processIdentifier)", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }
}
