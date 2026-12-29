import SwiftUI
import WebKit
import DotCore

struct Chat: View {
    @ObservedObject var page: Browser

    var body: some View {
        ZStack(alignment: .top) {
            WebContent(view: page.view)
                .allowsHitTesting(!page.cover.visible)
                .accessibilityHidden(page.cover.visible)
            if page.cover.visible {
                LaunchScreen(reveal: page.reveal)
            } else if page.loading { ProgressView().controlSize(.small).padding(8) }
            if let message = page.failure {
                ContentUnavailableView {
                    Label("无法加载页面", systemImage: "network.slash")
                } description: {
                    Text(message)
                } actions: {
                    Button("重试") { page.retry() }
                    Button("返回 Dot") { page.goHome() }
                    Button("在浏览器打开") { NSWorkspace.shared.open(home) }
                }
                .background(.background)
            }
        }
    }
}

private struct LaunchScreen: View {
    @Environment(\.colorScheme) private var scheme
    let reveal: () -> Void

    var body: some View {
        ZStack {
            Color(white: scheme == .dark ? 0.105 : 0.98)
            VStack(spacing: 16) {
                Image(nsImage: NSApp.applicationIconImage)
                    .resizable().scaledToFit().frame(width: 94, height: 94)
                ProgressView().controlSize(.small)
            }
            VStack {
                Spacer()
                Button("显示网页", action: reveal).buttonStyle(.link).padding(.bottom, 20)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(Rectangle())
    }
}

private struct WebContent: NSViewRepresentable {
    let view: WKWebView
    func makeNSView(context: Context) -> WKWebView { view }
    func updateNSView(_ view: WKWebView, context: Context) {}
}

@MainActor
final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    let view: WKWebView
    @Published private(set) var cover = LaunchCover(focused: FocusPreference().enabled)
    private var deadline: Task<Void, Never>?
    @Published var loading = false
    @Published var failure: String?
    var avatarContextChanged: (() -> Void)?
    private var routeObservation: NSKeyValueObservation?
    private var panels: [ObjectIdentifier: NSWindow] = [:]

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        DotFocusMode.install(in: config.userContentController)
        view = WKWebView(frame: .zero, configuration: config)
        super.init()
        configure(view)
        routeObservation = view.observe(\.url, options: [.new]) { [weak self] _, _ in
            Task { @MainActor in
                self?.syncFocus()
                self?.avatarContextChanged?()
            }
        }
    }

    private func configure(_ web: WKWebView) {
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
    }

    private func prepare(_ url: URL?) {
        deadline?.cancel()
        cover = LaunchCover(focused: FocusPreference().enabled && LaunchCover.supports(url))
        guard let id = cover.load else { return }
        deadline = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(12)) } catch { return }
            guard let self, self.cover.load == id else { return }
            self.cover.expire(load: id)
            self.cancelReadiness()
        }
    }

    private func cancelReadiness() {
        view.evaluateJavaScript("globalThis.dotDesktopFocus?.cancelReady()",
                                in: nil, in: .defaultClient, completionHandler: nil)
    }

    func reveal() {
        guard cover.visible else { return }
        deadline?.cancel()
        cover.dismiss()
        cancelReadiness()
    }

    func goHome() {
        prepare(home)
        view.load(URLRequest(url: home))
    }

    func retry() {
        guard let url = view.url else { return goHome() }
        prepare(url)
        view.reload()
    }

    func webView(_ web: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        if web === view {
            loading = true
            avatarContextChanged?()
            failure = nil
            if cover.visible { cover.invalidateDocument() }
        }
    }

    func webView(_ web: WKWebView, didCommit navigation: WKNavigation!) {
        guard web === view else { return }
        syncFocus()
        guard cover.visible else { return }
        cover.commit(web.url)
        guard cover.visible else { deadline?.cancel(); return }
        awaitLayout()
    }

    private func awaitLayout() {
        guard let id = cover.document else { return }
        view.callAsyncJavaScript("return await globalThis.dotDesktopFocus?.whenReady()",
                                arguments: [:], in: nil, in: .defaultClient) { [weak self] result in
            guard let self, self.cover.document == id,
                  let state = try? result.get() as? String,
                  state == "ready" || state == "bypass" else { return }
            self.deadline?.cancel()
            self.cover.reveal(document: id)
        }
    }

    func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) {
        if web === view {
            loading = false
            avatarContextChanged?()
            syncFocus()
            // Injection may not have finished at didCommit. This replaces any
            // pending check, without extending the deadline or revealing early.
            awaitLayout()
        }
        web.window?.subtitle = web.url?.host ?? ""
        if web.url?.host == home.host { web.window?.subtitle = "" }
    }

    private func report(_ web: WKWebView, _ error: Error) {
        let reason = error as NSError
        if web === view { loading = false }
        if reason.domain == NSURLErrorDomain && reason.code == NSURLErrorCancelled { return }
        // WebKit interrupts the pending navigation when a download takes over.
        if reason.domain == "WebKitErrorDomain" && reason.code == 102 { return }
        if web === view { reveal(); failure = reason.localizedDescription }
        else { NSAlert(error: error).runModal() }
    }

    func webView(_ web: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        report(web, error)
    }

    func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        report(web, error)
    }

    func webViewWebContentProcessDidTerminate(_ web: WKWebView) {
        if web === view { reveal(); loading = false; failure = "网页进程已退出，请重新加载。" }
        else { web.window?.close() }
    }

    func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if web === view, action.targetFrame?.isMainFrame == true,
           action.navigationType == .reload, !cover.visible {
            prepare(url)
        }
        switch Route.destination(url) {
        case .embedded:
            decisionHandler(action.shouldPerformDownload ? .download : .allow)
        case .browser:
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated {
                NSWorkspace.shared.open(url)
            } else {
                let alert = NSAlert()
                alert.messageText = "在浏览器中打开 \(url.host ?? "")？"
                alert.informativeText = "浏览器与此应用的登录状态相互独立。"
                alert.addButton(withTitle: "打开")
                alert.addButton(withTitle: "取消")
                if alert.runModal() == .alertFirstButtonReturn { NSWorkspace.shared.open(url) }
            }
        case .blocked:
            decisionHandler(.cancel)
        }
    }

    func webView(_ web: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")
        if !response.canShowMIMEType || disposition?.lowercased().hasPrefix("attachment") == true {
            decisionHandler(.download)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ web: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard action.targetFrame == nil else { return nil }
        let child = WKWebView(frame: .zero, configuration: configuration)
        configure(child)
        let panel = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 580, height: 700),
                             styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        panel.isReleasedWhenClosed = false
        panel.title = action.request.url?.host ?? "Dot Desktop"
        panel.level = web.window?.level ?? .normal
        panel.contentView = child
        panel.center()
        let id = ObjectIdentifier(child)
        panels[id] = panel
        panel.delegate = self
        panel.makeKeyAndOrderFront(nil)
        return child
    }

    func webViewDidClose(_ web: WKWebView) { panels[ObjectIdentifier(web)]?.close() }

    func webView(_ web: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let picker = NSOpenPanel()
        picker.allowsMultipleSelection = parameters.allowsMultipleSelection
        picker.canChooseDirectories = parameters.allowsDirectories
        completionHandler(picker.runModal() == .OK ? picker.urls : nil)
    }

    func webView(_ web: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
        if web === view { loading = false }
    }

    func webView(_ web: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
        if web === view { loading = false }
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let save = NSSavePanel()
        save.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
        guard save.runModal() == .OK, let url = save.url else { return completionHandler(nil) }
        guard !FileManager.default.fileExists(atPath: url.path) else {
            NSAlert(error: CocoaError(.fileWriteFileExists)).runModal()
            return completionHandler(nil)
        }
        completionHandler(url)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if (error as? URLError)?.code != .cancelled { NSAlert(error: error).runModal() }
    }
}

extension Browser: NSWindowDelegate {
    func windowWillClose(_ notification: Notification) {
        guard let panel = notification.object as? NSWindow, let child = panel.contentView as? WKWebView else { return }
        panels.removeValue(forKey: ObjectIdentifier(child))
    }
}

extension Browser {
    private func dialog(_ frame: WKFrameInfo, message: String, cancel: Bool) -> NSAlert {
        let alert = NSAlert()
        alert.messageText = frame.securityOrigin.host
        alert.informativeText = message
        alert.addButton(withTitle: "确定")
        if cancel { alert.addButton(withTitle: "取消") }
        return alert
    }

    func webView(_ web: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        dialog(frame, message: message, cancel: false).runModal()
        completionHandler()
    }

    func webView(_ web: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(dialog(frame, message: message, cancel: true).runModal() == .alertFirstButtonReturn)
    }

    func webView(_ web: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        let alert = dialog(frame, message: prompt, cancel: true)
        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        input.stringValue = defaultText ?? ""
        alert.accessoryView = input
        alert.window.initialFirstResponder = input
        completionHandler(alert.runModal() == .alertFirstButtonReturn ? input.stringValue : nil)
    }
}
