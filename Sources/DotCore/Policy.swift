import Foundation

public let home = URL(string: "https://chatgpt.com/dots")!

public func displayName(_ input: String) -> String {
    let name = input.trimmingCharacters(in: .whitespacesAndNewlines)
    return name.isEmpty ? "Dot Desktop" : String(name.prefix(40))
}

public enum Route {
    case embedded, browser, blocked

    public static func destination(_ url: URL) -> Route {
        guard let scheme = url.scheme?.lowercased() else { return .blocked }
        if scheme == "blob" || url.absoluteString == "about:blank" { return .embedded }
        guard ["http", "https"].contains(scheme), let host = url.host?.lowercased(),
              url.user == nil, url.password == nil else { return .blocked }
        let domains = ["chatgpt.com", "openai.com", "oaiusercontent.com",
                       "accounts.google.com", "appleid.apple.com", "account.apple.com",
                       "login.microsoftonline.com", "login.live.com", "auth0.openai.com"]
        if scheme == "https", url.port == nil || url.port == 443,
           domains.contains(where: { host == $0 || host.hasSuffix("." + $0) }) {
            return .embedded
        }
        return .browser
    }
}
