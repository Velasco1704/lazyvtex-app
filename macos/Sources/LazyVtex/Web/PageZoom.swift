import AppKit

@MainActor
enum PageZoom {
    static let levels: [Double] = [0.67, 0.75, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0]
    private static let key = "LVPageZoom"
    private static var listeners: [(Double) -> Void] = []

    static var factor: Double = {
        let saved = UserDefaults.standard.double(forKey: key)
        return levels.contains(saved) ? saved : 1.0
    }()

    static func observe(_ fn: @escaping (Double) -> Void) {
        listeners.append(fn)
        fn(factor)
    }

    static func set(_ value: Double, persist: Bool = true) {
        let next = levels.min(by: { abs($0 - value) < abs($1 - value) }) ?? 1.0
        guard next != factor else { return }
        factor = next
        if persist { UserDefaults.standard.set(next, forKey: key) }
        for fn in listeners { fn(next) }
    }

    static func zoomIn() { set(levels.first(where: { $0 > factor + 0.001 }) ?? factor) }
    static func zoomOut() { set(levels.last(where: { $0 < factor - 0.001 }) ?? factor) }
    static func reset() { set(1.0) }
}

@MainActor
final class ZoomMenuTarget: NSObject {
    static let shared = ZoomMenuTarget()

    @objc func zoomIn(_ sender: Any?) { PageZoom.zoomIn() }
    @objc func zoomOut(_ sender: Any?) { PageZoom.zoomOut() }
    @objc func resetZoom(_ sender: Any?) { PageZoom.reset() }
}
