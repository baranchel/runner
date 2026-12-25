// Apple Maps for a run's route: still pictures (the line is drawn in JS on top), place names, and a live map view.
// picture(name, rect, size, full) → file URL | nil. full = the Apple Maps look with places; else paler, for small pictures.
// rect = x, y, w, h as shares of the world map (0..1, Web Mercator);
// size = width, height in points. Kept in the caches folder, so a picture is made once.
// clear() removes them all (logout): the pictures show where someone runs.
// share…: a run as a picture or video (RunShare.swift).
import ExpoModulesCore
import CoreLocation
import MapKit

public class RouteMapModule: Module {
  private let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    .appendingPathComponent("route-maps", isDirectory: true)
  private let share = RunShare()

  public func definition() -> ModuleDefinition {
    Name("RouteMap")
    Events("onShareProgress")

    AsyncFunction("picture") { (name: String, rect: [Double], size: [Double], full: Bool) async -> String? in
      guard rect.count == 4, size.count == 2 else { return nil }
      let file = self.folder.appendingPathComponent(name + ".jpg")
      if FileManager.default.fileExists(atPath: file.path) { return file.absoluteString }

      let options = MKMapSnapshotter.Options()
      let world = MKMapSize.world
      options.mapRect = MKMapRect(x: rect[0] * world.width, y: rect[1] * world.height,
                                  width: rect[2] * world.width, height: rect[3] * world.height)
      options.size = CGSize(width: size[0], height: size[1])
      options.traitCollection = UITraitCollection(traitsFrom: [
        UITraitCollection(userInterfaceStyle: .light), UITraitCollection(displayScale: 3),
      ])
      options.mapType = full ? .standard : .mutedStandard   // preferredConfiguration needs iOS 17 here; the app supports 16.4
      options.pointOfInterestFilter = full ? .includingAll : .excludingAll

      // offline or refused by Maps → nil, JS asks again when the app comes back to the front
      guard let shot = try? await MKMapSnapshotter(options: options).start(),
            let data = shot.image.jpegData(compressionQuality: 0.85) else { return nil }
      do {
        try FileManager.default.createDirectory(at: self.folder, withIntermediateDirectories: true)
        try data.write(to: file, options: .atomic)
        return file.absoluteString
      } catch { return nil }
    }

    Function("clear") {
      try? FileManager.default.removeItem(at: self.folder)
      self.share.clear()
    }

    AsyncFunction("sharePicture") { (name: String, scene: ShareScene) async throws -> String? in
      try await self.share.picture(name, scene)
    }
    AsyncFunction("shareVideo") { (name: String, video: ShareVideo) async throws -> String? in
      try await self.share.video(name, video) { done in self.sendEvent("onShareProgress", ["done": done]) }
    }
    // The year recap: JS sends the pictures, a few at a time, and waits for each call.
    AsyncFunction("filmStart") { (name: String, width: Double, height: Double, scale: Double, fps: Int) in
      try self.share.filmStart(name, width: width, height: height, scale: scale, fps: fps)
    }
    AsyncFunction("filmAdd") { (frames: [ShareFrame]) async throws -> Void in try await self.share.filmAdd(frames) }
    AsyncFunction("filmEnd") { () async throws -> String in try await self.share.filmEnd() }
    Function("cancelShareVideo") { self.share.cancel() }
    AsyncFunction("copyPicture") { (file: URL) in try self.share.copy(file) }.runOnQueue(.main)
    AsyncFunction("saveToPhotos") { (file: URL, video: Bool) async throws -> Bool in
      try await self.share.save(file, video: video)
    }
    Function("clearShare") { self.share.clear() }

    // points = shares of the world map. One { city, area, country } each (missing parts left out), nil = a lookup failed.
    AsyncFunction("places") { (points: [[Double]]) async -> [[String: String]]? in
      let geocoder = CLGeocoder(), world = MKMapSize.world
      var found: [[String: String]] = []
      for p in points where p.count == 2 {
        let c = MKMapPoint(x: p[0] * world.width, y: p[1] * world.height).coordinate
        do {
          let place = try await geocoder.reverseGeocodeLocation(
            CLLocation(latitude: c.latitude, longitude: c.longitude), preferredLocale: Locale(identifier: "en")).first
          var mark: [String: String] = [:]
          mark["city"] = place?.locality
          mark["area"] = place?.administrativeArea
          mark["country"] = place?.country
          found.append(mark)
        } catch let e as CLError where e.code == .geocodeFoundNoResult {
          found.append([:])   // an answer: nothing there (sea, desert)
        } catch { return nil }   // offline or Apple's limit: JS asks again another time
      }
      return found
    }

    View(LiveMapView.self) {
      Events("onHold")
      Prop("points") { (view: LiveMapView, points: [Double]) in view.points = points }
      Prop("pieces") { (view: LiveMapView, pieces: [[Double]]) in view.pieces = pieces }
      Prop("colors") { (view: LiveMapView, colors: [UIColor]) in view.colors = colors }
      Prop("marks") { (view: LiveMapView, marks: [Double]) in view.marks = marks }
      Prop("startColor") { (view: LiveMapView, color: UIColor) in view.startColor = color }
      Prop("endColor") { (view: LiveMapView, color: UIColor) in view.endColor = color }
      Prop("satellite") { (view: LiveMapView, on: Bool) in view.satellite = on }
      Prop("hold") { (view: LiveMapView, on: Bool) in view.hold = on }
      Prop("holdSec") { (view: LiveMapView, sec: Double) in view.holdSec = sec }
      Prop("finger") { (view: LiveMapView, width: Double) in view.finger = width }
      OnViewDidUpdateProps { (view: LiveMapView) in view.redraw() }
      AsyncFunction("fit") { (view: LiveMapView) in view.fit(animated: true) }
      AsyncFunction("moveDot") { (view: LiveMapView, at: [Double]) in view.moveDot(at) }
    }
  }
}
