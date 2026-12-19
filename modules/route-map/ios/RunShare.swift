// A run as a picture or a replay video. It only draws what JS says (src/share/scene.ts): places and sizes in points, from the top left.
import AVFoundation
import ExpoModulesCore
import MapKit
import Photos

struct ShareText: Record {
  @Field var text: String = ""
  @Field var x: Double = 0   // the centre
  @Field var y: Double = 0
  @Field var size: Double = 13
  @Field var bold: Bool = false
  @Field var color: UIColor = .black
}

struct ShareLine: Record {
  @Field var pts: [Double] = []
  @Field var color: UIColor = .black
  @Field var width: Double = 1
}

struct ShareDot: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var r: Double = 5
  @Field var color: UIColor = .black
  @Field var ring: Double = 0
}

struct ShareMap: Record {
  @Field var rect: [Double] = []   // x, y, w, h as shares of the world map
  @Field var height: Double = 0
}

struct ShareScene: Record {
  @Field var width: Double = 0
  @Field var height: Double = 0
  @Field var scale: Double = 3
  @Field var fill: UIColor?        // nil = see-through
  @Field var map: ShareMap?
  @Field var lines: [ShareLine] = []
  @Field var dots: [ShareDot] = []
  @Field var texts: [ShareText] = []
}

struct ShareVideo: Record {
  @Field var base: ShareScene = ShareScene()
  @Field var path: [Double] = []
  @Field var color: UIColor = .black
  @Field var width: Double = 1
  @Field var frames: [Double] = []      // per frame: points passed, x, y
  @Field var numbers: [String] = []     // per frame: one text per slot
  @Field var slots: [ShareText] = []
  @Field var dots: [ShareDot] = []
  @Field var dot: ShareDot = ShareDot()
  @Field var last: ShareScene = ShareScene()
  @Field var lastFrames: Int = 0
  @Field var fps: Int = 30
}

enum RunShareError: Error { case cancelled, failed }

final class RunShare {
  private let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    .appendingPathComponent("share", isDirectory: true)
  private let lock = NSLock()
  private var job = 0                                   // goes up with every video and every cancel
  private var kept: (key: String, image: UIImage)?      // the last map: the picture and the video use the same one

  func clear() {
    cancel()
    lock.withLock { kept = nil }
    try? FileManager.default.removeItem(at: folder)
  }

  func cancel() { lock.withLock { job += 1 } }

  /// nil = the map couldn't be loaded.
  func picture(_ name: String, _ scene: ShareScene) async throws -> String? {
    guard let map = try await background(scene) else { return nil }
    let image = draw(scene, map)
    let seeThrough = scene.fill == nil
    guard let data = seeThrough ? image.pngData() : image.jpegData(compressionQuality: 0.92) else { throw RunShareError.failed }
    let file = try place(name + (seeThrough ? ".png" : ".jpg"))
    try data.write(to: file, options: .atomic)
    return file.absoluteString
  }

  private func place(_ name: String) throws -> URL {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder.appendingPathComponent(name)
  }

  /// The streets for a scene; an empty picture when it has no map; nil when Maps doesn't answer.
  private func background(_ scene: ShareScene) async throws -> UIImage? {
    guard let map = scene.map else { return UIImage() }
    guard map.rect.count == 4 else { throw RunShareError.failed }
    let key = "\(map.rect) \(map.height) \(scene.width)"
    if let saved = lock.withLock({ kept }), saved.key == key { return saved.image }
    let world = MKMapSize.world
    let options = MKMapSnapshotter.Options()
    options.mapRect = MKMapRect(x: map.rect[0] * world.width, y: map.rect[1] * world.height,
                                width: map.rect[2] * world.width, height: map.rect[3] * world.height)
    options.size = CGSize(width: scene.width, height: map.height)
    options.traitCollection = UITraitCollection(traitsFrom: [
      UITraitCollection(userInterfaceStyle: .light), UITraitCollection(displayScale: scene.scale),
    ])
    options.mapType = .standard
    guard let shot = try? await MKMapSnapshotter(options: options).start() else { return nil }
    let image = shot.image
    lock.withLock { kept = (key, image) }
    return image
  }

  // MARK: drawing

  private func draw(_ scene: ShareScene, _ map: UIImage) -> UIImage {
    let format = UIGraphicsImageRendererFormat()
    format.scale = scene.scale
    format.opaque = scene.fill != nil
    format.preferredRange = .standard
    let size = CGSize(width: scene.width, height: scene.height)
    return UIGraphicsImageRenderer(size: size, format: format).image { _ in
      if let fill = scene.fill {
        fill.setFill()
        UIRectFill(CGRect(origin: .zero, size: size))
      }
      if let part = scene.map { map.draw(in: CGRect(x: 0, y: 0, width: scene.width, height: part.height)) }
      for line in scene.lines { stroke(points(line.pts), line.color, line.width) }
      for spot in scene.dots { dot(spot, at: CGPoint(x: spot.x, y: spot.y)) }
      for text in scene.texts { write(text.text, text) }
    }
  }

  private func points(_ flat: [Double]) -> [CGPoint] {
    stride(from: 0, to: flat.count - 1, by: 2).map { CGPoint(x: flat[$0], y: flat[$0 + 1]) }
  }

  private func stroke(_ pts: [CGPoint], _ color: UIColor, _ width: Double) {
    guard let first = pts.first, pts.count > 1 else { return }
    let path = UIBezierPath()
    path.move(to: first)
    for p in pts.dropFirst() { path.addLine(to: p) }
    path.lineWidth = width
    path.lineCapStyle = .round
    path.lineJoinStyle = .round
    color.setStroke()
    path.stroke()
  }

  private func dot(_ dot: ShareDot, at p: CGPoint) {
    let r = CGFloat(dot.r), ring = CGFloat(dot.ring)
    let rect = CGRect(x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r)
    UIColor.white.setFill()
    UIBezierPath(ovalIn: rect).fill()
    dot.color.setFill()
    UIBezierPath(ovalIn: rect.insetBy(dx: ring, dy: ring)).fill()
  }

  private func write(_ text: String, _ style: ShareText) {
    let font = UIFont.monospacedDigitSystemFont(ofSize: style.size, weight: style.bold ? .semibold : .regular)
    let looks: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: style.color]
    let size = (text as NSString).size(withAttributes: looks)
    let x = CGFloat(style.x) - size.width / 2, y = CGFloat(style.y) - size.height / 2
    (text as NSString).draw(at: CGPoint(x: x, y: y), withAttributes: looks)
  }

  // MARK: video

  /// nil = the map couldn't be loaded. Throws when it is cancelled or can't be written (also when the app was left).
  func video(_ name: String, _ v: ShareVideo, progress: @escaping (Double) -> Void) async throws -> String? {
    let mine = lock.withLock { () -> Int in job += 1; return job }
    guard let map = try await background(v.base) else { return nil }
    let still = draw(v.base, map), last = draw(v.last, map), path = points(v.path)
    let moving = v.frames.count / 3, all = moving + v.lastFrames, slots = v.slots.count
    guard moving > 0, v.fps > 0, v.numbers.count == moving * slots else { throw RunShareError.failed }

    let scale = v.base.scale, wide = Int(v.base.width * scale), high = Int(v.base.height * scale)
    let file = try place(name + ".mp4")
    let writer = try AVAssetWriter(outputURL: file, fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: wide, AVVideoHeightKey: high,
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 6_000_000],
      AVVideoColorPropertiesKey: [   // else players guess, and the route's colour is a little off
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
      ],
    ])
    input.expectsMediaDataInRealTime = false
    let feed = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA),
      kCVPixelBufferWidthKey as String: wide, kCVPixelBufferHeightKey as String: high,
      kCVPixelBufferCGImageCompatibilityKey as String: true, kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
    ])
    guard writer.canAdd(input) else { throw RunShareError.failed }
    writer.add(input)
    guard writer.startWriting() else { throw writer.error ?? RunShareError.failed }
    writer.startSession(atSourceTime: .zero)

    do {
      for n in 0..<all {
        while !input.isReadyForMoreMediaData, writer.status == .writing, !stopped(mine) {
          try await Task.sleep(nanoseconds: 3_000_000)
        }
        if stopped(mine) { throw RunShareError.cancelled }
        guard writer.status == .writing else { throw writer.error ?? RunShareError.failed }
        try autoreleasepool {
          guard let pool = feed.pixelBufferPool else { throw RunShareError.failed }
          var made: CVPixelBuffer?
          CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made)
          guard let buffer = made else { throw RunShareError.failed }
          try paint(buffer, scale: scale) {
            let whole = CGRect(x: 0, y: 0, width: v.base.width, height: v.base.height)
            guard n < moving else { last.draw(in: whole); return }
            still.draw(in: whole)
            let at = CGPoint(x: v.frames[3 * n + 1], y: v.frames[3 * n + 2])
            let passed = min(path.count, max(0, Int(v.frames[3 * n])))
            stroke(Array(path[0..<passed]) + [at], v.color, v.width)
            for spot in v.dots { dot(spot, at: CGPoint(x: spot.x, y: spot.y)) }
            dot(v.dot, at: at)
            for (i, slot) in v.slots.enumerated() { write(v.numbers[n * slots + i], slot) }
          }
          guard feed.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(n), timescale: CMTimeScale(v.fps))) else {
            throw writer.error ?? RunShareError.failed
          }
        }
        if n % 15 == 0 { progress(Double(n) / Double(all)) }
      }
      guard writer.status == .writing else { throw writer.error ?? RunShareError.failed }   // finishing a failed writer would crash
      writer.endSession(atSourceTime: CMTime(value: CMTimeValue(all), timescale: CMTimeScale(v.fps)))   // else the last frame has no length
      input.markAsFinished()
      await writer.finishWriting()
      guard writer.status == .completed else { throw writer.error ?? RunShareError.failed }
      if stopped(mine) { throw RunShareError.cancelled }
      return file.absoluteString
    } catch {
      if writer.status == .writing { writer.cancelWriting() }
      try? FileManager.default.removeItem(at: file)
      throw error
    }
  }

  private func stopped(_ mine: Int) -> Bool { lock.withLock { job != mine } }

  /// UIKit drawing into a video frame: points, from the top left.
  private func paint(_ buffer: CVPixelBuffer, scale: Double, _ body: () -> Void) throws {
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
          let context = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: CVPixelBufferGetWidth(buffer),
                                  height: CVPixelBufferGetHeight(buffer), bitsPerComponent: 8,
                                  bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: space,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
    else { throw RunShareError.failed }
    context.translateBy(x: 0, y: CGFloat(CVPixelBufferGetHeight(buffer)))
    context.scaleBy(x: CGFloat(scale), y: -CGFloat(scale))
    UIGraphicsPushContext(context)
    defer { UIGraphicsPopContext() }
    body()
  }

  // MARK: where it goes

  /// The file's own bytes, so that a PNG stays see-through.
  func copy(_ file: URL) throws {
    let data = try Data(contentsOf: file)
    UIPasteboard.general.setData(data, forPasteboardType: file.pathExtension == "png" ? "public.png" : "public.jpeg")
  }

  /// false = the user doesn't allow it.
  func save(_ file: URL, video: Bool) async throws -> Bool {
    let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
    guard status == .authorized || status == .limited else { return false }
    try await PHPhotoLibrary.shared().performChanges {
      PHAssetCreationRequest.forAsset().addResource(with: video ? .video : .photo, fileURL: file, options: nil)
    }
    return true
  }
}
