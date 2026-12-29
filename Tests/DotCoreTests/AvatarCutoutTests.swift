#if os(macOS)
import AppKit
import Testing
import DotCore

// Asymmetric placement catches inverted bitmap coordinates. The white stripe
// and partially transparent colored edge must both survive the two mattes.
private func sample(_ background: CGFloat, scale: Int = 2, last: Int = 52) throws -> CGImage {
    let rgb = try #require(CGColorSpace(name: CGColorSpace.sRGB))
    let ctx = try #require(CGContext(data: nil, width: 52 * scale, height: 56 * scale,
                                     bitsPerComponent: 8, bytesPerRow: 52 * scale * 4, space: rgb,
                                     bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
    ctx.scaleBy(x: CGFloat(scale), y: CGFloat(scale))
    ctx.setFillColor(red: background, green: background, blue: background, alpha: 1)
    ctx.fill(CGRect(x: 0, y: 0, width: 52, height: 56))
    ctx.setFillColor(red: 0.4, green: 0.1, blue: 0.3, alpha: 1)
    ctx.fill(CGRect(x: 3, y: 10, width: 26, height: CGFloat(last - 10)))
    ctx.setFillColor(red: 1, green: 1, blue: 1, alpha: 1)
    ctx.fill(CGRect(x: 12, y: 21, width: 8, height: 13))
    ctx.setFillColor(red: 0, green: 0.4, blue: 0.8, alpha: 0.5)
    ctx.fill(CGRect(x: 29, y: 10, width: 3, height: CGFloat(last - 10)))
    return try #require(ctx.makeImage())
}

@Test(arguments: [1, 2])
func transparentSprite(scale: Int) throws {
    let light = try sample(250.0 / 255, scale: scale)
    let black = try sample(0, scale: scale)
    let icon = try #require(AvatarCutout(light: light, black: black))
    let data = try #require(icon.png())
    let bitmap = try #require(NSBitmapImageRep(data: data))
    #expect(bitmap.pixelsWide == 512 && bitmap.pixelsHigh == 512)
    func color(_ x: Int, _ y: Int) throws -> NSColor {
        try #require(bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB))
    }
    for x in [0, 511] {
        for y in [0, 511] { #expect(try color(x, y).alphaComponent == 0) }
    }
    let white = try color(240, 256)
    #expect(white.alphaComponent > 0.99 && white.redComponent > 0.98 && white.blueComponent > 0.98)
    let edge = try color(397, 256)
    #expect(abs(edge.alphaComponent - 0.5) < 0.04)
    #expect(edge.redComponent < 0.04 && abs(edge.blueComponent - 0.8) < 0.04)
    let rows = try (0..<512).filter { try color(150, $0).alphaComponent > 0.5 }
    let columns = try (0..<512).filter { try color($0, 256).alphaComponent > 0.25 }
    #expect((450...462).contains(rows.count))
    #expect(abs(Double(columns.count) / Double(rows.count) - 29.0 / 42) < 0.02)
    let first = try #require(rows.first)
    let last = try #require(rows.last)
    #expect(abs(first + last - 511) <= 2)
    let left = try #require(columns.first)
    let right = try #require(columns.last)
    #expect(abs(left + right - 511) <= 4)
    #expect(icon.matches(data))
}

@Test func rejectUnsafePairsAndMigrateCache() throws {
    let light = try sample(250.0 / 255)
    let dark = try sample(0)
    let partial = try sample(0, last: 30)
    #expect(AvatarCutout(light: light, black: light) == nil)
    #expect(AvatarCutout(light: light, black: partial) == nil)
    let old = try #require(NSBitmapImageRep(cgImage: light).representation(using: .png, properties: [:]))
    let icon = try #require(AvatarCutout(light: light, black: dark))
    #expect(!icon.matches(old))
    let new = try #require(icon.png())
    let id = UUID().uuidString
    let defaults = try #require(UserDefaults(suiteName: id))
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(id)
    defer {
        defaults.removePersistentDomain(forName: id)
        try? FileManager.default.removeItem(at: url)
    }
    let store = DockIconStore(url: url, defaults: defaults)
    try store.save(old, automatic: false)
    #expect(try Data(contentsOf: url) == old)
    store.setFollow(true)
    let migrated = try store.save(new, automatic: true)
    #expect(migrated)
    let restored = try #require(DockIconStore(url: url, defaults: defaults).data)
    #expect(icon.matches(restored))
    let repeated = try store.save(new, automatic: true)
    #expect(!repeated)
}
#endif
