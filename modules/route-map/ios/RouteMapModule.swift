// A still picture of Apple Maps for a run's route. The line itself is drawn in JS on top.
// picture(name, rect, size) → file URL | nil. rect = x, y, w, h as shares of the world map (0..1, Web Mercator);
// size = width, height in points. Kept in the caches folder, so a picture is made once.
// clear() removes them all (logout): the pictures show where someone runs.
import ExpoModulesCore
import MapKit

public class RouteMapModule: Module {
  private let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    .appendingPathComponent("route-maps", isDirectory: true)

  public func definition() -> ModuleDefinition {
    Name("RouteMap")

    AsyncFunction("picture") { (name: String, rect: [Double], size: [Double]) async -> String? in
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
      options.mapType = .mutedStandard   // preferredConfiguration needs iOS 17 here; the app supports 16.4
      options.pointOfInterestFilter = .excludingAll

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
    }
  }
}
