# RA-40 spike: real interval step names (2026-11-28)

**Question.** For a finished Apple Watch custom workout, can we read each step's **kind** (warm-up / work / recovery / cool-down) and **goal** (4:00 time, 800 m distance) and tie it to the HealthKit workout we already import?

**Short answer: yes, through the workout's *plan*. The probe on Bar's phone confirmed the plan is there (see Probe result).** The steps themselves (`HKWorkoutActivity`) carry no kind or goal. But since iOS 17, every `HKWorkout` has a `workoutPlan` property (WorkoutKit) that returns the plan the workout was started from: warm-up, blocks of work/recovery steps with their goals, and cool-down. Our library already calls it, but only returns two fields. The one unknown is whether Apple fills this in for custom workouts **built in the Watch's own Workout app**. Apple's docs don't say. A JS-only probe on Bar's phone answers it in a few minutes (step 1 below).

## What the data contains

### 1. Steps = `HKWorkoutActivity`: timing only
- Apple: activities can "represent the active and rest periods during interval training". Properties: `uuid`, `startDate`, `endDate`, `duration`, `allStatistics`, `metadata`, `workoutConfiguration`, `workoutEvents`. No step purpose or goal. Apple documents no metadata key for it. ([HKWorkoutActivity](https://developer.apple.com/documentation/healthkit/hkworkoutactivity))
- `workoutConfiguration` only holds activity type and indoor/outdoor.
- Our library (`@kingstinct/react-native-healthkit` 16.2.0, `ios/WorkoutProxy.swift` `activities`) passes on only `startDate`, `endDate`, `uuid`, `duration`, `activityType`. It drops `metadata` and `workoutEvents`. That's why `stepSegments` in `src/healthkit/mapWorkout.ts` labels them "Step N".

### 2. The plan = `HKWorkout.workoutPlan`: kinds and goals
- `var workoutPlan: WorkoutPlan? { get async throws }`, iOS 17+ / watchOS 10+, needs `import WorkoutKit`. ([HKWorkout.workoutPlan](https://developer.apple.com/documentation/healthkit/hkworkout/workoutplan))
- `WorkoutPlan` = `id` (UUID) + `workout`, an enum: `.custom(CustomWorkout)`, `.goal`, `.pacer`, `.swimBikeRun`. ([WorkoutPlan](https://developer.apple.com/documentation/workoutkit/workoutplan), [Workout enum](https://developer.apple.com/documentation/workoutkit/workoutplan/workout-swift.enum))
- `CustomWorkout`: `displayName`, `activity`, `location`, `warmup: WorkoutStep?`, `blocks: [IntervalBlock]`, `cooldown: WorkoutStep?`. ([CustomWorkout](https://developer.apple.com/documentation/workoutkit/customworkout))
- `IntervalBlock`: `steps: [IntervalStep]` and `iterations` (how many times the block repeats). ([IntervalBlock](https://developer.apple.com/documentation/workoutkit/intervalblock))
- `IntervalStep`: `purpose` = `.work` / `.recovery`, plus a `step: WorkoutStep`. ([IntervalStep](https://developer.apple.com/documentation/workoutkit/intervalstep), [Purpose](https://developer.apple.com/documentation/workoutkit/intervalstep/purpose-swift.enum))
- `WorkoutStep`: `goal: WorkoutGoal` (ends the step), `alert` (e.g. a pace target), `displayName`. ([WorkoutStep](https://developer.apple.com/documentation/workoutkit/workoutstep))
- `WorkoutGoal`: `.open`, `.distance(Double, UnitLength)`, `.time(Double, UnitDuration)`, `.energy(…)`, `.poolSwimDistanceWithTime(…)`. ([WorkoutGoal](https://developer.apple.com/documentation/workoutkit/workoutgoal))

So the plan holds exactly what RA-42 guesses today: warm-up and cool-down as separate fields, work vs recovery, and distance vs time, plus the planned target pace (alert).

### 3. Linking plan steps to the recorded activities
The plan is read **from the workout itself**, so there's no matching to do at the workout level. Inside the workout, the plan unrolls to an ordered list: warm-up, then each block's steps × `iterations`, then cool-down. That list should line up 1:1 with the activities sorted by start time. Caveats to check on the device:
- The runner can skip a step or end early, so there may be fewer activities than plan steps. Match in order and stop at the shorter list. If the counts differ, keep the plan's step kinds but flag it.
- The time after the last step is already handled as "Open".

### 4. What the installed library already does
- `ios/WorkoutProxy.swift` → `getWorkoutPlanInternal` calls `try await workout.workoutPlan`. It returns only `{ id, activityType }`. The JS method is `WorkoutProxy.getWorkoutPlan()` (`src/specs/WorkoutProxy.nitro.ts`), and **it is already in Bar's dev build**.
- The library links WorkoutKit (`ios/WorkoutsModule.swift`, `#if canImport(WorkoutKit)`).

### 5. Unknowns
- **Does a custom workout made in Apple's Workout app (on the Watch or in the iPhone Fitness/Watch app) record a plan?** Apple doesn't say. One developer's notes (lil.tech [PR #484](https://github.com/851-labs/lil.tech/pull/484), not Apple) found that a workout with no plan **throws** WorkoutKit's private `ImportError`, not `nil`. They had no evidence either way for Workout-app plans. My expectation: yes. Since watchOS 10 the Workout app's custom workouts are WorkoutKit compositions, and the property exists so that apps can read them back. But that's not proven.
- Whether `HKWorkoutActivity.metadata` holds anything useful on real Watch data. It's not exposed by the library, so it can't be checked without native code. It's only worth a look if the plan is missing.

## Probe result (2026-11-28, Bar's iPhone, current dev build): GO

`WorkoutProxy.getWorkoutPlan()` was called on the 5 most recent runs with Watch steps. All 5 returned a plan with activity type 37 (running):

| Run | Steps | Plan id |
|---|---|---|
| 2026-11-24 | 9 | 108A9FA1… |
| 2026-11-17 | 10 | E40FB2DA… |
| 2026-11-09 | 22 | 108A9FA1… |
| 2026-11-03 | 13 | 108A9FA1… |
| 2026-09-09 | 21 | 108A9FA1… |

- Custom workouts made in Apple's Workout app **do** save their plan, and this app can read it. That closes the main unknown.
- **New questions for the module:**
  - The same plan id shows up on 4 runs with 9 to 22 steps. So the id belongs to the saved workout in the Watch's library, not to the run. Either Bar edited that workout between runs, or ended or skipped steps.
  - Does `workoutPlan` return the plan as it was **when the run happened** (a snapshot saved with the workout) or the **current** version? The module's first output will show this. For example, if the 11-09 plan unrolls to 22 steps and the 11-24 plan to 9, it's a snapshot.
  - If it turns out to be the current version, use it only when the unrolled step count matches the recorded activities, and otherwise fall back to RA-42's guessing.

## Recommendation

**Go, in two steps. The first costs nothing.**

1. **Probe (JS only, no rebuild).** On the current dev build, call `await w.getWorkoutPlan()` in a `try/catch` for Bar's last few interval runs and log the result (a temporary `console.log` in `importRuns.ts` or a dev button). This tells us which case we're in:
   - It returns `{ id, activityType }`: the plan exists, so go to step 2.
   - It throws or returns `undefined`: the Workout app doesn't store plans, so **no-go**. RA-42's pace guessing stays, and RA-41 (guess names) is the path.
2. **Read the full plan: a small local Expo module plus one new EAS dev build.** Add a `modules/workout-plan/` Expo module (Swift, about 60 lines, `expo-modules-core` is already installed). It exposes `getPlan(workoutUuid) → JSON | null`: it fetches the `HKWorkout` by UUID, awaits `workoutPlan`, and serializes the `.custom` case (warm-up, blocks × iterations with purpose and goal, cool-down, display name). Treat a thrown error as "no plan".
   - **Why not patch the library?** Its types go through Nitro's generated bridge (`nitrogen/`). Adding fields means re-running nitrogen and keeping a patch alive across library upgrades. A separate module stays out of its way.
   - **Rebuild needed:** yes, `eas build --profile development --platform ios`. It's native code. No `app.json` permission change: reading workouts is already authorised.
   - **Data:** store the unrolled steps on the run at import (`runs` gets a plan/steps column, migration plus SQLite version bump). Then `stepSegments` labels steps "Warm-up / 800 m / 90 s / Cool-down", and RA-42 `subtypes.ts` uses the plan when it exists and falls back to guessing when it doesn't. HealthKit stays read-only.

Existing runs would need a one-off re-read (the import anchor skips them). That's a small "backfill plan" pass over runs that have ≥ 2 activities.
