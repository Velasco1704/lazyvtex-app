import AppKit
import UniformTypeIdentifiers

final class TerminalHolder: NSView {
    let surface: TerminalSurfaceView
    var onDropFiles: (([URL]) -> Void)?
    var handle = ""
    var holes: [CGRect] = [] { didSet { updateMask() } }

    override var isFlipped: Bool { true }

    init(surface: TerminalSurfaceView) {
        self.surface = surface
        super.init(frame: .zero)
        wantsLayer = true
        layer?.masksToBounds = true
        surface.frame = bounds
        surface.autoresizingMask = [.width, .height]
        addSubview(surface)
        registerForDraggedTypes([.fileURL])
    }

    required init?(coder: NSCoder) { nil }

    override func layout() {
        super.layout()
        updateMask()
    }

    override func setFrameSize(_ newSize: NSSize) {
        super.setFrameSize(newSize)
        updateMask()
    }

    private func updateMask() {
        guard let layer else { return }
        let visible = holes.map { $0.intersection(bounds) }.filter { !$0.isNull && !$0.isEmpty }
        if visible.isEmpty {
            layer.mask = nil
            return
        }
        let path = CGMutablePath()
        path.addRect(bounds)
        for r in visible { path.addRect(r) }
        let mask = (layer.mask as? CAShapeLayer) ?? CAShapeLayer()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        mask.frame = bounds
        mask.fillRule = .evenOdd
        mask.path = path
        CATransaction.commit()
        layer.mask = mask
    }

    func blocks(_ point: CGPoint) -> Bool {
        holes.contains { $0.contains(point) }
    }

    override func hitTest(_ point: NSPoint) -> NSView? {
        guard !isHidden, let superview else { return nil }
        let local = convert(point, from: superview)
        guard bounds.contains(local), !blocks(local) else { return nil }
        return super.hitTest(point)
    }

    private func images(_ info: NSDraggingInfo) -> [URL] {
        let urls = info.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
        return urls
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        images(sender).isEmpty ? [] : .copy
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let urls = images(sender)
        guard !urls.isEmpty else { return false }
        onDropFiles?(urls)
        return true
    }
}

struct TerminalOccluder {
    var rect: CGRect
    var skip: String?

    func covers(_ h: TerminalHolder) -> Bool { skip != h.handle }
}

final class TerminalLayerView: NSView {
    var occluders: [TerminalOccluder] = [] { didSet { applyOccluders() } }

    override var isFlipped: Bool { true }

    override func hitTest(_ point: NSPoint) -> NSView? {
        guard let superview else { return nil }
        let local = convert(point, from: superview)
        for holder in subviews.reversed() {
            guard let h = holder as? TerminalHolder, !h.isHidden, h.frame.contains(local) else { continue }
            if occluders.contains(where: { $0.covers(h) && $0.rect.contains(local) }) { continue }
            return h.hitTest(local)
        }
        return nil
    }

    func applyOccluders() {
        for case let h as TerminalHolder in subviews {
            h.holes = occluders.filter { $0.covers(h) }.map { CGRect(x: $0.rect.minX - h.frame.minX, y: $0.rect.minY - h.frame.minY, width: $0.rect.width, height: $0.rect.height) }
        }
    }
}
