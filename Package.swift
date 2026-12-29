// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "DotDesktop",
    platforms: [.macOS(.v26)],
    targets: [
        .executableTarget(name: "DotDesktop")
    ],
    swiftLanguageModes: [.v5]
)
