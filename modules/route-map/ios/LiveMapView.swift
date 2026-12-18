// Apple Maps with a run's route on it: zoom, move, rotate. Never shows the user's own position.
import ExpoModulesCore
import MapKit

private final class Dot: MKPointAnnotation {
  var finish = false
}

public final class LiveMapView: ExpoView, MKMapViewDelegate {
  var points: [Double] = []   // x, y, x, y … as shares of the world map (Web Mercator, as MapKit itself uses)
  var color: UIColor = .red

  private let map = MKMapView()
  private var casing: MKPolyline?
  private var line: MKPolyline?
  private var fitted = false

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    map.delegate = self
    map.overrideUserInterfaceStyle = .light   // the app is light only
    map.isPitchEnabled = false
    addSubview(map)
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    map.frame = bounds
    fitOnce()
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    setNeedsLayout()
  }

  /// The height of the bar is known only while the screen opens: fit again with it.
  public override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    fitted = false
    setNeedsLayout()
  }

  /// New points or colour. The camera stays: the sharper line arrives while the user may be zooming.
  func redraw() {
    map.removeOverlays(map.overlays)
    map.removeAnnotations(map.annotations)
    let world = MKMapSize.world
    let pts = stride(from: 0, to: points.count - 1, by: 2).map {
      MKMapPoint(x: points[$0] * world.width, y: points[$0 + 1] * world.height)
    }
    guard let first = pts.first, let last = pts.last, pts.count > 1 else { line = nil; casing = nil; return }
    let under = MKPolyline(points: pts, count: pts.count), over = MKPolyline(points: pts, count: pts.count)
    casing = under
    line = over
    map.addOverlays([under, over], level: .aboveRoads)   // street names stay readable
    for (point, finish) in [(first, false), (last, true)] {
      let dot = Dot()
      dot.coordinate = point.coordinate
      dot.finish = finish
      map.addAnnotation(dot)
    }
    setNeedsLayout()   // props come before the map has a size: the first fit waits for layoutSubviews
  }

  private func fitOnce() {
    guard !fitted, line != nil, window != nil, bounds.width > 0 else { return }
    fitted = true
    fit(animated: false)
  }

  /// The whole route, clear of the bar and the bottom edge; never closer than about 400 m (a running track).
  func fit(animated: Bool) {
    guard let rect = line?.boundingMapRect else { return }
    let least = 400 * MKMapPointsPerMeterAtLatitude(MKMapPoint(x: rect.midX, y: rect.midY).coordinate.latitude)
    let grow = rect.insetBy(dx: min(0, (rect.width - least) / 2), dy: min(0, (rect.height - least) / 2))
    let safe = safeAreaInsets
    map.setVisibleMapRect(grow, edgePadding: UIEdgeInsets(top: safe.top + 32, left: 32, bottom: safe.bottom + 72, right: 32), animated: animated)
  }

  public func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
    guard let polyline = overlay as? MKPolyline else { return MKOverlayRenderer(overlay: overlay) }
    let r = MKPolylineRenderer(polyline: polyline)
    let under = polyline === casing
    r.strokeColor = under ? .white : color
    r.lineWidth = under ? 9 : 5
    r.lineCap = .round
    r.lineJoin = .round
    return r
  }

  public func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
    guard let dot = annotation as? Dot else { return nil }
    let view = MKAnnotationView(annotation: dot, reuseIdentifier: nil)
    view.image = Self.image(finish: dot.finish)
    view.isEnabled = false
    view.displayPriority = .required                 // never hidden when both are at the same place
    view.zPriority = dot.finish ? .max : .min        // the small finish dot sits on the start ring
    return view
  }

  /// Start: white with a dark ring, 18 pt. Finish: dark, 10 pt. The same as in RouteMap.tsx.
  private static func image(finish: Bool) -> UIImage {
    let ink = UIColor(red: 0x1C / 255, green: 0x1C / 255, blue: 0x1E / 255, alpha: 1)
    let side: CGFloat = finish ? 10 : 18
    return UIGraphicsImageRenderer(size: CGSize(width: side, height: side)).image { _ in
      let circle = CGRect(x: 0, y: 0, width: side, height: side)
      ink.setFill()
      UIBezierPath(ovalIn: circle).fill()
      if !finish {
        UIColor.white.setFill()
        UIBezierPath(ovalIn: circle.insetBy(dx: 2, dy: 2)).fill()
      }
    }
  }
}
