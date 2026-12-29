import DotCore
import WebKit

/// Keep the light sample visible while WebKit renders the black backing.
/// This is a native sibling outside the web view, never part of its snapshot.
private final class AvatarShield: NSImageView {
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
}

extension Browser {
    enum AvatarResult {
        case offer, unchanged
        case cached(String)
        case image(Data, String)
    }

    /// Both manual preview and opt-in follow use the same isolated script.
    func readAvatar(authorized: Bool, known: String = "", cached: Data? = nil) async -> AvatarResult? {
        guard let url = view.url, !loading, failure == nil else { return nil }
        let value = await view.avatarValue(
            "return await globalThis.dotDesktopFocus?.checkAvatar(follow, known)",
            arguments: ["follow": authorized, "known": known])
        guard view.url == url, !loading, failure == nil else { return nil }
        if let state = value as? String {
            if state == "offer" && !authorized { return .offer }
            return state == "unchanged" && authorized ? .unchanged : nil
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
        guard let first = await snapshot(configuration, id: id, url: url),
              let frame = AvatarFrame(first), frame.complete else { return nil }
        // A document and its CSS can be stable while WebKit is progressively
        // decoding the sprite. Never commit an incomplete or changing tile.
        do { try await Task.sleep(for: .milliseconds(180)) } catch { return nil }
        guard await validSurface(id), !Task.isCancelled,
              let second = await snapshot(configuration, id: id, url: url),
              let final = AvatarFrame(second), final.complete, frame.matches(final) else { return nil }
        guard let host = view.window?.contentView else { return nil }
        let shield = AvatarShield(frame: view.convert(region, to: host))
        shield.image = NSImage(cgImage: second, size: region.size)
        shield.imageScaling = .scaleAxesIndependently
        host.addSubview(shield, positioned: .above, relativeTo: nil)
        // Let WebKit paint the restored page before removing the light sample.
        defer {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { shield.removeFromSuperview() }
        }
        let switched = await view.avatarValue("return await globalThis.dotDesktopFocus?.blackMatte(id)",
                                             arguments: ["id": id])
        guard switched as? Bool == true,
              let black = await snapshot(configuration, id: id, url: url),
              let cutout = AvatarCutout(light: second, black: black) else { return nil }
        let version = result["version"] as? String ?? ""
        if let cached, cutout.matches(cached) { return .cached(version) }
        guard let data = cutout.png() else { return nil }
        return .image(data, version)
    }

    private func snapshot(_ configuration: WKSnapshotConfiguration, id: String, url: URL) async -> CGImage? {
        guard !Task.isCancelled, view.url == url, !loading, failure == nil,
              let snapshot = try? await view.takeSnapshot(configuration: configuration),
              snapshot.size == configuration.rect.size,
              await validSurface(id), !Task.isCancelled, view.url == url, !loading, failure == nil
        else { return nil }
        return snapshot.cgImage(forProposedRect: nil, context: nil, hints: nil)
    }

    private func validSurface(_ id: String) async -> Bool {
        let valid = await view.avatarValue("return globalThis.dotDesktopFocus?.validateCapture(id)",
                                           arguments: ["id": id])
        return valid as? Bool == true
    }
}
