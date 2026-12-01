import Foundation
import Security

struct SecretOutcome {
    let code: Int?
    let stdout: Data
    let stderr: Data
    let timedOut: Bool
}

enum SecretProcess {
    private final class Flag {
        private let lock = NSLock()
        private var raised = false
        func raise() { lock.withLock { raised = true } }
        var isRaised: Bool { lock.withLock { raised } }
    }

    static func run(executable: String, arguments: [String], environment: [String: String], input: Data, seconds: Double) -> SecretOutcome {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = arguments
        process.environment = environment
        let feed = Pipe(), out = Pipe(), err = Pipe()
        process.standardInput = feed
        process.standardOutput = out
        process.standardError = err
        do {
            try process.run()
        } catch {
            return SecretOutcome(code: SecretRules.refused, stdout: Data(), stderr: Data("The request could not be started".utf8), timedOut: false)
        }
        var outData = Data(), errData = Data()
        let streams = DispatchGroup()
        streams.enter()
        DispatchQueue.global().async { outData = out.fileHandleForReading.readDataToEndOfFile(); streams.leave() }
        streams.enter()
        DispatchQueue.global().async { errData = err.fileHandleForReading.readDataToEndOfFile(); streams.leave() }
        let writer = feed.fileHandleForWriting
        _ = fcntl(writer.fileDescriptor, F_SETNOSIGPIPE, 1)
        DispatchQueue.global().async {
            try? writer.write(contentsOf: input)
            try? writer.close()
        }
        let late = Flag()
        DispatchQueue.global().asyncAfter(deadline: .now() + seconds) {
            guard process.isRunning else { return }
            late.raise()
            process.terminate()
        }
        process.waitUntilExit()
        _ = streams.wait(timeout: .now() + 2)
        let code: Int? = process.terminationReason == .uncaughtSignal ? nil : Int(process.terminationStatus)
        return SecretOutcome(code: code, stdout: outData, stderr: errData, timedOut: late.isRaised)
    }
}

enum SecretBody {
    static var folder: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("lazyvtex-secrets-\(ProcessInfo.processInfo.processIdentifier)", isDirectory: true)
    }

    static func write(_ text: String) throws -> URL {
        let refusal = SecretRefusal("The body of the request could not be prepared")
        let files = FileManager.default
        guard (try? files.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])) != nil, (try? files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: folder.path)) != nil else { throw refusal }
        let file = folder.appendingPathComponent("body-\(UUID().uuidString)", isDirectory: false)
        let descriptor = open(file.path, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600)
        guard descriptor >= 0 else { throw refusal }
        let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        guard (try? handle.write(contentsOf: Data(text.utf8))) != nil, (try? handle.close()) != nil else {
            remove(file)
            throw refusal
        }
        return file
    }

    static func remove(_ file: URL) {
        try? FileManager.default.removeItem(at: file)
    }
}

final class SecretStore {
    static let standard = SecretStore(service: SecretRules.service(fakeHome: ProcessInfo.processInfo.environment["LAZYVTEX_FAKE_HOME"], selfTest: CommandLine.arguments.contains("--selftest"), pid: ProcessInfo.processInfo.processIdentifier))
    private static let lock = NSLock()
    private static var asked: Set<String> = []

    static var services: Set<String> { lock.withLock { asked } }

    let service: String

    init(service: String) {
        self.service = service
    }

    private func item(_ name: String) -> [String: Any] {
        Self.lock.withLock { _ = Self.asked.insert(service) }
        return [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: name]
    }

    private static func refusal(_ status: OSStatus) -> SecretRefusal {
        let said = (SecCopyErrorMessageString(status, nil) as String?) ?? "error \(status)"
        return SecretRefusal("The Keychain did not answer: \(said)")
    }

    func read(_ name: String) throws -> SecretCredential? {
        var query = item(name)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = found as? Data else { throw Self.refusal(status) }
        guard let table = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any], let label = table["label"] as? String, let secret = table["secret"] as? String else { return nil }
        return SecretCredential(label: label, secret: secret)
    }

    func write(_ name: String, _ credential: SecretCredential) throws {
        guard let data = try? JSONSerialization.data(withJSONObject: ["label": credential.label, "secret": credential.secret], options: [.sortedKeys]) else { throw SecretRefusal("The credential could not be prepared for the Keychain") }
        var fresh = item(name)
        fresh[kSecValueData as String] = data
        fresh[kSecAttrLabel as String] = "LazyVtex account (\(name))"
        var status = SecItemAdd(fresh as CFDictionary, nil)
        if status == errSecDuplicateItem { status = SecItemUpdate(item(name) as CFDictionary, [kSecValueData as String: data] as CFDictionary) }
        guard status == errSecSuccess else { throw Self.refusal(status) }
    }

    func delete(_ name: String) throws {
        let status = SecItemDelete(item(name) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw Self.refusal(status) }
    }
}

final class SecretsBridge: BridgeNamespace {
    let name = "secrets"
    private let store: SecretStore
    private let run: (SecretPlan) -> SecretOutcome

    init(store: SecretStore = .standard, run: @escaping (SecretPlan) -> SecretOutcome = SecretsBridge.curl) {
        self.store = store
        self.run = run
    }

    static func curl(_ plan: SecretPlan) -> SecretOutcome {
        SecretProcess.run(executable: SecretRules.curl, arguments: plan.arguments, environment: plan.environment, input: Data(plan.configuration.utf8), seconds: Double(plan.seconds + 5))
    }

    func handle(_ call: BridgeCall) async throws -> Any? {
        try await withCheckedThrowingContinuation { (waiting: CheckedContinuation<Any?, Error>) in
            DispatchQueue.global(qos: .userInitiated).async {
                waiting.resume(with: Result { try self.answer(call) })
            }
        }
    }

    func answer(_ call: BridgeCall) throws -> Any? {
        switch call.fn {
        case "status":
            let saved = try stored(SecretRules.binding(call.string(0)))
            return ["saved": saved != nil, "label": saved?.label ?? ""]
        case "save":
            let binding = try SecretRules.binding(call.string(0))
            let given = call.object(1)
            guard let label = given["label"] as? String, let secret = given["secret"] as? String else { throw SecretRefusal("The \(binding.title) account and its token are both needed") }
            try store.write(binding.name, SecretRules.credential(label: label, secret: secret, for: binding))
            return nil
        case "remove":
            try store.delete(SecretRules.binding(call.string(0)).name)
            return nil
        case "request":
            return request(call.object(0))
        default:
            throw BridgeError("secrets.\(call.fn) is not available")
        }
    }

    private func stored(_ binding: SecretBinding) throws -> SecretCredential? {
        guard let kept = try store.read(binding.name) else { return nil }
        return try? SecretRules.credential(label: kept.label, secret: kept.secret, for: binding)
    }

    private func request(_ raw: [String: Any]) -> [String: Any] {
        do {
            let ask = try SecretRules.ask(raw)
            guard let credential = try ask.unsaved ?? stored(ask.binding) else { throw SecretRefusal("No \(ask.binding.title) account is saved") }
            let file = ask.body.isEmpty ? nil : try SecretBody.write(ask.body)
            defer { if let file { SecretBody.remove(file) } }
            let plan = try SecretRules.plan(ask, credential: credential, bodyFile: file?.path)
            let outcome = run(plan)
            let stderr = SecretRules.redact(outcome.stderr, hiding: plan.hidden) + (outcome.timedOut ? "\nTimed out" : "")
            return ["code": outcome.code.map { $0 as Any } ?? NSNull(), "stdout": SecretRules.redact(outcome.stdout, hiding: plan.hidden), "stderr": stderr]
        } catch {
            let reason = (error as? SecretRefusal)?.reason ?? "The request could not be made"
            return ["code": SecretRules.refused, "stdout": "", "stderr": reason]
        }
    }
}
