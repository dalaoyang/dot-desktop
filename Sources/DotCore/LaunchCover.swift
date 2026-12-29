import Foundation

/// One deadline per explicit launch/reload. Redirects replace the document,
/// never the deadline. Late callbacks cannot dismiss a subsequent load.
public struct LaunchCover {
    public private(set) var load: UUID?
    public private(set) var document: UUID?
    public var visible: Bool { load != nil }

    public init(focused: Bool) {
        if focused { load = UUID() }
    }

    public static func supports(_ url: URL?) -> Bool {
        guard let url, url.host?.lowercased() == "chatgpt.com",
              Route.destination(url) == .embedded, url.scheme == "https" else { return false }
        let path = url.path
        return path == "/dots" || path == "/dots/home" ||
            path.range(of: #"^/dots/[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}~[a-fA-F0-9]{32}$"#,
                       options: .regularExpression) != nil
    }

    public mutating func invalidateDocument() { document = nil }

    public mutating func commit(_ url: URL?) {
        guard visible else { return }
        guard Self.supports(url) else { return dismiss() }
        document = UUID()
    }

    public mutating func reveal(document id: UUID) {
        if document == id { dismiss() }
    }

    public mutating func expire(load id: UUID) {
        if load == id { dismiss() }
    }

    public mutating func dismiss() {
        load = nil
        document = nil
    }
}
