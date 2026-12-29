import Foundation
import Testing
import DotCore

@Test func coverAcrossRedirects() throws {
    var cover = LaunchCover(focused: true)
    let deadline = try #require(cover.load)
    cover.commit(home)
    let old = try #require(cover.document)
    cover.invalidateDocument()
    cover.reveal(document: old)
    #expect(cover.visible)
    cover.commit(home.appendingPathComponent("home"))
    cover.commit(home.appendingPathComponent("00000000-0000-0000-0000-000000000000~" + String(repeating: "a", count: 32)))
    #expect(cover.load == deadline)
    cover.reveal(document: old)
    #expect(cover.visible)
    let current = try #require(cover.document)
    cover.reveal(document: current)
    cover.commit(home)
    #expect(!cover.visible)
}

@Test func coverTimeoutAndReload() throws {
    var cover = LaunchCover(focused: false)
    cover.commit(home)
    #expect(!cover.visible)
    cover = LaunchCover(focused: true)
    let previous = try #require(cover.load)
    cover.dismiss()
    cover.commit(home)
    #expect(!cover.visible)
    cover = LaunchCover(focused: true)
    cover.expire(load: previous)
    #expect(cover.visible)
    let current = try #require(cover.load)
    cover.expire(load: current)
    #expect(!cover.visible)
}

@Test(arguments: ["https://chatgpt.com/auth/login", "https://chatgpt.com/dots/verify",
                  "https://auth.openai.com/", "https://chatgpt.com/c/example",
                  "https://chatgpt.com.example.org/dots", "http://chatgpt.com/dots"])
func coverBypass(_ value: String) {
    var cover = LaunchCover(focused: true)
    cover.commit(URL(string: value))
    #expect(!cover.visible)
}
