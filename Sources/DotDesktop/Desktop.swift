import SwiftUI
import WebKit

@main
struct Desktop: App {
    var body: some Scene {
        Window("Dot Desktop", id: "chat") {
            Chat().frame(minWidth: 480, minHeight: 400)
        }
        .defaultSize(width: 960, height: 760)
    }
}

struct Chat: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        let view = WKWebView(frame: .zero, configuration: config)
        view.load(URLRequest(url: URL(string: "https://chatgpt.com/dots")!))
        return view
    }

    func updateNSView(_ view: WKWebView, context: Context) {}
}
