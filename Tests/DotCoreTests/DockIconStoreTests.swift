import Foundation
import Testing
import DotCore

private func withStore(_ test: (DockIconStore, URL, UserDefaults) throws -> Void) throws {
    let id = UUID().uuidString
    let defaults = try #require(UserDefaults(suiteName: id))
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(id)
    let url = directory.appendingPathComponent("Icon")
    defer {
        defaults.removePersistentDomain(forName: id)
        try? FileManager.default.removeItem(at: directory)
    }
    try test(DockIconStore(url: url, defaults: defaults), url, defaults)
}

@Test func followConsentAndDecline() throws {
    try withStore { store, url, defaults in
        #expect(store.shouldAsk && !store.follows)
        let ignored = try store.save(Data([1]), automatic: true)
        #expect(!ignored && store.data == nil)
        store.setFollow(false)
        let reopened = DockIconStore(url: url, defaults: defaults)
        #expect(!reopened.shouldAsk && !reopened.follows)
        #expect(!FileManager.default.fileExists(atPath: url.path))
    }
}

@Test func followRestartAndChange() throws {
    try withStore { store, url, defaults in
        let first = Data([1])
        store.setFollow(true)
        let saved = try store.save(first, automatic: true)
        #expect(saved && !store.shouldAsk)
        let reopened = DockIconStore(url: url, defaults: defaults)
        #expect(reopened.follows && reopened.data == first)
        for _ in 0..<5 {
            let repeated = try reopened.save(first, automatic: true)
            #expect(!repeated)
        }
        let changed = try reopened.save(Data([2]), automatic: true)
        #expect(changed)
        #expect(try Data(contentsOf: url) == Data([2]))
        reopened.setFollow(false)
        let late = try reopened.save(first, automatic: true)
        #expect(!late && reopened.data == Data([2]))
    }
}

@Test func followManualOverrideAndReset() throws {
    try withStore { store, url, defaults in
        store.setFollow(true)
        try store.save(Data([1]), automatic: true)
        for value in [Data([2]), Data([2])] {
            store.setFollow(true)
            try store.save(value, automatic: false)
            #expect(!store.follows && !store.shouldAsk)
            try store.save(Data([3]), automatic: true)
            #expect(store.data == value)
        }
        store.setFollow(true)
        try store.reset()
        let reopened = DockIconStore(url: url, defaults: defaults)
        #expect(!reopened.follows && !reopened.shouldAsk && reopened.data == nil)
    }
}
