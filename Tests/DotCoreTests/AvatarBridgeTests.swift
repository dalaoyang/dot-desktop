#if os(macOS)
import AppKit
import WebKit
import Testing
import DotCore

@Test @MainActor func avatarBridgeReturnsValues() async throws {
    _ = NSApplication.shared
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    let view = WKWebView(frame: .zero, configuration: config)
    let offer = await view.avatarValue("return await Promise.resolve(follow ? 'unchanged' : 'offer')",
                                       arguments: ["follow": false])
    #expect(offer as? String == "offer")
    let valid = await view.avatarValue("return id === 'tile'", arguments: ["id": "tile"])
    #expect(valid as? Bool == true)
    let payload = await view.avatarValue("return { id, rect: [0, 1, 52, 56, 520, 760], version: 'v1' }",
                                         arguments: ["id": "tile"])
    let dictionary = try #require(payload as? [String: Any])
    #expect(dictionary["id"] as? String == "tile")
    #expect(dictionary["version"] as? String == "v1")
    let rect = try #require(dictionary["rect"] as? [NSNumber])
    #expect(rect.count == 6 && rect[2] == 52 && rect[3] == 56)
    for js in ["return null", "return undefined", "return [1, 2]", "throw new Error('fixture')"] {
        let missing = await view.avatarValue(js, arguments: [:])
        #expect(missing == nil)
    }
}
#endif
