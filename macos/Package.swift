// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "LazyVtex",
    platforms: [.macOS(.v13)],
    products: [
        .executable(name: "LazyVtex", targets: ["LazyVtex"]),
    ],
    targets: [
        .binaryTarget(name: "GhosttyKit", path: "Frameworks/GhosttyKit.xcframework"),
        .executableTarget(
            name: "LazyVtex",
            dependencies: ["GhosttyKit"],
            path: "Sources/LazyVtex",
            resources: [.copy("Web/bridge.js")],
            swiftSettings: [.swiftLanguageMode(.v5)],
            linkerSettings: [
                .linkedLibrary("c++"),
                .linkedFramework("AppKit"),
                .linkedFramework("Carbon"),
                .linkedFramework("CoreText"),
                .linkedFramework("CoreGraphics"),
                .linkedFramework("CoreVideo"),
                .linkedFramework("IOSurface"),
                .linkedFramework("Metal"),
                .linkedFramework("MetalKit"),
                .linkedFramework("QuartzCore"),
                .linkedFramework("UniformTypeIdentifiers"),
                .linkedFramework("WebKit"),
                .linkedFramework("UserNotifications"),
            ]
        ),
    ]
)
