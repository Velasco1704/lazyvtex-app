import AppKit

@MainActor
enum MainMenu {
    static func install() {
        let main = NSMenu()
        let appItem = NSMenuItem()
        main.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Hide LazyVtex", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit LazyVtex", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        let editItem = NSMenuItem()
        main.addItem(editItem)
        let edit = NSMenu(title: "Edit")
        edit.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit
        let viewItem = NSMenuItem()
        main.addItem(viewItem)
        let view = NSMenu(title: "View")
        let target = ZoomMenuTarget.shared
        let zoomIn = NSMenuItem(title: "Zoom In", action: #selector(ZoomMenuTarget.zoomIn(_:)), keyEquivalent: "+")
        zoomIn.target = target
        view.addItem(zoomIn)
        let zoomInAlt = NSMenuItem(title: "Zoom In", action: #selector(ZoomMenuTarget.zoomIn(_:)), keyEquivalent: "=")
        zoomInAlt.target = target
        zoomInAlt.isHidden = true
        zoomInAlt.allowsKeyEquivalentWhenHidden = true
        view.addItem(zoomInAlt)
        let zoomOut = NSMenuItem(title: "Zoom Out", action: #selector(ZoomMenuTarget.zoomOut(_:)), keyEquivalent: "-")
        zoomOut.target = target
        view.addItem(zoomOut)
        let reset = NSMenuItem(title: "Actual Size", action: #selector(ZoomMenuTarget.resetZoom(_:)), keyEquivalent: "0")
        reset.target = target
        view.addItem(reset)
        viewItem.submenu = view
        let windowItem = NSMenuItem()
        main.addItem(windowItem)
        let windowMenu = NSMenu(title: "Window")
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowItem.submenu = windowMenu
        NSApp.mainMenu = main
        NSApp.windowsMenu = windowMenu
    }
}
