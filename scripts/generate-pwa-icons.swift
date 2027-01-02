import AppKit
import Foundation

let fileManager = FileManager.default
let projectDirectory = URL(fileURLWithPath: fileManager.currentDirectoryPath)
let sourceURL = projectDirectory.appendingPathComponent("assets/icon.png")
let outputDirectory = projectDirectory.appendingPathComponent("public/icons")

guard let logo = NSImage(contentsOf: sourceURL) else {
  fputs("Unable to load \(sourceURL.path)\n", stderr)
  exit(1)
}

try fileManager.createDirectory(
  at: outputDirectory,
  withIntermediateDirectories: true
)

func renderIcon(size: Int, fileName: String) throws {
  guard let bitmap = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: size,
    pixelsHigh: size,
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bitmapFormat: [],
    bytesPerRow: 0,
    bitsPerPixel: 0
  ) else {
    throw NSError(domain: "FitTrackIcons", code: 1)
  }

  bitmap.size = NSSize(width: size, height: size)

  NSGraphicsContext.saveGraphicsState()
  guard let context = NSGraphicsContext(bitmapImageRep: bitmap) else {
    NSGraphicsContext.restoreGraphicsState()
    throw NSError(domain: "FitTrackIcons", code: 2)
  }
  NSGraphicsContext.current = context

  let canvas = NSRect(x: 0, y: 0, width: size, height: size)
  NSColor(srgbRed: 230/255, green: 237/255, blue: 253/255, alpha: 1).setFill()
  canvas.fill()
  let margin = fileName.hasPrefix("maskable-") ? CGFloat(size) * 0.04 : 0
  logo.draw(in: canvas.insetBy(dx: margin, dy: margin))

  context.flushGraphics()
  NSGraphicsContext.restoreGraphicsState()

  guard let data = bitmap.representation(using: .png, properties: [:]) else {
    throw NSError(domain: "FitTrackIcons", code: 3)
  }
  try data.write(to: outputDirectory.appendingPathComponent(fileName))
}

for size in [72, 96, 128, 144, 152, 192, 384, 512] {
  try renderIcon(
    size: size,
    fileName: "icon-\(size)x\(size).png"
  )
}

try renderIcon(size: 180, fileName: "apple-touch-icon.png")
try renderIcon(size: 192, fileName: "maskable-icon-192x192.png")
try renderIcon(size: 512, fileName: "maskable-icon-512x512.png")

print("Generated FitTrack PWA icons in \(outputDirectory.path)")
