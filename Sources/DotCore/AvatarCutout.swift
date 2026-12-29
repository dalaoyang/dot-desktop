#if os(macOS)
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Recover the sprite alone from two opaque renders of the same frame.
/// Work at the snapshot's native resolution, in premultiplied sRGB throughout.
public struct AvatarCutout {
    private static let side = 512
    private let image: CGImage

    private static func context(_ w: Int, _ h: Int) -> CGContext? {
        guard let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        return CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                         space: space, bitmapInfo: CGBitmapInfo.byteOrder32Big.rawValue |
                            CGImageAlphaInfo.premultipliedLast.rawValue)
    }

    private static func pixels(_ image: CGImage) -> [UInt8]? {
        let w = image.width, h = image.height
        guard let ctx = context(w, h), let bytes = ctx.data else { return nil }
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: CGFloat(w), height: CGFloat(h)))
        return Array(UnsafeBufferPointer(start: bytes.assumingMemoryBound(to: UInt8.self), count: 4 * w * h))
    }

    public init?(light: CGImage, black: CGImage) {
        let w = light.width, h = light.height
        guard w == black.width, h == black.height, w * 56 == h * 52, (52...416).contains(w),
              let a = Self.pixels(light), let b = Self.pixels(black),
              let layer = Self.context(w, h), let storage = layer.data else { return nil }
        // Check both actual mattes. WebKit color conversion can shift 250 by a level.
        let corners = [0, w - 1, w * (h - 1), w * h - 1].map { $0 * 4 }
        var white = 0
        for i in corners {
            for c in 0..<3 {
                guard abs(Int(a[i+c]) - 250) <= 4, b[i+c] <= 3 else { return nil }
                white += Int(a[i+c])
            }
        }
        let matte = Double(white) / 12
        let out = storage.assumingMemoryBound(to: UInt8.self)
        var left = w, right = -1, top = h, bottom = -1
        for i in stride(from: 0, to: a.count, by: 4) {
            guard a[i+3] == 255, b[i+3] == 255 else { return nil }
            // light - black = (1 - alpha) * matte. The black pass already
            // contains premultiplied color, including white clothing and glints.
            let r = Int(a[i]) - Int(b[i])
            let g = Int(a[i+1]) - Int(b[i+1])
            let blue = Int(a[i+2]) - Int(b[i+2])
            let delta = Double(r + g + blue) / 3
            guard min(r, g, blue) >= -4, delta <= matte + 4,
                  max(r, g, blue) - min(r, g, blue) <= 12 else { return nil }
            let coverage = UInt8(clamping: Int((255 * (1 - delta / matte)).rounded()))
            let alpha: UInt8 = coverage <= 3 ? 0 : coverage
            for c in 0..<3 {
                guard Int(b[i+c]) <= Int(alpha) + 8 else { return nil }
                out[i+c] = min(b[i+c], alpha)
            }
            out[i+3] = alpha
            if alpha > 12 {
                let x = (i / 4) % w, y = (i / 4) / w
                left = min(left, x)
                right = max(right, x)
                top = min(top, y)
                bottom = max(bottom, y)
            }
        }
        let width = right - left + 1, height = bottom - top + 1
        guard height >= h * 2 / 3, width >= w / 5,
              let sprite = layer.makeImage(), let canvas = Self.context(Self.side, Self.side) else { return nil }
        let side = CGFloat(Self.side)
        let scale = side * 0.89 / CGFloat(max(width, height))
        canvas.clear(CGRect(x: 0, y: 0, width: side, height: side))
        canvas.interpolationQuality = .high
        // Bitmap rows start at the top. Quartz drawing coordinates start at the bottom.
        canvas.draw(sprite, in: CGRect(x: side / 2 - CGFloat(left + right + 1) * scale / 2,
                                       y: side / 2 - CGFloat(2 * h - top - bottom - 1) * scale / 2,
                                       width: CGFloat(w) * scale, height: CGFloat(h) * scale))
        guard let square = canvas.makeImage() else { return nil }
        image = square
    }

    public func matches(_ cached: Data) -> Bool {
        guard let source = CGImageSourceCreateWithData(cached as CFData, nil),
              let saved = CGImageSourceCreateImageAtIndex(source, 0, nil),
              saved.width == Self.side, saved.height == Self.side,
              let a = Self.pixels(saved), let b = Self.pixels(image) else { return false }
        return zip(a, b).allSatisfy { abs(Int($0.0) - Int($0.1)) <= 2 }
    }

    public func png() -> Data? {
        let data = NSMutableData()
        guard let output = CGImageDestinationCreateWithData(data as CFMutableData, UTType.png.identifier as CFString, 1, nil)
        else { return nil }
        CGImageDestinationAddImage(output, image, nil)
        guard CGImageDestinationFinalize(output) else { return nil }
        return data as Data
    }
}
#endif
