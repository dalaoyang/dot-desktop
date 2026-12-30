import AppKit
import Darwin
import WebKit

@MainActor
final class Workspace: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    var badgeChanged: ((Int) -> Void)?
    var routeChanged: ((String) -> Void)?
    private var ready = false
    private var pending: String?
    private var route = "spaces"
    let page: WKWebView
    private let index: URL?
    private let store: URL
    private let executable: URL?
    private static let defaultStore = URL.applicationSupportDirectory
        .appending(path: Bundle.main.bundleIdentifier ?? "DotDesktop")
        .appending(path: "Spaces/v1.json")
    private static var jobs: [String: Process] = [:]
    private var folders = Set<String>()
    private var documents = Set<String>()

    init(storageURL: URL? = nil, executable: URL? = nil) {
        self.executable = executable
        store = storageURL ?? Self.defaultStore
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        page = WKWebView(frame: .zero, configuration: config)
        let bundle = Bundle.main.bundleURL.pathExtension == "app" ? Bundle.main : Bundle.module
        index = bundle.url(forResource: "index", withExtension: "html", subdirectory: "Spaces")
        super.init()
        page.configuration.userContentController.add(self, name: "spaces")
        page.navigationDelegate = self
        load()
    }

    func navigate(_ action: String) {
        if action == "spaces" || action == "inbox" { route = action }
        guard ready else { pending = action; return }
        emit("navigate", action)
    }

    private func load() {
        guard let index else { return }
        page.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && action.request.url == index ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        pending = route
        Self.stopRunningTasks()
        load()
    }

    static func stopRunningTasks() {
        for job in jobs.values where job.isRunning { job.terminate() }
        jobs.removeAll()
    }

    private func emit(_ kind: String, _ value: Any, _ key: String = "") {
        page.callAsyncJavaScript("window.receive(kind, value, key)",
                                 arguments: ["kind": kind, "value": value, "key": key],
                                 in: nil, in: .page, completionHandler: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, page.url == index,
              let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        let key = body["key"] as? String ?? ""
        let value = body["value"] as? String ?? ""
        do {
            switch op {
            case "ready":
                ready = true
                if let action = pending { pending = nil; navigate(action) }
            case "badge":
                if let count = Int(value), count >= 0 { badgeChanged?(count) }
            case "route" where ["dot", "settings", "dismissInspector", "wideReview", "restoreInspector"].contains(value):
                routeChanged?(value)
            case "route" where value == "spaces" || value == "inbox":
                route = value
                routeChanged?(value)
            case "load":
                let data = FileManager.default.fileExists(atPath: store.path) ? try Data(contentsOf: store) : nil
                if let data {
                    let db = try JSONSerialization.jsonObject(with: data) as? [String: Any]
                    for space in db?["spaces"] as? [[String: Any]] ?? [] {
                        if space["demo"] as? Bool == false, let cwd = space["cwd"] as? String {
                            folders.insert(cwd)
                        }
                        documents.formUnion(space["docs"] as? [String] ?? [])
                    }
                }
                emit("load", data.map { String(decoding: $0, as: UTF8.self) } ?? "")
            case "save":
                try FileManager.default.createDirectory(at: store.deletingLastPathComponent(),
                                                        withIntermediateDirectories: true,
                                                        attributes: [.posixPermissions: 0o700])
                try Data(value.utf8).write(to: store, options: .atomic)
            case "folder", "doc":
                guard let panel = page.window else { return }
                let picker = NSOpenPanel()
                if op == "folder" {
                    picker.message = "仅选择可信项目。Codex 可以读取项目内容，超出只读权限的请求需要逐次确认。"
                    picker.prompt = "信任并选择"
                }
                picker.canChooseDirectories = op == "folder"
                picker.canChooseFiles = op == "doc"
                if op == "doc" { picker.allowedContentTypes = [.plainText, .pdf, .rtf] }
                picker.beginSheetModal(for: panel) { [weak self] response in
                    guard response == .OK, let path = picker.url?.resolvingSymlinksInPath().path else { return }
                    if op == "folder" { self?.folders.insert(path) }
                    else { self?.documents.insert(path) }
                    self?.emit(op, path, key)
                }
            case "open" where documents.contains(value):
                NSWorkspace.shared.open(URL(fileURLWithPath: value))
            case "start" where folders.contains(value):
                try start(key, directory: value)
            case "send":
                guard let pipe = Self.jobs[key]?.standardInput as? Pipe else { return }
                try pipe.fileHandleForWriting.write(contentsOf: Data((value + "\n").utf8))
            case "stop":
                if let job = Self.jobs.removeValue(forKey: key), job.isRunning { job.terminate() }
            default: emit("error", "project", key)
            }
        } catch {
            let denied = (error as? CocoaError)?.code == .fileReadNoPermission
            let code = denied ? "permission" : (op == "send" ? "closed" : "launch")
            emit("error", key.isEmpty ? "请检查应用支持目录及磁盘权限" : code, key)
        }
    }

    private func start(_ key: String, directory: String) throws {
        guard Self.jobs[key] == nil else { return }
        let process = Process()
        let output = Pipe()
        let manager = FileManager.default
        var isFolder: ObjCBool = false
        guard directory.hasPrefix("/"), manager.fileExists(atPath: directory, isDirectory: &isFolder),
              isFolder.boolValue, manager.isReadableFile(atPath: directory) else {
            emit("error", "project", key)
            return
        }
        let paths = ["/opt/homebrew/bin", "/usr/local/bin", manager.homeDirectoryForCurrentUser.path + "/.local/bin"] +
            (ProcessInfo.processInfo.environment["PATH"] ?? "").components(separatedBy: ":").filter { $0.hasPrefix("/") }
        let candidates = executable.map { [$0.path] } ?? paths.map { $0 + "/codex" }
        guard let binary = candidates.first(where: manager.isExecutableFile(atPath:)) else {
            emit("error", candidates.contains(where: { manager.fileExists(atPath: $0) }) ? "permission" : "missing", key)
            return
        }
        process.environment = ProcessInfo.processInfo.environment.merging(["PATH": paths.joined(separator: ":")]) { _, new in new }
        process.executableURL = URL(fileURLWithPath: binary)
        process.currentDirectoryURL = URL(fileURLWithPath: directory)
        process.arguments = ["app-server"]
        process.standardInput = Pipe()
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice
        try process.run()
        Self.jobs[key] = process
        DispatchQueue.global(qos: .utility).async {
            var buffer = Data()
            let reader = output.fileHandleForReading
            // Read whatever is available. A peer may wait for our response
            // after a single short line without closing its stdout.
            var bytes = [UInt8](repeating: 0, count: 65536)
            while true {
                let count = bytes.withUnsafeMutableBytes { raw in
                    Darwin.read(reader.fileDescriptor, raw.baseAddress!, raw.count)
                }
                if count < 0 && errno == EINTR { continue }
                guard count > 0 else { break }
                buffer.append(contentsOf: bytes.prefix(count))
                while let end = buffer.firstIndex(of: 10) {
                    let line = String(decoding: buffer[..<end], as: UTF8.self)
                    buffer.removeSubrange(...end)
                    DispatchQueue.main.async { [weak self] in
                        if Self.jobs[key] === process { self?.emit("line", line, key) }
                    }
                }
            }
            DispatchQueue.main.async { [weak self] in
                if Self.jobs[key] === process {
                    Self.jobs.removeValue(forKey: key)
                    self?.emit("error", "closed", key)
                }
            }
        }
    }
}
