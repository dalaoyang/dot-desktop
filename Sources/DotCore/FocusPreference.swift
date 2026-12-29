import Foundation

public struct FocusPreference {
    private let defaults: UserDefaults
    public init(_ defaults: UserDefaults = .standard) { self.defaults = defaults }

    public var enabled: Bool {
        get { defaults.object(forKey: "dotFocusMode") as? Bool ?? true }
        nonmutating set { defaults.set(newValue, forKey: "dotFocusMode") }
    }
}
