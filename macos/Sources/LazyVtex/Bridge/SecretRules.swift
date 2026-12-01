import Foundation

struct SecretRefusal: LocalizedError, Equatable {
    let reason: String
    init(_ reason: String) { self.reason = reason }
    var errorDescription: String? { reason }
}

enum SecretScheme: Equatable {
    case basic
}

struct SecretBinding: Equatable {
    let name: String
    let title: String
    let host: String
    let scheme: SecretScheme
}

struct SecretCredential: Equatable {
    let label: String
    let secret: String
}

struct SecretHeader: Equatable {
    let name: String
    let value: String
}

struct SecretAsk: Equatable {
    let binding: SecretBinding
    let method: String
    let url: String
    let headers: [SecretHeader]
    let body: String
    let seconds: Int
    let unsaved: SecretCredential?
}

struct SecretPlan: Equatable {
    let arguments: [String]
    let environment: [String: String]
    let configuration: String
    let seconds: Int
    let hidden: [String]
}

enum SecretRules {
    static let service = "com.lazyvtex.desktop.secrets"
    static let curl = "/usr/bin/curl"
    static let arguments = ["-q", "-g", "-sS", "-K", "-"]
    static let environment = ["PATH": "/usr/bin:/bin", "LC_ALL": "C"]
    static let bindings = [SecretBinding(name: "bitbucket", title: "Bitbucket", host: "api.bitbucket.org", scheme: .basic)]
    static let methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]
    static let refusedHeaders: Set<String> = ["authorization", "proxy-authorization", "cookie", "host"]
    static let options: Set<String> = ["url", "request", "head", "max-time", "proto", "proto-redir", "max-redirs", "dump-header", "write-out", "header", "data-binary"]
    static let seconds = 1...60
    static let secondsUnsaid = 30
    static let labelMax = 320
    static let secretMax = 4096
    static let urlMax = 8192
    static let headersMax = 64
    static let headerNameMax = 128
    static let headerValueMax = 8192
    static let bodyMax = 4 << 20
    static let refused = 64
    static let mask = "[redacted]"

    private static let tokenMarks = Set("!#$%&'*+-.^_`|~".utf8)

    static func service(fakeHome: String?, selfTest: Bool, pid: Int32) -> String {
        let isolated = selfTest || !(fakeHome ?? "").isEmpty
        return isolated ? "\(service).selftest.\(pid)" : service
    }

    static func same(_ one: String, _ other: String) -> Bool {
        one.utf8.elementsEqual(other.utf8)
    }

    static func oneLine(_ text: String) -> Bool {
        !text.unicodeScalars.contains { scalar in
            switch scalar.properties.generalCategory {
            case .control, .lineSeparator, .paragraphSeparator: return true
            default: return false
            }
        }
    }

    static func binding(_ name: String) throws -> SecretBinding {
        guard let found = bindings.first(where: { same($0.name, name) }) else { throw SecretRefusal("That account is not one this app keeps") }
        return found
    }

    static func credential(label: String, secret: String, for binding: SecretBinding) throws -> SecretCredential {
        guard !label.unicodeScalars.isEmpty, !secret.unicodeScalars.isEmpty else { throw SecretRefusal("The \(binding.title) account and its token are both needed") }
        guard label.unicodeScalars.count <= labelMax, secret.unicodeScalars.count <= secretMax else { throw SecretRefusal("The \(binding.title) account or its token is too long") }
        guard oneLine(label), oneLine(secret) else { throw SecretRefusal("The \(binding.title) account and its token cannot have a control character") }
        if binding.scheme == .basic, label.unicodeScalars.contains(":") { throw SecretRefusal("The \(binding.title) account cannot have a colon") }
        return SecretCredential(label: label, secret: secret)
    }

    static func method(_ text: String) throws -> String {
        guard let found = methods.first(where: { same($0, text) }) else { throw SecretRefusal("The method must be one of \(methods.joined(separator: ", "))") }
        return found
    }

    static func url(_ text: String, for binding: SecretBinding) throws -> String {
        let bytes = Array(text.utf8)
        let root = "https://\(binding.host)/"
        guard bytes.count <= urlMax else { throw SecretRefusal("The URL is too long") }
        guard bytes.allSatisfy({ $0 > 0x20 && $0 < 0x7F }) else { throw SecretRefusal("The URL must be plain ASCII with no space: anything else must be percent-encoded") }
        guard !bytes.contains(0x5C), !bytes.contains(0x23) else { throw SecretRefusal("The URL cannot have a backslash or a fragment") }
        guard bytes.starts(with: Array(root.utf8)) else { throw SecretRefusal("Only \(root) can be asked with the \(binding.title) account") }
        return text
    }

    private static func isToken(_ byte: UInt8) -> Bool {
        (0x30...0x39).contains(byte) || (0x41...0x5A).contains(byte) || (0x61...0x7A).contains(byte) || tokenMarks.contains(byte)
    }

    static func header(name: String, value: String) throws -> SecretHeader {
        let bytes = Array(name.utf8)
        guard !bytes.isEmpty, bytes.count <= headerNameMax, bytes.allSatisfy(isToken) else { throw SecretRefusal("A header has a name that is not valid") }
        let lowered = String(decoding: bytes.map { (0x41...0x5A).contains($0) ? $0 + 0x20 : $0 }, as: UTF8.self)
        guard !refusedHeaders.contains(where: { same($0, lowered) }) else { throw SecretRefusal("The \(lowered) header belongs to the app and cannot be sent") }
        guard value.unicodeScalars.count <= headerValueMax else { throw SecretRefusal("The \(lowered) header is too long") }
        guard oneLine(value) else { throw SecretRefusal("The \(lowered) header has a control character") }
        return SecretHeader(name: name, value: value)
    }

    static func headers(_ raw: Any?) throws -> [SecretHeader] {
        guard let raw, !(raw is NSNull) else { return [] }
        guard let table = raw as? [String: Any] else { throw SecretRefusal("The headers must be an object of names and text") }
        guard table.count <= headersMax else { throw SecretRefusal("There are too many headers") }
        var taken: [SecretHeader] = []
        for name in table.keys.sorted() {
            let given = table[name]
            guard given is NSNull || given is String else { throw SecretRefusal("A header has a value that is not text") }
            let header = try header(name: name, value: (given as? String) ?? "")
            if !header.value.unicodeScalars.isEmpty { taken.append(header) }
        }
        return taken
    }

    static func timeout(_ raw: Any?) -> Int {
        guard let asked = (raw as? NSNumber)?.doubleValue, !asked.isNaN, !asked.isInfinite else { return secondsUnsaid }
        return Int(min(Double(seconds.upperBound), max(Double(seconds.lowerBound), asked.rounded())))
    }

    private static func text(_ raw: [String: Any], _ key: String) throws -> String {
        guard let found = raw[key] as? String else { throw SecretRefusal("The request needs its \(key) as text") }
        return found
    }

    static func ask(_ raw: [String: Any]) throws -> SecretAsk {
        let binding = try binding(text(raw, "name"))
        let method = try method(text(raw, "method"))
        let url = try url(text(raw, "url"), for: binding)
        let headers = try headers(raw["headers"])
        var body = ""
        if let given = raw["body"], !(given is NSNull) {
            guard let said = given as? String else { throw SecretRefusal("The body must be text") }
            guard said.utf8.count <= bodyMax else { throw SecretRefusal("The body is too long") }
            body = said
        }
        var unsaved: SecretCredential?
        if let given = raw["unsaved"], !(given is NSNull) {
            guard let table = given as? [String: Any], let label = table["label"] as? String, let secret = table["secret"] as? String else { throw SecretRefusal("The \(binding.title) account and its token are both needed") }
            unsaved = try credential(label: label, secret: secret, for: binding)
        }
        return SecretAsk(binding: binding, method: method, url: url, headers: headers, body: body, seconds: timeout(raw["timeout"]), unsaved: unsaved)
    }

    static func authorization(_ credential: SecretCredential, for binding: SecretBinding) -> String {
        switch binding.scheme {
        case .basic: return "Basic " + Data("\(credential.label):\(credential.secret)".utf8).base64EncodedString()
        }
    }

    static func quoted(_ text: String) -> String {
        var out = String.UnicodeScalarView()
        out.append("\"")
        for scalar in text.unicodeScalars {
            if scalar == "\\" || scalar == "\"" { out.append("\\") }
            out.append(scalar)
        }
        out.append("\"")
        return String(out)
    }

    static func plan(_ ask: SecretAsk, credential: SecretCredential, bodyFile: String?) throws -> SecretPlan {
        let secret = authorization(credential, for: ask.binding)
        let wait = min(seconds.upperBound, max(seconds.lowerBound, ask.seconds))
        var lines = [
            "url = " + quoted(ask.url),
            "request = " + quoted(ask.method),
            "max-time = \(wait)",
            "proto = \"=https\"",
            "proto-redir = \"=https\"",
            "max-redirs = 0",
            "dump-header = \"-\"",
            "write-out = \"\\n@@LV %{http_code} %{time_total}\\n\"",
        ]
        if same(ask.method, "HEAD") { lines.append("head") }
        lines += ask.headers.map { "header = " + quoted("\($0.name): \($0.value)") }
        lines.append("header = " + quoted("Authorization: " + secret))
        if let bodyFile { lines.append("data-binary = " + quoted("@" + bodyFile)) }
        guard lines.allSatisfy(oneLine) else { throw SecretRefusal("The request has a control character") }
        let token = secret.split(separator: " ").last.map(String.init) ?? secret
        return SecretPlan(arguments: arguments, environment: environment, configuration: lines.joined(separator: "\n") + "\n", seconds: wait, hidden: [secret, token, credential.secret])
    }

    static func redact(_ data: Data, hiding hidden: [String]) -> String {
        var bytes = Array(data)
        let mask = Array(Self.mask.utf8)
        for word in hidden.map({ Array($0.utf8) }).filter({ !$0.isEmpty }).sorted(by: { $0.count > $1.count }) {
            var kept: [UInt8] = []
            var at = 0
            while at < bytes.count {
                if bytes[at] == word[0], at + word.count <= bytes.count, bytes[at..<(at + word.count)].elementsEqual(word) {
                    kept += mask
                    at += word.count
                } else {
                    kept.append(bytes[at])
                    at += 1
                }
            }
            bytes = kept
        }
        return String(decoding: bytes, as: UTF8.self)
    }
}
