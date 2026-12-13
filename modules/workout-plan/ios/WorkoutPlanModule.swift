// RA-40: the WorkoutKit plan a Watch workout was started from, as plain JSON for JS.
// getPlan(uuid) → { warmup?, blocks: [{ iterations, steps: [{ purpose, goal, paceSec? }] }], cooldown? } | nil
// goal = { km, value, unit } | { sec } | { open: true }; paceSec = target pace s/km (middle of a speed-range alert).
// getStepKm(uuid) → km per step (workout activities by start time), the Watch's own figure as Fitness shows it | nil
// Read-only: HealthKit is never written.
import ExpoModulesCore
import HealthKit
import WorkoutKit

public class WorkoutPlanModule: Module {
  private let store = HKHealthStore()

  public func definition() -> ModuleDefinition {
    Name("WorkoutPlan")

    AsyncFunction("getPlan") { (uuid: String) async -> [String: Any]? in
      guard #available(iOS 17.0, *) else { return nil }
      guard let id = UUID(uuidString: uuid), let workout = await self.workout(id) else { return nil }
      // WorkoutKit throws (a private ImportError) when the workout has no plan → nil
      guard let plan = try? await workout.workoutPlan, case .custom(let custom) = plan.workout else { return nil }
      return serialize(custom)
    }

    AsyncFunction("getStepKm") { (uuid: String) async -> [Double]? in
      guard let id = UUID(uuidString: uuid), let workout = await self.workout(id) else { return nil }
      let type = HKQuantityType(.distanceWalkingRunning)
      let acts = workout.workoutActivities.sorted { $0.startDate < $1.startDate }
      // all or nothing: one step without a figure → nil (JS keeps the sample-based distances)
      let kms = acts.compactMap { $0.statistics(for: type)?.sumQuantity()?.doubleValue(for: .meter()) }
      return kms.count == acts.count && kms.count >= 2 ? kms.map { $0 / 1000 } : nil
    }
  }

  private func workout(_ id: UUID) async -> HKWorkout? {
    await withCheckedContinuation { cont in
      let q = HKSampleQuery(sampleType: .workoutType(), predicate: HKQuery.predicateForObject(with: id),
                            limit: 1, sortDescriptors: nil) { _, samples, _ in
        cont.resume(returning: samples?.first as? HKWorkout)
      }
      store.execute(q)
    }
  }
}

@available(iOS 17.0, *)
private func goal(_ g: WorkoutGoal) -> [String: Any] {
  switch g {
  case .distance(let v, let unit): return ["km": Measurement(value: v, unit: unit).converted(to: .kilometers).value, "value": v, "unit": unit.symbol]
  case .time(let v, let unit): return ["sec": Measurement(value: v, unit: unit).converted(to: .seconds).value]
  default: return ["open": true]  // open, energy, pool swim
  }
}

/// s/km from a speed; nil for 0.
private func pace(_ s: Measurement<UnitSpeed>) -> Double? {
  let mps = s.converted(to: .metersPerSecond).value
  return mps > 0 ? 1000 / mps : nil
}

/// Target pace: a range → the middle of the two paces (not of the speeds), a threshold → that pace.
@available(iOS 17.0, *)
private func targetPace(_ alert: (any WorkoutAlert)?) -> Double? {
  if let r = alert as? SpeedRangeAlert, let lo = pace(r.target.lowerBound), let hi = pace(r.target.upperBound) {
    return ((lo + hi) / 2).rounded()
  }
  if let t = alert as? SpeedThresholdAlert, let p = pace(t.target) { return p.rounded() }
  return nil  // HR / cadence / power alerts aren't used
}

@available(iOS 17.0, *)
private func step(_ s: WorkoutStep) -> [String: Any] {
  var o: [String: Any] = ["goal": goal(s.goal)]
  if let p = targetPace(s.alert) { o["paceSec"] = p }
  return o
}

@available(iOS 17.0, *)
private func serialize(_ w: CustomWorkout) -> [String: Any] {
  var o: [String: Any] = [
    "blocks": w.blocks.map { b -> [String: Any] in
      ["iterations": b.iterations,
       "steps": b.steps.map { s -> [String: Any] in
         var x = step(s.step)
         x["purpose"] = s.purpose == .work ? "work" : "recovery"
         return x
       }]
    },
  ]
  if let wu = w.warmup { o["warmup"] = step(wu) }
  if let cd = w.cooldown { o["cooldown"] = step(cd) }
  return o
}
