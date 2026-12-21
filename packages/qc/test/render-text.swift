import AppKit
import Foundation

let text = CommandLine.arguments[1] as NSString
let output = CommandLine.arguments[2]
let size = NSSize(width: 1080, height: 1920)
let image = NSImage(size: size)
image.lockFocus()
NSColor(calibratedRed: 0.12, green: 0.08, blue: 0.16, alpha: 1).setFill()
NSRect(origin: .zero, size: size).fill()
text.draw(
  at: NSPoint(x: 80, y: 240),
  withAttributes: [
    .font: NSFont.boldSystemFont(ofSize: 64),
    .foregroundColor: NSColor.white,
  ]
)
image.unlockFocus()
guard let tiff = image.tiffRepresentation,
      let bitmap = NSBitmapImageRep(data: tiff),
      let jpeg = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.9]) else {
  exit(2)
}
try jpeg.write(to: URL(fileURLWithPath: output))
