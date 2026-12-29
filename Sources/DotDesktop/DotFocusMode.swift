import DotCore
import WebKit

@MainActor
enum DotFocusMode {
    static func install(in controller: WKUserContentController) {
        let bundle = Bundle.main.bundleURL.pathExtension == "app" ? Bundle.main : Bundle.module
        func resource(_ ext: String) -> String? {
            guard let url = bundle.url(forResource: "DotFocusMode", withExtension: ext,
                                       subdirectory: "Focus") else { return nil }
            return try? String(contentsOf: url, encoding: .utf8)
        }
        guard let script = resource("js"), let css = resource("css"),
              let encoded = try? JSONEncoder().encode(css) else { return }
        let source = "(\(script))(window.location, \(String(decoding: encoded, as: UTF8.self)), \(FocusPreference().enabled))"
        controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart,
                                             forMainFrameOnly: true, in: .defaultClient))
    }
}

extension Browser {
    func syncFocus() {
        let enabled = FocusPreference().enabled
        if !enabled { reveal() }
        view.evaluateJavaScript("globalThis.dotDesktopFocus?.set(\(enabled))",
                                in: nil, in: .defaultClient, completionHandler: nil)
    }

    func inspectFocus() {
        view.evaluateJavaScript("globalThis.dotDesktopFocus?.status()", in: nil,
                                in: .defaultClient) { result in
            let alert = NSAlert()
            alert.messageText = "专属对话模式"
            alert.informativeText = (try? result.get() as? String) ?? "脚本不可用或非官方页面"
            alert.runModal()
        }
    }
}
