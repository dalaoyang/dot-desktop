import WebKit

extension Browser {
    enum AvatarResult {
        case offer, unchanged
        case image(Data, String)
    }

    /// Both manual preview and opt-in follow use the same isolated script.
    func readAvatar(authorized: Bool, known: String = "") async -> AvatarResult? {
        guard let url = view.url, !loading, failure == nil else { return nil }
        let value = try? await view.callAsyncJavaScript(
            "return await globalThis.dotDesktopFocus?.checkAvatar(follow, known)",
            arguments: ["follow": authorized, "known": known], in: nil, in: .defaultClient)
        guard view.url == url, !loading, failure == nil else { return nil }
        if let state = value as? String {
            return state == "offer" && !authorized ? .offer : .unchanged
        }
        guard authorized, let result = value as? [String: Any] else { return nil }
        if let encoded = result["image"] as? String, let data = Data(base64Encoded: encoded) {
            return .image(data, result["version"] as? String ?? "")
        }
        guard let id = result["id"] as? String else { return nil }
        defer {
            view.callAsyncJavaScript("globalThis.dotDesktopFocus?.endCapture(id)",
                                     arguments: ["id": id], in: nil, in: .defaultClient, completionHandler: nil)
        }
        guard !Task.isCancelled, let rect = result["rect"] as? [NSNumber], rect.count == 6,
              rect[2] == 52, rect[3] == 56, view.pageZoom == 1, view.magnification == 1,
              abs(view.bounds.width - CGFloat(rect[4].doubleValue)) < 1,
              abs(view.bounds.height - CGFloat(rect[5].doubleValue)) < 1 else { return nil }
        let region = CGRect(x: rect[0].doubleValue, y: rect[1].doubleValue, width: 52, height: 56)
        guard view.bounds.contains(region), region.maxY <= view.bounds.height / 3,
              await validSurface(id), !Task.isCancelled else { return nil }
        let configuration = WKSnapshotConfiguration()
        configuration.rect = region
        configuration.afterScreenUpdates = true
        guard let snapshot = try? await view.takeSnapshot(configuration: configuration),
              !Task.isCancelled, view.url == url, !loading, failure == nil,
              await validSurface(id), snapshot.size == region.size,
              let cg = snapshot.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return nil }
        let bitmap = NSBitmapImageRep(cgImage: cg)
        // An unloaded background produces just the neutral backing.
        guard stride(from: 0, to: bitmap.pixelsHigh, by: 3).contains(where: { y in
            stride(from: 0, to: bitmap.pixelsWide, by: 3).contains { x in
                guard let color = bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB) else { return false }
                return min(color.redComponent, color.greenComponent, color.blueComponent) < 0.9
            }
        }), let data = bitmap.representation(using: .png, properties: [:]) else { return nil }
        return .image(data, "")
    }

    private func validSurface(_ id: String) async -> Bool {
        let valid = try? await view.callAsyncJavaScript("return globalThis.dotDesktopFocus?.validateCapture(id)",
                                                       arguments: ["id": id], in: nil, in: .defaultClient)
        return valid as? Bool == true
    }
}
