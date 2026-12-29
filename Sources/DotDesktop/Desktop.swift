import SwiftUI
import DotCore
import WebKit
import UniformTypeIdentifiers

@main
struct Desktop: App {
    @NSApplicationDelegateAdaptor(Controller.self) var controller

    var body: some Scene {
        Settings { Preferences(controller: controller) }
            .commands { ChatCommands(controller: controller) }
    }
}

private struct ChatCommands: Commands {
    @ObservedObject var controller: Controller

    var body: some Commands {
        CommandGroup(after: .toolbar) {
            Toggle("专属对话模式", isOn: $controller.focused)
                .keyboardShortcut("s", modifiers: [.command, .shift])
            Menu("Dock 图标") {
                Button("使用当前 Dot 头像…") { controller.useAvatar() }
                Button("从图片选择…") { controller.chooseIcon() }
                Button("恢复默认图标") { controller.resetIcon() }.disabled(controller.icon == nil)
            }
            Button("检查专属模式…") { controller.page.inspectFocus() }
        }
        CommandGroup(replacing: .newItem) {
            Button("显示对话") { controller.show() }.keyboardShortcut("1")
            Button("返回 Dot") { controller.page.goHome() }.keyboardShortcut("0")
            Button("重新加载") { controller.page.retry() }.keyboardShortcut("r")
            Button("在默认浏览器打开 Dot") { NSWorkspace.shared.open(home) }
            Divider()
            Toggle("窗口置顶", isOn: $controller.pinned)
        }
    }
}

private final class ChatWindow: NSWindow {
    var toggleFocus: (() -> Void)?

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        // Consume the shortcut before WKWebView can handle the site's sidebar command.
        if event.type == .keyDown,
           event.modifierFlags.intersection([.command, .shift, .control, .option]) == [.command, .shift],
           event.charactersIgnoringModifiers?.lowercased() == "s", let toggleFocus {
            if !event.isARepeat { toggleFocus() }
            return true
        }
        return super.performKeyEquivalent(with: event)
    }
}

@MainActor
final class Controller: NSObject, NSApplicationDelegate, ObservableObject {
    let page = Browser()
    @Published var focused = FocusPreference().enabled {
        didSet {
            FocusPreference().enabled = focused
            // Update the document-start preference for subsequent navigations.
            let scripts = page.view.configuration.userContentController
            scripts.removeAllUserScripts()
            DotFocusMode.install(in: scripts)
            page.syncFocus()
        }
    }
    private var window: NSWindow?
    private let shortcut = Shortcut()
    @Published var name = UserDefaults.standard.string(forKey: "name") ?? "" {
        didSet {
            UserDefaults.standard.set(name, forKey: "name")
            window?.title = displayName(name)
        }
    }
    @Published var pinned = UserDefaults.standard.bool(forKey: "pinned") {
        didSet {
            UserDefaults.standard.set(pinned, forKey: "pinned")
            window?.level = pinned ? .floating : .normal
        }
    }
    @Published var key = UserDefaults.standard.string(forKey: "key") ?? "D" {
        didSet {
            UserDefaults.standard.set(key, forKey: "key")
            register()
        }
    }
    @Published var conflict = false
    @Published var icon: NSImage?
    private var iconURL: URL {
        URL.applicationSupportDirectory
            .appending(path: Bundle.main.bundleIdentifier ?? "DotDesktop")
            .appending(path: "Icon")
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let chat = ChatWindow(contentRect: NSRect(x: 0, y: 0, width: 520, height: 760),
                            styleMask: [.titled, .closable, .miniaturizable, .resizable],
                            backing: .buffered, defer: false)
        chat.toggleFocus = { [weak self] in self?.focused.toggle() }
        chat.title = displayName(name)
        chat.isReleasedWhenClosed = false
        chat.contentMinSize = NSSize(width: 360, height: 480)
        chat.collectionBehavior.insert(.fullScreenPrimary)
        chat.center()
        chat.setFrameAutosaveName("DotChat")
        chat.level = pinned ? .floating : .normal
        chat.contentView = NSHostingView(rootView: Chat(page: page))
        window = chat
        if let saved = NSImage(contentsOf: iconURL) { apply(saved) }
        register()
        show()
        page.goHome()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        show()
        return false
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func show() {
        NSApp.activate()
        window?.deminiaturize(nil)
        window?.makeKeyAndOrderFront(nil)
    }

    private func register() {
        conflict = !shortcut.install(key) { [weak self] in
            guard let self else { return }
            if self.window?.isKeyWindow == true { self.window?.orderOut(nil) }
            else { self.show() }
        }
    }

    private func apply(_ image: NSImage?) {
        icon = image
        NSApp.applicationIconImage = image
    }

    func useAvatar() {
        page.view.evaluateJavaScript("globalThis.dotDesktopFocus?.avatar()", in: nil,
                                     in: .defaultClient) { [weak self] result in
            guard let self else { return }
            if let encoded = try? result.get() as? String,
               let data = Data(base64Encoded: encoded), let image = NSImage(data: data) {
                self.confirmIcon(image, data: data)
                return
            }
            let alert = NSAlert()
            alert.messageText = "无法取得当前 Dot 的头像"
            alert.informativeText = "请等对话加载完成后重试。如果网页限制读取或无法确认头像，请选择本地图片。"
            alert.addButton(withTitle: "选择图片…")
            alert.addButton(withTitle: "取消")
            if alert.runModal() == .alertFirstButtonReturn { self.chooseIcon() }
        }
    }

    func chooseIcon() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.png, .jpeg, .heic, .webP, .icns]
        panel.message = "选择一张图片作为 Dot Desktop 的 Dock 图标"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            let data = try Data(contentsOf: url)
            guard let image = NSImage(data: data), image.isValid else {
                throw CocoaError(.fileReadCorruptFile)
            }
            confirmIcon(image, data: data)
        } catch { NSAlert(error: error).runModal() }
    }

    private func confirmIcon(_ image: NSImage, data: Data) {
        let alert = NSAlert()
        alert.icon = image
        alert.messageText = "使用这张图片作为 Dock 图标？"
        alert.informativeText = "确认后保存在本机，重新打开应用时继续使用。可在设置中恢复默认图标。"
        alert.addButton(withTitle: "使用图标")
        alert.addButton(withTitle: "取消")
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        do {
            try FileManager.default.createDirectory(at: iconURL.deletingLastPathComponent(),
                                                    withIntermediateDirectories: true)
            try data.write(to: iconURL, options: .atomic)
            apply(image)
        } catch { NSAlert(error: error).runModal() }
    }

    func resetIcon() {
        do {
            if FileManager.default.fileExists(atPath: iconURL.path) {
                try FileManager.default.removeItem(at: iconURL)
            }
            apply(nil)
        } catch { NSAlert(error: error).runModal() }
    }
}
