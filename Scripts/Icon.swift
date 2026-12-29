import AppKit

// Draw at each native icon size so the silhouette stays crisp in Finder and the Dock.
for size in [16, 32, 128, 256, 512] {
    for factor in [1, 2] {
        let side = size * factor
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side,
                                      bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                                      isPlanar: false, colorSpaceName: .deviceRGB,
                                      bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
        let transform = NSAffineTransform()
        transform.scale(by: CGFloat(side) / 100)
        transform.concat()
        NSColor(srgbRed: 0.08, green: 0.15, blue: 0.20, alpha: 1).setFill()
        NSBezierPath(roundedRect: NSRect(x: 8, y: 8, width: 84, height: 84),
                     xRadius: 20, yRadius: 20).fill()
        NSColor(srgbRed: 0.48, green: 0.92, blue: 0.81, alpha: 1).setFill()
        NSBezierPath(ovalIn: NSRect(x: 27, y: 29, width: 46, height: 46)).fill()
        let tail = NSBezierPath()
        tail.move(to: NSPoint(x: 31, y: 43))
        tail.line(to: NSPoint(x: 29, y: 25))
        tail.line(to: NSPoint(x: 50, y: 34))
        tail.close()
        tail.fill()
        NSGraphicsContext.restoreGraphicsState()
        let suffix = factor == 2 ? "@2x" : ""
        let file = "icon_\(size)x\(size)\(suffix).png"
        let url = URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent(file)
        try bitmap.representation(using: .png, properties: [:])!.write(to: url)
    }
}
