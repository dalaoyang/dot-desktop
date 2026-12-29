import AppKit

// The 1024px master is rendered from Resources/Dot.svg.
let master = NSImage(contentsOfFile: "Resources/Dot.png")!
for size in [16, 32, 128, 256, 512] {
    for factor in [1, 2] {
        let side = size * factor
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side,
                                      bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                                      isPlanar: false, colorSpaceName: .deviceRGB,
                                      bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
        NSGraphicsContext.current?.imageInterpolation = .high
        master.draw(in: NSRect(x: 0, y: 0, width: CGFloat(side), height: CGFloat(side)),
                    from: .zero, operation: .copy, fraction: 1)
        NSGraphicsContext.restoreGraphicsState()
        let suffix = factor == 2 ? "@2x" : ""
        let file = "icon_\(size)x\(size)\(suffix).png"
        let url = URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent(file)
        try bitmap.representation(using: .png, properties: [:])!.write(to: url)
    }
}
