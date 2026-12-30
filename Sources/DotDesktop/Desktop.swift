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
                Toggle("跟随 Dot 头像", isOn: $controller.followsAvatar)
                Button("使用当前 Dot 头像…") { controller.useAvatar() }
                Button("从图片选择…") { controller.chooseIcon() }
                Button("恢复默认图标") { controller.resetIcon() }.disabled(controller.icon == nil && !controller.followsAvatar)
            }
            Button("检查专属模式…") { controller.page.inspectFocus() }
        }
        CommandGroup(replacing: .newItem) {
            Button("显示对话") { controller.show() }.keyboardShortcut("1")
            Button("工作空间…") { controller.open(.spaces) }.keyboardShortcut("2")
            Button("AI Inbox") { controller.open(.inbox) }.keyboardShortcut("3")
            Button("搜索任务…") { controller.command("search") }.keyboardShortcut("k")
            Button("返回 Dot") { controller.show(); controller.page.goHome() }.keyboardShortcut("0")
            Button("重新加载") { controller.page.retry() }.keyboardShortcut("r")
            Button("在默认浏览器打开 Dot") { NSWorkspace.shared.open(home) }
            Divider()
            Toggle("窗口置顶", isOn: $controller.pinned)
        }
    }
}

private final class ChatWindow: NSWindow {
    var shortcut: ((String) -> Void)?
    var toggleFocus: (() -> Void)?

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        // Consume the shortcut before WKWebView can handle the site's sidebar command.
        if event.type == .keyDown,
           event.modifierFlags.intersection([.command, .shift, .control, .option]) == [.command, .shift],
           event.charactersIgnoringModifiers?.lowercased() == "s", let toggleFocus {
            if !event.isARepeat { toggleFocus() }
            return true
        }
        if event.type == .keyDown, event.modifierFlags.intersection([.command, .option, .control, .shift]) == .command,
           let key = event.charactersIgnoringModifiers?.lowercased(), ["1","2","3","k"].contains(key), let shortcut {
            if !event.isARepeat { shortcut(key) }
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
    lazy var spaces = Workspace()
    @Published var section = SectionID.dot
    @Published var inspector = false
    @Published var wideReview = false
    @Published var settingsRequest = 0
    @Published var pendingCount = 0
    @Published var dark = false

    func setAppearance(_ choice: Bool?) {
        UserDefaults.standard.set(choice, forKey: "workspaceDark")
        NSApp.appearance = choice.flatMap { NSAppearance(named: $0 ? .darkAqua : .aqua) }
        dark = NSApp.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
    }

    func toggleInspector() {
        wideReview = false
        inspector.toggle()
        spaces.navigate(inspector ? "inspector" : "dismissInspector")
        window?.makeFirstResponder(inspector ? spaces.page : page.view)
    }

    func open(_ target: SectionID) {
        if inspector { toggleInspector() }
        section = target
        if target != .dot { spaces.navigate(target.rawValue) }
        NSApp.activate()
        window?.deminiaturize(nil)
        window?.makeKeyAndOrderFront(nil)
        window?.makeFirstResponder(target == .dot ? page.view : spaces.page)
        if target == .dot { scheduleAvatarCheck() }
    }

    func command(_ action: String) {
        if section == .dot { open(.spaces) }
        spaces.navigate(action)
    }


    func applicationWillTerminate(_ notification: Notification) {
        Workspace.stopRunningTasks()
    }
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
    private let icons = DockIconStore(url: URL.applicationSupportDirectory
        .appending(path: Bundle.main.bundleIdentifier ?? "DotDesktop")
        .appending(path: "Icon"))
    private var avatarVersion = ""
    private var avatarTask: Task<Void, Never>?
    @Published var followsAvatar = false {
        didSet {
            avatarVersion = ""
            if !followsAvatar {
                page.view.evaluateJavaScript("globalThis.dotDesktopFocus?.forgetAvatar()",
                                             in: nil, in: .defaultClient, completionHandler: nil)
            }
            if icons.follows != followsAvatar { icons.setFollow(followsAvatar) }
            scheduleAvatarCheck()
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        dark = NSApp.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        if let saved = UserDefaults.standard.object(forKey: "workspaceDark") as? Bool {
            dark = saved
            NSApp.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        }
        spaces.badgeChanged = { [weak self] count in self?.pendingCount = count }
        spaces.routeChanged = { [weak self] route in
            guard let self else { return }
            switch route {
            case "settings": self.settingsRequest += 1
            case "wideReview": self.wideReview = self.inspector
            case "restoreInspector": self.wideReview = false
            case "dismissInspector": if self.inspector { self.toggleInspector() }
            case "dot": self.open(.dot)
            default:
                if let target = SectionID(rawValue: route) {
                    if self.inspector { self.toggleInspector() }
                    self.section = target
                }
            }
        }
        let chat = ChatWindow(contentRect: NSRect(x: 0, y: 0, width: 1210, height: 800),
                            styleMask: [.titled, .closable, .miniaturizable, .resizable],
                            backing: .buffered, defer: false)
        chat.toggleFocus = { [weak self] in self?.focused.toggle() }
        chat.shortcut = { [weak self] key in
            switch key {
            case "1": self?.show()
            case "2": self?.open(.spaces)
            case "3": self?.open(.inbox)
            default: self?.command("search")
            }
        }
        chat.title = displayName(name)
        chat.isReleasedWhenClosed = false
        chat.contentMinSize = NSSize(width: 540, height: 540)
        chat.collectionBehavior.insert(.fullScreenPrimary)
        chat.center()
        chat.setFrameAutosaveName("DotChat")
        chat.level = pinned ? .floating : .normal
        chat.contentView = NSHostingView(rootView: Shell(controller: self))
        window = chat
        if let data = icons.data, let saved = NSImage(data: data) { apply(saved) }
        if icons.follows { followsAvatar = true }
        page.avatarContextChanged = { [weak self] in self?.scheduleAvatarCheck() }
        register()
        show()
        page.goHome()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        show()
        return false
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func show() { open(.dot) }

    func applicationDidBecomeActive(_ notification: Notification) {
        scheduleAvatarCheck()
    }

    private func scheduleAvatarCheck() {
        avatarTask?.cancel()
        guard icons.shouldAsk || icons.follows, !page.loading,
              let url = page.view.url, LaunchCover.supports(url), url.path.contains("~") else { return }
        avatarTask = Task { [weak self] in
            // Coalesce activation, Dock reopen, hotkey and SPA route callbacks.
            // The composer and avatar can mount after WebKit finishes navigation.
            for delay in [400, 800, 1600, 3200, 6400, 12800] {
                do { try await Task.sleep(for: .milliseconds(delay)) } catch { return }
                guard let self, self.canCheckAvatar(url) else { return }
                if self.page.cover.visible { continue }
                let follow = self.icons.follows
                let value = await self.page.readAvatar(authorized: follow, known: self.avatarVersion,
                                                       cached: self.icons.data)
                guard !Task.isCancelled, self.canCheckAvatar(url), follow == self.icons.follows else { return }
                guard let value else { continue }
                if case .offer = value { self.offerAvatarFollow(); return }
                if case let .cached(version) = value { self.avatarVersion = version; return }
                guard follow, case let .image(data, version) = value else { return }
                if data != self.icons.data {
                    guard let image = NSImage(data: data), image.isValid,
                          (try? self.icons.save(data, automatic: true)) == true else { return }
                    self.apply(image)
                }
                self.avatarVersion = version
                return
            }
        }
    }

    private func canCheckAvatar(_ url: URL) -> Bool {
        section == .dot && NSApp.isActive && window?.isVisible == true && page.view.url == url &&
            !page.loading && page.failure == nil && (icons.shouldAsk || icons.follows)
    }

    private func offerAvatarFollow() {
        guard icons.shouldAsk, let window, window.isKeyWindow, window.attachedSheet == nil else { return }
        icons.setFollow(false) // Record the offer before presentation, including dismissal.
        let alert = NSAlert()
        alert.messageText = "让 Dock 图标跟随当前 Dot 的头像？"
        alert.informativeText = "开启后，应用会在启动、唤起或切换对话时检查网页顶部的头像，并在本机保存最近一次同步的图标。可随时在设置中关闭。"
        alert.addButton(withTitle: "暂不开启")
        alert.addButton(withTitle: "开启跟随")
        alert.beginSheetModal(for: window) { [weak self] response in
            if response == .alertSecondButtonReturn { self?.followsAvatar = true }
        }
    }

    private func register() {
        conflict = !shortcut.install(key) { [weak self] in
            guard let self else { return }
            if self.section == .dot && self.window?.isKeyWindow == true { self.window?.orderOut(nil) }
            else { self.show() }
        }
    }

    private func apply(_ image: NSImage?) {
        icon = image
        NSApp.applicationIconImage = image
    }

    func useAvatar() {
        Task { [weak self] in
            guard let self else { return }
            if case let .image(data, _) = await self.page.readAvatar(authorized: true),
               let image = NSImage(data: data) {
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
            try icons.save(data, automatic: false)
            followsAvatar = false
            apply(image)
        } catch { NSAlert(error: error).runModal() }
    }

    func resetIcon() {
        do {
            try icons.reset()
            followsAvatar = false
            apply(nil)
        } catch { NSAlert(error: error).runModal() }
    }
}
