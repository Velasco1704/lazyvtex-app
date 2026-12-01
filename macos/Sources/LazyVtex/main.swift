import AppKit

MainActor.assumeIsolated {
    let arguments = Array(CommandLine.arguments.dropFirst())
    let app = NSApplication.shared
    let delegate: NSApplicationDelegate
    if let i = arguments.firstIndex(of: "--selftest"), i + 1 < arguments.count {
        delegate = SelfTest(mode: arguments[i + 1], arguments: arguments)
    } else {
        delegate = AppDelegate(arguments: arguments)
    }
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    app.run()
}
