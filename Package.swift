// swift-tools-version: 6.2
import PackageDescription

var targets: [Target] = [
    .target(name: "DotCore"),
    .testTarget(name: "DotCoreTests", dependencies: ["DotCore"])
]
#if os(macOS)
targets.append(.executableTarget(name: "DotDesktop", dependencies: ["DotCore"], resources: [.copy("Focus"), .copy("Spaces")]))
targets.append(.testTarget(name: "SpacesTests", dependencies: ["DotDesktop"]))
#endif

let package = Package(
    name: "DotDesktop",
    platforms: [.macOS(.v26)],
    targets: targets,
    swiftLanguageModes: [.v5]
)
