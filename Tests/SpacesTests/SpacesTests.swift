import AppKit
import WebKit
import XCTest
@testable import DotDesktop

final class SpacesTests: XCTestCase {
    // Exercise the real file URL, navigation policy, message handler and atomic store.
    // The synthetic space never starts Codex or accesses Dot.
    @MainActor
    func testBoardAndRestore() async throws {
        _ = NSApplication.shared
        let directory = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let store = directory.appending(path: "v1.json")
        defer { try? FileManager.default.removeItem(at: directory) }

        let first = Workspace(storageURL: store)
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 760),
                              styleMask: [.titled], backing: .buffered, defer: false)
        window.contentView = first.page
        window.makeKeyAndOrderFront(nil)
        var badge = 0
        first.badgeChanged = { badge = $0 }
        defer { first.page.window?.orderOut(nil) }
        try await waitForLoad(first.page)
        let result = try await first.page.evaluateJavaScript("""
            (() => {
                document.querySelector('#demo').click();
                document.querySelector('#views button:last-child').click();
                const patch = splitPatch("diff --git a/a b/a\\n@@ -2 +2 @@\\n-old\\n+new");
                if (patch.length !== 1 || patch[0].plus !== 1 || patch[0].lines.at(-1).right !== 2) return false;
                const count = document.querySelectorAll('.column').length;
                document.querySelector('.task.review').click();
                document.querySelector('#actions .primary').click();
                document.querySelector('#close').click();
                const done = document.querySelectorAll('.task.done').length;
                document.querySelector('#inbox').click();
                if (document.querySelector(".entry")) return false;
                document.querySelector("#examples").click();
                const items = document.querySelectorAll('.entry').length;
                document.querySelector('.entry.done').click();
                document.querySelector('#actions .primary').click();
                document.querySelector('#close').click();
                return count === 4 && done === 2 && items === 3 &&
                    document.querySelector('#count').textContent === '2' &&
                    document.querySelector('#inbox b').textContent === '0';
            })()
            """)
        XCTAssertEqual(result as? Bool, true)
        var persisted = false
        for _ in 0..<100 {
            if badge == 0, let json = try? String(contentsOf: store, encoding: .utf8),
               json.contains("模拟 · 测试通过"), json.contains("accepted") {
                persisted = true
                break
            }
            try await Task.sleep(for: .milliseconds(50))
        }
        XCTAssertTrue(persisted)
        XCTAssertEqual(badge, 0)
        let second = Workspace(storageURL: store)
        window.contentView = second.page
        defer { second.page.window?.orderOut(nil) }
        try await waitForLoad(second.page)
        let restored = try await second.page.evaluateJavaScript("""
            (() => {
                if (document.querySelector(".entry")) return false;
                document.querySelector("#examples").click();
                const restored = !document.querySelector('#queue').hidden &&
                    document.querySelectorAll('.entry.done').length === 1 &&
                    document.querySelectorAll('.entry.blocked').length === 1;
                document.querySelector('nav button').click();
                return restored && document.querySelector('#mode').textContent.includes('合成示例') &&
                    document.querySelectorAll('.task.done').length === 1 &&
                    document.querySelectorAll('.task.accepted').length === 1 &&
                    document.querySelectorAll('.task.review').length === 0;
            })()
            """)
        XCTAssertEqual(restored as? Bool, true)
    }

    @MainActor
    private func waitForLoad(_ page: WKWebView) async throws {
        for _ in 0..<200 {
            if !page.isLoading, page.url?.lastPathComponent == "index.html",
               let ready = try? await page.evaluateJavaScript("!!window.receive && !document.querySelector('main').inert") as? Bool,
               ready { return }
            try await Task.sleep(for: .milliseconds(100))
        }
        throw CocoaError(.fileReadUnknown)
    }
}
