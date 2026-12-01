import Foundation
import WebKit

struct BridgeError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

struct BridgeCall {
    let ns: String
    let fn: String
    let handle: String?
    let args: [Any]

    func arg(_ i: Int) -> Any? {
        guard i < args.count, !(args[i] is NSNull) else { return nil }
        return args[i]
    }

    func string(_ i: Int) throws -> String {
        guard let s = arg(i) as? String else { throw BridgeError("\(ns).\(fn): argument \(i + 1) must be a string") }
        return s
    }

    func optString(_ i: Int) -> String? { arg(i) as? String }

    func object(_ i: Int) -> [String: Any] { (arg(i) as? [String: Any]) ?? [:] }

    func strings(_ i: Int) -> [String] { (arg(i) as? [Any])?.compactMap { $0 as? String } ?? [] }

    func requireHandle() throws -> String {
        guard let handle else { throw BridgeError("\(ns).\(fn) needs a handle") }
        return handle
    }
}

enum BridgeValue {
    static func data(_ v: Any?) -> Data? {
        if let s = v as? String { return Data(s.utf8) }
        if let o = v as? [String: Any], let b = o["$b64"] as? String { return Data(base64Encoded: b) }
        return nil
    }

    static func bytes(_ d: Data) -> [String: Any] { ["$b64": d.base64EncodedString()] }

    static func function(_ v: Any?) -> String? {
        (v as? [String: Any])?["$fn"] as? String
    }
}

protocol BridgeNamespace: AnyObject {
    var name: String { get }
    func handle(_ call: BridgeCall) async throws -> Any?
}

@MainActor
final class EventPump {
    private weak var webView: WKWebView?
    private var queue: [[Any]] = []
    private var queuedBytes = 0
    private var scheduled = false
    private var inFlight = false

    init(webView: WKWebView) {
        self.webView = webView
    }

    nonisolated func emit(_ handle: String, _ event: String, _ payload: [Any] = []) {
        Task { @MainActor in self.enqueue([handle, event, payload]) }
    }

    nonisolated func callFunction(_ id: String, _ payload: [Any] = []) {
        emit(id, "$fn", payload)
    }

    private func enqueue(_ item: [Any]) {
        queue.append(item)
        if let p = item[2] as? [Any], let s = p.first as? String { queuedBytes += s.utf8.count }
        schedule()
    }

    private func schedule() {
        guard !scheduled, !inFlight else { return }
        scheduled = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.008) { [weak self] in self?.flush() }
    }

    private func flush() {
        scheduled = false
        guard let webView, !queue.isEmpty else { return }
        var batch: [[Any]] = []
        var size = 0
        while !queue.isEmpty && (batch.isEmpty || size < 256 * 1024) {
            let item = queue.removeFirst()
            if let p = item[2] as? [Any], let s = p.first as? String { size += s.utf8.count }
            batch.append(item)
        }
        queuedBytes = max(0, queuedBytes - size)
        guard let json = try? JSONSerialization.data(withJSONObject: batch), let text = String(data: json, encoding: .utf8) else { return }
        inFlight = true
        webView.evaluateJavaScript("window.__lv && window.__lv.push(\(text))") { [weak self] _, _ in
            guard let self else { return }
            self.inFlight = false
            if !self.queue.isEmpty { self.schedule() }
        }
    }

    var backlog: Int { queuedBytes }
}

@MainActor
final class BridgeRouter: NSObject, WKScriptMessageHandlerWithReply {
    private var namespaces: [String: BridgeNamespace] = [:]

    func register(_ ns: BridgeNamespace) {
        namespaces[ns.name] = ns
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let ns = body["ns"] as? String, let fn = body["fn"] as? String else {
            replyHandler(nil, "Malformed bridge call")
            return
        }
        let call = BridgeCall(ns: ns, fn: fn, handle: body["h"] as? String, args: (body["a"] as? [Any]) ?? [])
        guard let target = namespaces[ns] else {
            replyHandler(nil, "desktop.\(ns) is not available in this app")
            return
        }
        Task { @MainActor in
            do {
                let value = try await target.handle(call)
                replyHandler(Self.sanitize(value), nil)
            } catch {
                replyHandler(nil, (error as? LocalizedError)?.errorDescription ?? error.localizedDescription)
            }
        }
    }

    static func sanitize(_ v: Any?) -> Any? {
        switch v {
        case nil: return NSNull()
        case let b as Bool: return b
        case let i as Int: return i
        case let d as Double: return d
        case let s as String: return s
        case let a as [Any?]: return a.map { sanitize($0) ?? NSNull() }
        case let a as [Any]: return a.map { sanitize($0) ?? NSNull() }
        case let o as [String: Any?]: return o.mapValues { sanitize($0) ?? NSNull() }
        case let o as [String: Any]: return o.mapValues { sanitize($0) ?? NSNull() }
        default: return v
        }
    }
}
