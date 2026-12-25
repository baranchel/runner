// A run as a picture or a replay video, and the year recap as a film. It only draws what JS says (src/share/scene.ts, src/recap/film.ts): places and sizes in points, from the top left.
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
  @Field var opacity: Double = 1
  @Field var scale: Double = 1     // around the centre
}

struct ShareLine: Record {
  @Field var pts: [Double] = []
  @Field var color: UIColor = .black
  @Field var width: Double = 1
  @Field var parts: [Int] = []     // points of each part, when the pen is lifted in between; empty = one line
  @Field var fill: Bool = false    // a closed shape instead of a line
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
  @Field var over: [ShareLine] = []   // on top of the texts
}

struct ShareFrame: Record {
  @Field var scene: ShareScene = ShareScene()
  @Field var times: Int = 1   // how many frames it is shown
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
  private var film: (job: Int, recorder: Recorder)?     // being made, see filmStart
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
    return UIGraphicsImageRenderer(size: size, format: format).image { _ in render(scene, map) }
  }

  /// Into the current context.
  private func render(_ scene: ShareScene, _ map: UIImage) {
    if let fill = scene.fill {
      fill.setFill()
      UIRectFill(CGRect(x: 0, y: 0, width: scene.width, height: scene.height))
    }
    if let part = scene.map { map.draw(in: CGRect(x: 0, y: 0, width: scene.width, height: part.height)) }
    for line in scene.lines { draw(line) }
    for spot in scene.dots { dot(spot, at: CGPoint(x: spot.x, y: spot.y)) }
    for text in scene.texts { write(text.text, text) }
    for line in scene.over { draw(line) }
  }

  private func draw(_ line: ShareLine) {
    let all = points(line.pts)
    var from = 0
    let path = UIBezierPath()
    let parts = line.parts.isEmpty ? [all.count] : line.parts
    for count in parts {
      guard count > 1, from + count <= all.count else { return }
      path.move(to: all[from])
      for p in all[(from + 1)..<(from + count)] { path.addLine(to: p) }
      if line.fill { path.close() }
      from += count
    }
    if line.fill {
      line.color.setFill()
      path.fill()
    } else {
      ink(path, line.color, line.width)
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
    ink(path, color, width)
  }

  private func ink(_ path: UIBezierPath, _ color: UIColor, _ width: Double) {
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
    guard style.opacity != 1 || style.scale != 1, let context = UIGraphicsGetCurrentContext() else {
      (text as NSString).draw(at: CGPoint(x: x, y: y), withAttributes: looks)
      return
    }
    context.saveGState()
    context.translateBy(x: CGFloat(style.x), y: CGFloat(style.y))
    context.scaleBy(x: CGFloat(style.scale), y: CGFloat(style.scale))
    context.setAlpha(CGFloat(style.opacity))
    (text as NSString).draw(at: CGPoint(x: -size.width / 2, y: -size.height / 2), withAttributes: looks)
    context.restoreGState()
  }

  // MARK: video

  /// nil = the map couldn't be loaded. Throws when it is cancelled or can't be written (also when the app was left).
  func video(_ name: String, _ v: ShareVideo, progress: @escaping (Double) -> Void) async throws -> String? {
    let mine = lock.withLock { () -> Int in job += 1; return job }
    guard let map = try await background(v.base) else { return nil }
    let still = draw(v.base, map), last = draw(v.last, map), path = points(v.path)
    let moving = v.frames.count / 3, all = moving + v.lastFrames, slots = v.slots.count
    guard moving > 0, v.fps > 0, v.numbers.count == moving * slots else { throw RunShareError.failed }

    let file = try place(name + ".mp4")
    let recorder = try Recorder(file, width: v.base.width, height: v.base.height, scale: v.base.scale, fps: v.fps)
    let whole = CGRect(x: 0, y: 0, width: v.base.width, height: v.base.height)
    do {
      for n in 0..<all {
        try await recorder.add(stopped: { self.stopped(mine) }) {
          guard n < moving else { last.draw(in: whole); return }
          still.draw(in: whole)
          let at = CGPoint(x: v.frames[3 * n + 1], y: v.frames[3 * n + 2])
          let passed = min(path.count, max(0, Int(v.frames[3 * n])))
          stroke(Array(path[0..<passed]) + [at], v.color, v.width)
          for spot in v.dots { dot(spot, at: CGPoint(x: spot.x, y: spot.y)) }
          dot(v.dot, at: at)
          for (i, slot) in v.slots.enumerated() { write(v.numbers[n * slots + i], slot) }
        }
        if n % 15 == 0 { progress(Double(n) / Double(all)) }
      }
      return try await recorder.end(stopped: { self.stopped(mine) })
    } catch {
      recorder.drop()
      throw error
    }
  }

  // MARK: film: a video that JS sends picture by picture (src/recap/film.ts)

  func filmStart(_ name: String, width: Double, height: Double, scale: Double, fps: Int) throws {
    let recorder = try Recorder(try place(name + ".mp4"), width: width, height: height, scale: scale, fps: fps)
    lock.withLock { () -> Void in
      job += 1
      film = (job, recorder)
    }
  }

  /// Throws when it was cancelled or can't be written (also when the app was left); then the film is gone.
  func filmAdd(_ frames: [ShareFrame]) async throws {
    try await withFilm { recorder, stopped in
      for frame in frames {
        guard let map = try await self.background(frame.scene) else { throw RunShareError.failed }
        try await recorder.add(times: frame.times, stopped: stopped) { self.render(frame.scene, map) }
      }
    }
  }

  func filmEnd() async throws -> String {
    try await withFilm(last: true) { recorder, stopped in try await recorder.end(stopped: stopped) }
  }

  private func withFilm<T>(last: Bool = false, _ body: (Recorder, @escaping () -> Bool) async throws -> T) async throws -> T {
    func forget(_ mine: Int) { lock.withLock { () -> Void in if film?.job == mine { film = nil } } }   // not a newer one
    guard let (mine, recorder) = lock.withLock({ film }) else { throw RunShareError.cancelled }
    do {
      let result = try await body(recorder, { self.stopped(mine) })
      if last { forget(mine) }
      return result
    } catch {
      recorder.drop()
      forget(mine)
      throw error
    }
  }

  private func stopped(_ mine: Int) -> Bool { lock.withLock { job != mine } }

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

/// Writes drawings into an mp4, one after the other.
private final class Recorder {
  private let file: URL, scale: Double, fps: Int
  private let writer: AVAssetWriter, input: AVAssetWriterInput, feed: AVAssetWriterInputPixelBufferAdaptor
  private var count = 0   // pictures so far

  init(_ file: URL, width: Double, height: Double, scale: Double, fps: Int) throws {
    let wide = Int(width * scale), high = Int(height * scale)
    guard wide > 0, high > 0, fps > 0 else { throw RunShareError.failed }
    self.file = file
    self.scale = scale
    self.fps = fps
    writer = try AVAssetWriter(outputURL: file, fileType: .mp4)
    input = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: wide, AVVideoHeightKey: high,
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 6_000_000],
      AVVideoColorPropertiesKey: [   // else players guess, and the route's colour is a little off
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
      ],
    ])
    input.expectsMediaDataInRealTime = false
    feed = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA),
      kCVPixelBufferWidthKey as String: wide, kCVPixelBufferHeightKey as String: high,
      kCVPixelBufferCGImageCompatibilityKey as String: true, kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
    ])
    guard writer.canAdd(input) else { throw RunShareError.failed }
    writer.add(input)
    guard writer.startWriting() else { throw writer.error ?? RunShareError.failed }
    writer.startSession(atSourceTime: .zero)
  }

  /// One picture, shown `times` frames long. It is drawn once.
  func add(times: Int = 1, stopped: () -> Bool, _ body: () -> Void) async throws {
    var drawn: CVPixelBuffer?
    for _ in 0..<max(1, times) {
      while !input.isReadyForMoreMediaData, writer.status == .writing, !stopped() {
        try await Task.sleep(nanoseconds: 3_000_000)
      }
      if stopped() { throw RunShareError.cancelled }
      guard writer.status == .writing else { throw writer.error ?? RunShareError.failed }
      try autoreleasepool {
        if drawn == nil {
          guard let pool = feed.pixelBufferPool else { throw RunShareError.failed }
          CVPixelBufferPoolCreatePixelBuffer(nil, pool, &drawn)
          guard let fresh = drawn else { throw RunShareError.failed }
          try paint(fresh, scale: scale, body)
        }
        guard let buffer = drawn,
              feed.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(count), timescale: CMTimeScale(fps))) else {
          throw writer.error ?? RunShareError.failed
        }
      }
      count += 1
    }
  }

  /// The file's URL.
  func end(stopped: () -> Bool) async throws -> String {
    if stopped() { throw RunShareError.cancelled }
    guard count > 0, writer.status == .writing else { throw writer.error ?? RunShareError.failed }   // finishing a failed writer would crash
    writer.endSession(atSourceTime: CMTime(value: CMTimeValue(count), timescale: CMTimeScale(fps)))   // else the last frame has no length
    input.markAsFinished()
    await writer.finishWriting()
    guard writer.status == .completed else { throw writer.error ?? RunShareError.failed }
    if stopped() { throw RunShareError.cancelled }
    return file.absoluteString
  }

  /// It failed or was cancelled.
  func drop() {
    if writer.status == .writing { writer.cancelWriting() }
    try? FileManager.default.removeItem(at: file)
  }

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
}
