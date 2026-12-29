import AppKit
import WebKit

// Run in an ephemeral WebView with local fixtures only.
@MainActor
final class Fixture: NSObject, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    let view: WKWebView
    let window: NSWindow
    let test: String
    let css: String

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        view = WKWebView(frame: .zero, configuration: config)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 520, height: 760),
                          styleMask: [.titled], backing: .buffered, defer: false)
        func read(_ path: String) -> String {
            try! String(contentsOfFile: path, encoding: .utf8)
        }
        css = read("Sources/DotDesktop/Focus/DotFocusMode.css")
        let script = read("Sources/DotDesktop/Focus/DotFocusMode.js")
        test = "return await (\(read("Tests/Focus.js")))((\(script)), css)"
        super.init()
        view.configuration.userContentController.addScriptMessageHandler(self, contentWorld: .defaultClient,
                                                                           name: "fixtureTile")
        view.navigationDelegate = self
        window.contentView = view
        window.makeKeyAndOrderFront(nil)
        view.loadHTMLString(read("Tests/Focus.html"), baseURL: nil)
    }

    // Only the synthetic fixture has this handler. Verify that WebKit actually
    // renders the isolated first tile (solid black) at the requested coordinates.
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let rect = message.body as? [NSNumber], rect.count == 6 else {
            replyHandler(false, nil)
            return
        }
        let config = WKSnapshotConfiguration()
        config.rect = CGRect(x: rect[0].doubleValue, y: rect[1].doubleValue, width: 52, height: 56)
        config.afterScreenUpdates = true
        view.takeSnapshot(with: config) { image, _ in
            guard let image, image.size == config.rect.size,
                  let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
                replyHandler(false, nil)
                return
            }
            let bitmap = NSBitmapImageRep(cgImage: cg)
            let pixel = bitmap.colorAt(x: bitmap.pixelsWide / 2, y: bitmap.pixelsHigh / 2)
            replyHandler((pixel?.usingColorSpace(.sRGB)?.redComponent ?? 1) < 0.1, nil)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        view.callAsyncJavaScript(test, arguments: ["css": css], in: nil, in: .defaultClient) { result in
            print(result)
            guard (try? result.get() as? String) == "PASS" else { exit(1) }
            exit(0)
        }
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let fixture = Fixture()
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { exit(1) }
    withExtendedLifetime(fixture) { app.run() }
}
