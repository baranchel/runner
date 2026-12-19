// Apple Maps with a run's route on it: zoom, move, rotate. Never shows the user's own position.
// It draws what it is told and reports a finger held on the route; what the colours and markers mean is worked out in JS.
// All places are shares of the world map (Web Mercator, as MapKit itself uses), flat: x, y, x, y …
import ExpoModulesCore
import MapKit

private final class Spot: MKPointAnnotation {
  enum Kind { case start, end, mark(Int), dot }
  var kind = Kind.dot
}

public final class LiveMapView: ExpoView, MKMapViewDelegate, UIGestureRecognizerDelegate {
  // Expo may set every prop again on each update: only a real change is drawn.
  var points: [Double] = [] { didSet { if points != oldValue { lineChanged = true; spotsChanged = true } } }
  var pieces: [[Double]] = [] { didSet { if pieces != oldValue { lineChanged = true } } }
  var colors: [UIColor] = [] { didSet { if colors != oldValue { lineChanged = true } } }
  var marks: [Double] = [] { didSet { if marks != oldValue { spotsChanged = true } } }
  var startColor: UIColor = .green
  var endColor: UIColor = .red
  var satellite = false { didSet { if satellite != oldValue { map.mapType = satellite ? .hybrid : .standard } } }
  var hold = false { didSet { press.isEnabled = hold } }   // switched off under a finger = released
  var holdSec = 0.2 { didSet { press.minimumPressDuration = holdSec } }
  var finger = 24.0   // pt: how far beside the route still counts
  let onHold = EventDispatcher()

  private let map = MKMapView()
  private let press = UILongPressGestureRecognizer()
  private var whole: MKMapRect?
  private var strokes: [ObjectIdentifier: UIColor] = [:]   // the colour of each overlay; none = the white edge under them
  private var dot: Spot?
  private var lineChanged = false
  private var spotsChanged = false
  private var fitted = false

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    map.delegate = self
    map.overrideUserInterfaceStyle = .light   // the app is light only
    map.isPitchEnabled = false
    addSubview(map)
    press.addTarget(self, action: #selector(held(_:)))
    press.minimumPressDuration = holdSec
    press.isEnabled = false
    press.delegate = self
    map.addGestureRecognizer(press)
  }

  public func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                                shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }

  /// Holding beside the route does nothing: the map then moves as always.
  public override func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool {
    guard gesture === press else { return super.gestureRecognizerShouldBegin(gesture) }
    return onRoute(press.location(in: map))
  }

  @objc private func held(_ press: UILongPressGestureRecognizer) {
    switch press.state {
    case .began:
      UIImpactFeedbackGenerator(style: .light).impactOccurred()
      freeze(true)
      tell("grab")
    case .changed:
      tell("move")
    case .ended, .cancelled, .failed:
      freeze(false)
      onHold(["phase": "release", "x": 0, "y": 0, "tol": 0])
    default: break
    }
  }

  /// The map stands still under the finger. Switching scrolling off also ends a drag that has just begun.
  private func freeze(_ on: Bool) {
    map.isScrollEnabled = !on
    map.isZoomEnabled = !on
    map.isRotateEnabled = !on
  }

  private func tell(_ phase: String) {
    let (at, tol) = place(press.location(in: map)), world = MKMapSize.world
    onHold(["phase": phase, "x": at.x / world.width, "y": at.y / world.height, "tol": tol / world.width])
  }

  /// A place on screen and a finger's width there, in map points.
  private func place(_ p: CGPoint) -> (MKMapPoint, Double) {
    let at = MKMapPoint(map.convert(p, toCoordinateFrom: map))
    let edge = MKMapPoint(map.convert(CGPoint(x: p.x + finger, y: p.y), toCoordinateFrom: map))
    return (at, hypot(edge.x - at.x, edge.y - at.y))
  }

  private func onRoute(_ p: CGPoint) -> Bool {
    let (at, tol) = place(p), pts = mapPoints(points)
    guard pts.count > 1 else { return false }
    for i in 1..<pts.count {
      let a = pts[i - 1], dx = pts[i].x - a.x, dy = pts[i].y - a.y, len = dx * dx + dy * dy
      let along: Double = (at.x - a.x) * dx + (at.y - a.y) * dy
      let u: Double = len > 0 ? min(1, max(0, along / len)) : 0
      if hypot(at.x - a.x - u * dx, at.y - a.y - u * dy) <= tol { return true }
    }
    return false
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    map.frame = bounds
    guard !fitted, whole != nil, window != nil, bounds.width > 0 else { return }
    fitted = true
    fit(animated: false)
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

  private func mapPoints(_ flat: [Double]) -> [MKMapPoint] {
    let world = MKMapSize.world
    return stride(from: 0, to: flat.count - 1, by: 2).map { MKMapPoint(x: flat[$0] * world.width, y: flat[$0 + 1] * world.height) }
  }

  /// The camera stays: the sharper line arrives while the user may be zooming.
  func redraw() {
    if lineChanged { drawLine() }
    if spotsChanged { drawSpots() }
    lineChanged = false
    spotsChanged = false
    setNeedsLayout()   // props come before the map has a size: the first fit waits for layoutSubviews
  }

  private func drawLine() {
    map.removeOverlays(map.overlays)
    strokes = [:]
    let pts = mapPoints(points)
    guard pts.count > 1 else { whole = nil; return }
    let casing = MKPolyline(points: pts, count: pts.count)
    whole = casing.boundingMapRect
    // One overlay per colour: pace makes hundreds of pieces, and as many overlays would make zooming slow.
    var order: [UIColor] = []
    var lines: [UIColor: [MKPolyline]] = [:]
    for (flat, color) in zip(pieces, colors) {
      let part = mapPoints(flat)
      guard part.count > 1 else { continue }
      if lines[color] == nil { order.append(color) }
      lines[color, default: []].append(MKPolyline(points: part, count: part.count))
    }
    var all: [MKOverlay] = [casing]
    for color in order {
      let overlay = MKMultiPolyline(lines[color] ?? [])
      strokes[ObjectIdentifier(overlay)] = color
      all.append(overlay)
    }
    map.addOverlays(all, level: .aboveRoads)   // street names stay readable
  }

  private func drawSpots() {
    map.removeAnnotations(map.annotations.filter { $0 !== dot })
    let pts = mapPoints(points)
    guard let first = pts.first, let last = pts.last else { return }
    var all = [spot(.start, first), spot(.end, last)]
    for (i, p) in mapPoints(marks).enumerated() { all.append(spot(.mark(i + 1), p)) }
    map.addAnnotations(all)
  }

  private func spot(_ kind: Spot.Kind, _ p: MKMapPoint) -> Spot {
    let s = Spot()
    s.kind = kind
    s.coordinate = p.coordinate
    return s
  }

  /// The dot of a held finger or the replay. Empty = none. A function, not a prop: it moves 60 times a second.
  func moveDot(_ at: [Double]) {
    guard let p = mapPoints(at).first else {
      if let dot { map.removeAnnotation(dot) }
      dot = nil
      return
    }
    if let dot { dot.coordinate = p.coordinate; return }
    let new = spot(.dot, p)
    dot = new
    map.addAnnotation(new)
  }

  /// The whole route, clear of the bar and the bottom edge; never closer than about 400 m (a running track).
  func fit(animated: Bool) {
    guard let rect = whole else { return }
    let least = 400 * MKMapPointsPerMeterAtLatitude(MKMapPoint(x: rect.midX, y: rect.midY).coordinate.latitude)
    let grow = rect.insetBy(dx: min(0, (rect.width - least) / 2), dy: min(0, (rect.height - least) / 2))
    let safe = safeAreaInsets
    map.setVisibleMapRect(grow, edgePadding: UIEdgeInsets(top: safe.top + 32, left: 32, bottom: safe.bottom + 72, right: 32), animated: animated)
  }

  public func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
    let r: MKOverlayPathRenderer
    if let lines = overlay as? MKMultiPolyline {
      r = MKMultiPolylineRenderer(multiPolyline: lines)
      r.strokeColor = strokes[ObjectIdentifier(lines)] ?? Self.ink
      r.lineWidth = 5
    } else if let line = overlay as? MKPolyline {
      r = MKPolylineRenderer(polyline: line)
      r.strokeColor = .white
      r.lineWidth = 9
    } else { return MKOverlayRenderer(overlay: overlay) }
    r.lineCap = .round
    r.lineJoin = .round
    return r
  }

  public func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
    guard let spot = annotation as? Spot else { return nil }
    let view = MKAnnotationView(annotation: spot, reuseIdentifier: nil)
    view.isEnabled = false
    view.displayPriority = .required   // never hidden, also when start and end are at the same place
    switch spot.kind {
    case .start:
      view.image = Self.circle(20, startColor)
      view.zPriority = MKAnnotationViewZPriority(rawValue: 600)
    case .end:   // smaller and on top: both show when a run ends where it began
      view.image = Self.circle(13, endColor)
      view.zPriority = MKAnnotationViewZPriority(rawValue: 700)
    case .mark(let n):
      view.image = Self.circle(22, .white, text: "\(n)")
      view.zPriority = .min
      view.displayPriority = .defaultHigh   // hidden when markers would overlap
      view.collisionMode = .circle
    case .dot:
      view.image = Self.circle(18, Self.ink)
      view.collisionMode = .none   // a km marker stays while the dot passes over it
      view.zPriority = .max
    }
    return view
  }

  private static let ink = UIColor(red: 0x1C / 255, green: 0x1C / 255, blue: 0x1E / 255, alpha: 1)

  /// A dot with a white ring; with a number: white with a thin ink ring.
  private static func circle(_ side: CGFloat, _ fill: UIColor, text: String? = nil) -> UIImage {
    UIGraphicsImageRenderer(size: CGSize(width: side, height: side)).image { _ in
      let rect = CGRect(x: 0, y: 0, width: side, height: side)
      (text == nil ? UIColor.white : ink).setFill()
      UIBezierPath(ovalIn: rect).fill()
      let ring: CGFloat = text == nil ? 2.5 : 1
      fill.setFill()
      UIBezierPath(ovalIn: rect.insetBy(dx: ring, dy: ring)).fill()
      guard let text else { return }
      let style: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: 11, weight: .semibold), .foregroundColor: ink]
      let size = (text as NSString).size(withAttributes: style)
      (text as NSString).draw(at: CGPoint(x: (side - size.width) / 2, y: (side - size.height) / 2), withAttributes: style)
    }
  }
}
