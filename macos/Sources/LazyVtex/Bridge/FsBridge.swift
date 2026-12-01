import Foundation

final class FsBridge: BridgeNamespace {
    let name = "fs"
    private let fm = FileManager.default

    func handle(_ call: BridgeCall) async throws -> Any? {
        let path = try expand(call.string(0))
        return try await Task.detached(priority: .userInitiated) { [self] in
            try self.run(call, path: path)
        }.value
    }

    private func expand(_ p: String) -> String {
        p.hasPrefix("~/") ? NSHomeDirectory() + p.dropFirst(1) : p
    }

    private func missing(_ path: String) -> BridgeError { BridgeError("ENOENT: no such file or directory, \(path)") }

    private func run(_ call: BridgeCall, path: String) throws -> Any? {
        switch call.fn {
        case "readFile":
            guard let data = fm.contents(atPath: path) else {
                var dir: ObjCBool = false
                if fm.fileExists(atPath: path, isDirectory: &dir), dir.boolValue { throw BridgeError("EISDIR: illegal operation on a directory, \(path)") }
                throw missing(path)
            }
            let encoding = call.optString(1) ?? (call.object(1)["encoding"] as? String)
            switch encoding?.lowercased() {
            case "base64": return data.base64EncodedString()
            case "utf8", "utf-8": return String(decoding: data, as: UTF8.self)
            case nil: return BridgeValue.bytes(data)
            default: return String(decoding: data, as: UTF8.self)
            }
        case "writeFile":
            guard let data = BridgeValue.data(call.arg(1)) else { throw BridgeError("fs.writeFile: data must be a string or bytes") }
            let url = URL(fileURLWithPath: path)
            try data.write(to: url, options: .atomic)
            return nil
        case "mkdir":
            let recursive = (call.object(1)["recursive"] as? Bool) ?? false
            var dir: ObjCBool = false
            if fm.fileExists(atPath: path, isDirectory: &dir) {
                if dir.boolValue && recursive { return nil }
                throw BridgeError("EEXIST: file already exists, \(path)")
            }
            try fm.createDirectory(atPath: path, withIntermediateDirectories: recursive)
            return nil
        case "exists":
            return fm.fileExists(atPath: path)
        case "stat":
            guard let attrs = try? fm.attributesOfItem(atPath: (path as NSString).resolvingSymlinksInPath) else { throw missing(path) }
            let type = attrs[.type] as? FileAttributeType
            let size = (attrs[.size] as? NSNumber)?.intValue ?? 0
            let mtime = (attrs[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
            return ["isFile": type == .typeRegular, "isDirectory": type == .typeDirectory, "size": size, "mtimeMs": mtime * 1000]
        case "readdir":
            var dir: ObjCBool = false
            guard fm.fileExists(atPath: path, isDirectory: &dir) else { throw missing(path) }
            guard dir.boolValue else { throw BridgeError("ENOTDIR: not a directory, \(path)") }
            let names = try fm.contentsOfDirectory(atPath: path)
            return names.sorted().map { n -> [String: Any] in
                let full = (path as NSString).appendingPathComponent(n)
                let attrs = try? fm.attributesOfItem(atPath: full)
                let type = attrs?[.type] as? FileAttributeType
                return ["name": n, "isFile": type == .typeRegular, "isDirectory": type == .typeDirectory, "isSymbolicLink": type == .typeSymbolicLink]
            }
        case "realpath":
            guard fm.fileExists(atPath: path) else { throw missing(path) }
            guard let real = realpath(path, nil) else { throw missing(path) }
            defer { free(real) }
            return String(cString: real)
        case "copyFile":
            let dest = try expand(call.string(1))
            guard fm.fileExists(atPath: path) else { throw missing(path) }
            if fm.fileExists(atPath: dest) { try fm.removeItem(atPath: dest) }
            try fm.copyItem(atPath: path, toPath: dest)
            return nil
        case "rm":
            guard fm.fileExists(atPath: path) else {
                if (call.object(1)["force"] as? Bool) == true { return nil }
                throw missing(path)
            }
            try fm.removeItem(atPath: path)
            return nil
        default:
            throw BridgeError("fs.\(call.fn) is not available")
        }
    }
}
