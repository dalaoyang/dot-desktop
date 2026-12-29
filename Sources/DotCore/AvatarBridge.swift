#if os(macOS)
import WebKit

extension WKWebView {
    /// Pin the completion-handler overload. With the default nil completion
    /// Swift can otherwise select the synchronous Void overload even with await.
    @MainActor
    public func avatarValue(_ script: String, arguments: [String: Any]) async -> Any? {
        await withCheckedContinuation { continuation in
            callAsyncJavaScript(script, arguments: arguments, in: nil, in: .defaultClient,
                                completionHandler: { result in
                guard let value = try? result.get(),
                      value is String || value is NSNumber || value is [String: Any] else {
                    continuation.resume(returning: nil)
                    return
                }
                continuation.resume(returning: value)
            })
        }
    }
}
#endif
