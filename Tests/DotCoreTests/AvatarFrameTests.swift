#if os(macOS)
import AppKit
import Testing
import DotCore

private func tile(lastRow: Int, color: CGFloat = 0.25) throws -> CGImage {
    let space = try #require(CGColorSpace(name: CGColorSpace.sRGB))
    let context = try #require(CGContext(data: nil, width: 104, height: 112, bitsPerComponent: 8,
                                         bytesPerRow: 416, space: space,
                                         bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
    context.setFillColor(red: 0.98, green: 0.98, blue: 0.98, alpha: 1)
    context.fill(CGRect(x: 0, y: 0, width: 104, height: 112))
    context.setFillColor(red: color, green: 0.4, blue: 0.6, alpha: 1)
    context.fill(CGRect(x: 19, y: 16, width: 66, height: CGFloat(lastRow - 15)))
    return try #require(context.makeImage())
}

@Test func partialSpriteNeverReplacesCachedIcon() throws {
    for lastRow in [15, 31, 83] {
        let image = try tile(lastRow: lastRow)
        let partial = try #require(AvatarFrame(image))
        #expect(!partial.complete)
    }
    let image = try tile(lastRow: 107)
    let full = try #require(AvatarFrame(image))
    #expect(full.complete)
    let second = try tile(lastRow: 107, color: 0.75)
    let changed = try #require(AvatarFrame(second))
    #expect(changed.complete && !full.matches(changed))
    let png = try #require(NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]))
    let restored = try #require(AvatarFrame(png: png))
    #expect(restored.complete && full.matches(restored))
}
#endif
