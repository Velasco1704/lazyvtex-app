import Foundation

final class Utf8Stream {
    private var carry = Data()

    func decode(_ chunk: Data) -> String {
        var data = carry
        data.append(chunk)
        var cut = data.count
        var back = 0
        while back < 4 && cut - back - 1 >= 0 {
            let b = data[data.startIndex + cut - back - 1]
            if b & 0x80 == 0 { break }
            if b & 0xC0 == 0xC0 {
                let need = b & 0xF0 == 0xF0 ? 4 : b & 0xE0 == 0xE0 ? 3 : 2
                if back + 1 < need { cut -= back + 1 }
                break
            }
            back += 1
        }
        carry = data.subdata(in: data.startIndex + cut..<data.endIndex)
        return String(decoding: data.subdata(in: data.startIndex..<data.startIndex + cut), as: UTF8.self)
    }

    func finish() -> String {
        defer { carry = Data() }
        return carry.isEmpty ? "" : String(decoding: carry, as: UTF8.self)
    }
}

enum ProcessSetup {
    static func make(cmd: String, args: [String], opts: [String: Any], shell: Bool) -> Process {
        let p = Process()
        let env = (opts["env"] as? [String: Any])?.compactMapValues { v -> String? in
            if let s = v as? String { return s }
            if let n = v as? NSNumber { return n.stringValue }
            return nil
        } ?? ProcessInfo.processInfo.environment
        if shell {
            p.executableURL = URL(fileURLWithPath: "/bin/sh")
            p.arguments = ["-c", ([cmd] + args).joined(separator: " ")]
        } else if cmd.contains("/") {
            p.executableURL = URL(fileURLWithPath: cmd)
            p.arguments = args
        } else {
            p.executableURL = URL(fileURLWithPath: "/usr/bin/env")
            p.arguments = [cmd] + args
        }
        p.environment = env
        if let cwd = opts["cwd"] as? String, !cwd.isEmpty { p.currentDirectoryURL = URL(fileURLWithPath: cwd, isDirectory: true) }
        return p
    }

    static func signal(_ name: String?) -> Int32 {
        switch (name ?? "SIGTERM").uppercased() {
        case "SIGINT", "INT": return SIGINT
        case "SIGKILL", "KILL": return SIGKILL
        case "SIGHUP", "HUP": return SIGHUP
        case "SIGQUIT", "QUIT": return SIGQUIT
        default: return SIGTERM
        }
    }

    static func exitCode(_ p: Process) -> Any {
        p.terminationReason == .uncaughtSignal ? NSNull() : Int(p.terminationStatus)
    }
}

final class SpawnedProcess {
    let handle: String
    let process: Process
    let stdin = Pipe()
    let stdout = Pipe()
    let stderr = Pipe()
    private let outText = Utf8Stream()
    private let errText = Utf8Stream()
    private let lock = NSLock()
    private var openStreams = 2
    private var exited = false

    init(handle: String, process: Process) {
        self.handle = handle
        self.process = process
        process.standardInput = stdin
        process.standardOutput = stdout
        process.standardError = stderr
    }

    func start(pump: EventPump, done: @escaping () -> Void) throws {
        let h = handle
        stdout.fileHandleForReading.readabilityHandler = { [weak self] fh in
            guard let self else { return }
            let chunk = fh.availableData
            if chunk.isEmpty {
                fh.readabilityHandler = nil
                let rest = self.outText.finish()
                if !rest.isEmpty { pump.emit(h, "stdout", [rest]) }
                self.streamClosed(pump: pump, done: done)
            } else {
                let text = self.outText.decode(chunk)
                if !text.isEmpty { pump.emit(h, "stdout", [text]) }
            }
        }
        stderr.fileHandleForReading.readabilityHandler = { [weak self] fh in
            guard let self else { return }
            let chunk = fh.availableData
            if chunk.isEmpty {
                fh.readabilityHandler = nil
                let rest = self.errText.finish()
                if !rest.isEmpty { pump.emit(h, "stderr", [rest]) }
                self.streamClosed(pump: pump, done: done)
            } else {
                let text = self.errText.decode(chunk)
                if !text.isEmpty { pump.emit(h, "stderr", [text]) }
            }
        }
        process.terminationHandler = { [weak self] p in
            pump.emit(h, "exit", [ProcessSetup.exitCode(p), NSNull()])
            self?.markExited(pump: pump, done: done)
        }
        try process.run()
    }

    private func streamClosed(pump: EventPump, done: @escaping () -> Void) {
        lock.lock()
        openStreams -= 1
        let finished = openStreams == 0 && exited
        lock.unlock()
        if finished { close(pump: pump, done: done) }
    }

    private func markExited(pump: EventPump, done: @escaping () -> Void) {
        lock.lock()
        exited = true
        let finished = openStreams == 0
        lock.unlock()
        if finished { close(pump: pump, done: done) }
        DispatchQueue.global().asyncAfter(deadline: .now() + 2) { [weak self] in
            guard let self else { return }
            self.lock.lock()
            let stuck = self.openStreams > 0
            self.openStreams = 0
            self.lock.unlock()
            if stuck {
                self.stdout.fileHandleForReading.readabilityHandler = nil
                self.stderr.fileHandleForReading.readabilityHandler = nil
                self.close(pump: pump, done: done)
            }
        }
    }

    private var closed = false
    private func close(pump: EventPump, done: @escaping () -> Void) {
        lock.lock()
        if closed { lock.unlock(); return }
        closed = true
        lock.unlock()
        pump.emit(handle, "close", [ProcessSetup.exitCode(process), NSNull()])
        done()
    }

    func write(_ data: Data) throws {
        try stdin.fileHandleForWriting.write(contentsOf: data)
    }

    func endInput() {
        try? stdin.fileHandleForWriting.close()
    }

    func kill(_ signal: Int32) {
        guard process.isRunning else { return }
        Darwin.kill(process.processIdentifier, signal)
    }
}

final class ChildProcessBridge: BridgeNamespace {
    let name = "childProcess"
    private let pump: EventPump
    private var running: [String: SpawnedProcess] = [:]
    private let lock = NSLock()

    init(pump: EventPump) {
        self.pump = pump
    }

    var count: Int {
        lock.withLock { running.count }
    }

    func killAll() {
        let all = lock.withLock { Array(running.values) }
        all.forEach { $0.kill(SIGTERM) }
    }

    func handle(_ call: BridgeCall) async throws -> Any? {
        switch call.fn {
        case "exec":
            return try await exec(cmd: call.string(0), opts: call.object(1))
        case "spawn":
            let h = try call.requireHandle()
            let opts = call.object(2)
            let process = ProcessSetup.make(cmd: try call.string(0), args: call.strings(1), opts: opts, shell: (opts["shell"] as? Bool) ?? false)
            let sp = SpawnedProcess(handle: h, process: process)
            lock.withLock { running[h] = sp }
            do {
                try sp.start(pump: pump) { [weak self] in
                    guard let self else { return }
                    self.lock.withLock { self.running[h] = nil }
                }
            } catch {
                lock.withLock { running[h] = nil }
                throw BridgeError("spawn \(try call.string(0)) failed: \(error.localizedDescription)")
            }
            return ["pid": Int(process.processIdentifier)]
        case "write":
            let h = try call.requireHandle()
            guard let sp = proc(h) else { throw BridgeError("This process has already ended") }
            guard let data = BridgeValue.data(call.arg(0)) else { return nil }
            try sp.write(data)
            return nil
        case "end":
            proc(try call.requireHandle())?.endInput()
            return nil
        case "kill":
            proc(try call.requireHandle())?.kill(ProcessSetup.signal(call.optString(0)))
            return nil
        default:
            throw BridgeError("childProcess.\(call.fn) is not available")
        }
    }

    private func proc(_ h: String) -> SpawnedProcess? {
        lock.withLock { running[h] }
    }

    private func exec(cmd: String, opts: [String: Any]) async throws -> Any? {
        let timeout = (opts["timeout"] as? NSNumber)?.doubleValue ?? 0
        let p = ProcessSetup.make(cmd: cmd, args: [], opts: opts, shell: true)
        let out = Pipe(), err = Pipe()
        p.standardOutput = out
        p.standardError = err
        p.standardInput = FileHandle.nullDevice
        return try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Any?, Error>) in
            DispatchQueue.global(qos: .userInitiated).async {
                var outData = Data(), errData = Data()
                let group = DispatchGroup()
                group.enter()
                DispatchQueue.global().async { outData = out.fileHandleForReading.readDataToEndOfFile(); group.leave() }
                group.enter()
                DispatchQueue.global().async { errData = err.fileHandleForReading.readDataToEndOfFile(); group.leave() }
                do {
                    try p.run()
                } catch {
                    cont.resume(throwing: BridgeError("exec failed: \(error.localizedDescription)"))
                    return
                }
                var timedOut = false
                if timeout > 0 {
                    DispatchQueue.global().asyncAfter(deadline: .now() + timeout / 1000) {
                        if p.isRunning { timedOut = true; p.terminate() }
                    }
                }
                p.waitUntilExit()
                _ = group.wait(timeout: .now() + 2)
                var stderr = String(decoding: errData, as: UTF8.self)
                if timedOut { stderr += "\nTimed out" }
                cont.resume(returning: [
                    "stdout": String(decoding: outData, as: UTF8.self),
                    "stderr": stderr,
                    "code": ProcessSetup.exitCode(p),
                ])
            }
        }
    }
}
