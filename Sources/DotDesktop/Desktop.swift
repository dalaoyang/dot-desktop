import SwiftUI
import DotCore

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

    func saveIcon(_ url: URL?) throws {
        let files = FileManager.default
        if let url {
            let data = try Data(contentsOf: url)
            guard let image = NSImage(data: data), image.isValid else {
                throw CocoaError(.fileReadCorruptFile)
            }
            try files.createDirectory(at: iconURL.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: iconURL, options: .atomic)
            apply(image)
        } else {
            if files.fileExists(atPath: iconURL.path) { try files.removeItem(at: iconURL) }
            apply(nil)
        }
    }
}
