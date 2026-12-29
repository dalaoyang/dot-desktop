import Testing
import Foundation
@testable import DotCore

@Test func entryPoint() {
    #expect(home.absoluteString == "https://chatgpt.com/dots")
    #expect(Route.destination(home) == .embedded)
}

@Test(arguments: ["https://auth.openai.com/", "https://accounts.google.com/",
                  "https://files.oaiusercontent.com/test", "blob:https://chatgpt.com/id", "about:blank"])
func embedded(value: String) {
    #expect(Route.destination(URL(string: value)!) == .embedded)
}

@Test(arguments: ["https://chatgpt.com.example.org", "https://fakechatgpt.com",
                  "http://chatgpt.com", "https://chatgpt.com:8443"])
func external(value: String) {
    #expect(Route.destination(URL(string: value)!) == .browser)
}

@Test(arguments: ["file:///tmp/example", "custom:open", "javascript:void(0)", "https://chatgpt.com@example.org"])
func blocked(value: String) {
    #expect(Route.destination(URL(string: value)!) == .blocked)
}

@Test func names() {
    #expect(displayName("  ") == "Dot Desktop")
    #expect(displayName("  助手  ") == "助手")
    #expect(displayName(String(repeating: "a", count: 41)).count == 40)
}

@Test func focusPreference() throws {
    let suite = UUID().uuidString
    let defaults = try #require(UserDefaults(suiteName: suite))
    defer { defaults.removePersistentDomain(forName: suite) }
    let preference = FocusPreference(defaults)
    #expect(preference.enabled)
    for value in [false, true] {
        preference.enabled = value
        #expect(FocusPreference(defaults).enabled == value)
    }
}
