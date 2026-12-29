import AppKit
import WebKit
import XCTest
@testable import DotDesktop

@MainActor
private final class Session {
    let client: Workspace
    let window: NSWindow
    let store: URL

    init(project: URL, executable: URL? = nil, draft: String) throws {
        let app = NSApplication.shared
        let live = executable == nil
        let name = live ? "真实验收 · 临时项目" : "离线协议测试 · 合成事件"
        store = project.deletingLastPathComponent().appending(path: "session.json")
        let space: [String: Any] = [
            "id": "isolated", "name": name, "cwd": project.path, "demo": false,
            "draft": draft, "tasks": [], "docs": [], "parts": ["list"]
        ]
        try JSONSerialization.data(withJSONObject: ["version": 1, "spaces": [space]])
            .write(to: store, options: .withoutOverwriting)
        client = Workspace(storageURL: store, executable: executable)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1210, height: 780),
                          styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        window.title = name
        window.isReleasedWhenClosed = false
        window.contentView = client.page
        window.center()
        if live {
            app.setActivationPolicy(.regular)
            app.activate(ignoringOtherApps: true)
        }
        window.makeKeyAndOrderFront(nil)
    }

    func stop() {
        Workspace.stopRunningTasks()
        window.orderOut(nil)
    }

    func evaluate(_ script: String) async throws {
        _ = try await client.page.evaluateJavaScript(script)
    }

    func wait(_ condition: String) async throws {
        print("Fixture waiting for: " + condition)
        for _ in 0..<250 {
            if !client.page.isLoading,
               let match = try? await client.page.evaluateJavaScript(condition) as? Bool, match { return }
            try await Task.sleep(for: .milliseconds(100))
        }
        let ui = try? await client.page.evaluateJavaScript("""
            ['#state','#live','article','output'].map(k=>document.querySelector(k)?.textContent).join(' | ')
            """)
        XCTFail("Offline fixture timeout: " + condition + " · " + (ui as? String ?? "page unavailable"))
        throw CocoaError(.fileReadUnknown)
    }

    func task() throws -> [String: Any]? {
        let db = try JSONSerialization.jsonObject(with: Data(contentsOf: store)) as? [String: Any]
        let spaces = db?["spaces"] as? [[String: Any]]
        let tasks = spaces?.first?["tasks"] as? [[String: Any]]
        return tasks?.count == 1 ? tasks?.first : nil
    }
}

final class ServerTests: XCTestCase {
    @MainActor
    func testOfflinePipe() async throws {
        let root = FileManager.default.temporaryDirectory.resolvingSymlinksInPath().appending(path: UUID().uuidString)
        let project = root.appending(path: "project")
        try FileManager.default.createDirectory(at: project, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let fixture = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .appending(path: "Fixtures/app-server.py")
        XCTAssertTrue(FileManager.default.isExecutableFile(atPath: fixture.path))
        let session = try Session(project: project.resolvingSymlinksInPath(), executable: fixture, draft: "first")
        defer { session.stop() }
        try await session.wait("!!window.receive && !document.querySelector('main').inert")
        try await session.evaluate("document.querySelector('#composer .primary').click()")
        try await session.wait("!!document.querySelector('.task.review') && document.querySelector('#live').textContent.includes('fixture stream')")
        try await session.evaluate("document.querySelector('#actions button').click()")
        try await session.wait("!!document.querySelector('.task.done') && !!document.querySelector('.diffLink')")
        try await session.evaluate("""
            document.querySelector('#reply textarea').value='second';
            document.querySelector('#reply .primary').click()
            """)
        try await session.wait("document.querySelector('article').textContent.includes('fixture two') && !!document.querySelector('.task.done')")
        let task = try session.task()
        XCTAssertEqual(task?["thread"] as? String, "fixture")
        let rounds = task?["rounds"] as? [[String: Any]]
        XCTAssertEqual(rounds?.count, 2)
        XCTAssertTrue((rounds?.first?["diff"] as? String)?.contains("+fixture-only") == true)
        XCTAssertNil(rounds?.last?["diff"])
    }

    // Opt-in only. All prompts and permission decisions are submitted by the human in the window.
    @MainActor
    func testLiveProject() async throws {
        guard let path = ProcessInfo.processInfo.environment["SPACES_ACCEPTANCE_PROJECT"] else {
            throw XCTSkip("仅通过 Scripts/accept-spaces.sh 手工运行")
        }
        let project = URL(fileURLWithPath: path).resolvingSymlinksInPath()
        let file = project.appending(path: "Greeting.txt")
        guard project.lastPathComponent == "project",
              project.deletingLastPathComponent().lastPathComponent.hasPrefix("dot-spaces-check."),
              try String(contentsOf: file, encoding: .utf8) == "before\n" else {
            return XCTFail("请使用新的临时验收项目")
        }
        let session = try Session(project: project, draft: """
            请仅用 apply_patch 将当前项目 Greeting.txt 的 before 改成 after。需要权限时请求一次审批。
            如果被拒绝立即停止，报告被拒绝，不用其他方式写入。不要操作其他文件。
            """)
        defer { session.stop() }
        print("请手动发起、拒绝，待本轮结束后在右侧同任务追问，再核对单次授权、Diff 并验收。关闭窗口可停止。")
        var originalThread: String?
        var observedRejection = false
        for _ in 0..<1800 {
            guard session.window.isVisible else { return XCTFail("已关闭验收窗口") }
            try await Task.sleep(for: .milliseconds(500))
            guard let task = try session.task(), let thread = task["thread"] as? String,
                  let log = task["log"] as? [String] else { continue }
            if originalThread == nil { originalThread = thread }
            guard originalThread == thread else { return XCTFail("任务意外切换了线程") }
            let rounds = task["rounds"] as? [[String: Any]] ?? []
            if rounds.count == 1 && log.contains(where: { $0.hasPrefix("已拒绝 · ") }) {
                guard try String(contentsOf: file, encoding: .utf8) == "before\n" else {
                    return XCTFail("拒绝后检测到意外修改")
                }
                observedRejection = true
            }
            guard task["handled"] as? String == "accepted", rounds.count >= 2 else { continue }
            XCTAssertTrue(observedRejection)
            XCTAssertTrue(log.contains { $0.hasPrefix("已允许一次 · ") })
            XCTAssertTrue(log.contains { $0.hasPrefix("Codex · ") })
            XCTAssertEqual(task["state"] as? String, "done")
            let diff = rounds.last?["diff"] as? String ?? (rounds.last?["files"] as? [String])?.joined() ?? ""
            XCTAssertTrue(diff.contains("Greeting.txt") && diff.contains("+after"))
            XCTAssertEqual(try String(contentsOf: file, encoding: .utf8), "after\n")
            return
        }
        XCTFail("验收超时，未证明完整闭环")
    }
}
