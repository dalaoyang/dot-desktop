#if os(macOS)
import CoreGraphics
import ImageIO
import Foundation

/// The known 8×11 sprite puts a full-height character on a near-white tile.
/// WebKit can paint just its upper rows while the source is still decoding.
public struct AvatarFrame {
    private let pixels: [UInt8]
    private static let width = 52
    private static let height = 56

    public init?(_ image: CGImage) {
        let w = Self.width, h = Self.height
        guard image.width * h == image.height * w,
              let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        var rgba = [UInt8](repeating: 0, count: w * h * 4)
        let drawn = rgba.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(data: buffer.baseAddress, width: w, height: h,
                                          bitsPerComponent: 8, bytesPerRow: w * 4, space: space,
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return false }
            context.interpolationQuality = .high
            context.draw(image, in: CGRect(x: 0, y: 0, width: CGFloat(w), height: CGFloat(h)))
            return true
        }
        guard drawn else { return nil }
        pixels = rgba
    }

    public init?(png: Data) {
        guard let source = CGImageSourceCreateWithData(png as CFData, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return nil }
        self.init(image)
    }

    public var complete: Bool {
        let w = Self.width, h = Self.height
        var rows = [Int](repeating: 0, count: h)
        var count = 0
        for i in stride(from: 0, to: pixels.count, by: 4) {
            guard pixels[i + 3] == 255 else { return false }
            if min(pixels[i], pixels[i + 1], pixels[i + 2]) < 230 {
                rows[i / 4 / w] += 1
                count += 1
            }
        }
        // Require several foreground pixels near both ends, not a single noise pixel.
        return count >= w * h / 10 && rows.prefix(h / 5).contains { $0 >= 3 } &&
            rows.suffix(h / 5).contains { $0 >= 3 } && rows.filter { $0 >= 3 }.count >= h * 2 / 3
    }

    public func matches(_ other: AvatarFrame) -> Bool {
        // Ignore PNG metadata and one-step color space rounding, not missing rows.
        zip(pixels, other.pixels).allSatisfy { abs(Int($0.0) - Int($0.1)) <= 1 }
    }
}
#endif
