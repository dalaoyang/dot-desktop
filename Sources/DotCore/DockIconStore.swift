import Foundation

/// One local icon, shared by manual selection and avatar follow. No account IDs.
public final class DockIconStore {
    private let defaults: UserDefaults
    private let url: URL
    private let key = "followDotAvatar"
    public private(set) var data: Data?

    public init(url: URL, defaults: UserDefaults = .standard) {
        self.url = url
        self.defaults = defaults
        data = try? Data(contentsOf: url)
    }

    public var follows: Bool { defaults.bool(forKey: key) }
    public var shouldAsk: Bool { defaults.object(forKey: key) == nil }

    public func setFollow(_ enabled: Bool) {
        defaults.set(enabled, forKey: key)
    }

    @discardableResult
    public func save(_ value: Data, automatic: Bool) throws -> Bool {
        guard !automatic || follows else { return false }
        let changed = value != data
        if changed {
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(),
                                                    withIntermediateDirectories: true)
            try value.write(to: url, options: .atomic)
            data = value
        }
        if !automatic { setFollow(false) }
        return changed
    }

    public func reset() throws {
        if FileManager.default.fileExists(atPath: url.path) {
            try FileManager.default.removeItem(at: url)
        }
        data = nil
        setFollow(false)
    }
}
