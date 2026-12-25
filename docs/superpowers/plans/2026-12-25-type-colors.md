# Run Type Colours Implementation Plan

> Built in one session, inline (superpowers:executing-plans).

**Goal:** Choose a colour for each run type (RA-65), and colour the consistency map by run type (RA-64).

**Architecture:** The colour stays in `run_types.hue`: +360 = light shade, +720 = dark. Pure logic in `src/runtypes/runTypes.ts` and `src/heatmap/heatmap.ts`; one store action, `setColor`; one new page.

**Tech Stack:** Expo 58, expo-router, Zustand, expo-sqlite. No migration, no new package, no new build.

**Spec:** `docs/superpowers/specs/2026-12-25-type-colors-design.md` (approved 2026-12-25)

## Rules

- Branch `feature/type-colors`. **Don't commit:** Bar sees the split and the messages first. No AI attribution.
- No raw hex in screens. UI text says "color"; pure files import with the `.ts` ending.

## Interfaces

```ts
// src/utils/tokens.ts
runTypeColor(hue: number): string            // 0-359 normal, 360-719 light, 720-1079 dark
runTypeInk(hue: number): string              // text on that colour
typePalette: { hue: number; name: string }[] // 28, in the order shown

// src/runtypes/runTypes.ts
inOrder<T extends { name: string }>(types: readonly T[]): T[]
usedBy<T extends { id: string; hue: number }>(types: readonly T[], id: string, hue: number): T | undefined
recolor(types: readonly { id: string; hue: number }[], id: string, hue: number): { id: string; hue: number }[]

// src/store/useRunTypeStore.ts
setColor: (typeId: string, hue: number) => void

// src/heatmap/heatmap.ts: Day gets
typeId: string | null   // type of the day's longest run
runs: number            // runs that day
```

### Task 1: Palette, order, swap

- [ ] Extend `src/utils/tokens.check.ts`: the seven old hues keep their exact hex; 28 different colours; ink at least 4.5:1; apart from `inkQuaternary` and `fill`. Create `src/runtypes/runTypes.check.ts`: free colour = one change, used = swap, own = none, unknown type = none, order without hue. Run both: they fail.
- [ ] Write `runTypeColor`, `runTypeInk`, `typePalette`, `src/runtypes/runTypes.ts`. Both checks pass.
- [ ] `src/share/scene.check.ts`: use `typePalette` in the "progress can be seen" line.
- [ ] `loadRunTypes()` without `ORDER BY hue`; the store sorts with `inOrder()`; add `setColor`.

### Task 2: Run types page

- [ ] `app/run-types.tsx` (rows that open, 7 × 4 colours, alert before a swap), its `Stack.Screen` with `largeHeader`, the row in More → Training. `Row` in `ui.tsx` gets `expanded` for VoiceOver.

### Task 3: Consistency map

- [ ] Add to `src/heatmap/heatmap.check.ts`: longest run wins, untyped run, count of runs, empty day. It fails; extend `heat()`; it passes.
- [ ] `src/components/Heatmap.tsx`: switch Distance | Run type, colours, legend, the picked day's text.

### Task 4: Check and hand over

- [ ] `npx tsc --noEmit`, every `*.check.ts`, `npx expo export --platform ios` into a temporary folder.
- [ ] Independent review; fix what it finds.
- [ ] `FRONTEND_SPEC.md`, `architecture.md`, `CLAUDE.md`, `docs/HANDOFF.md`.
- [ ] Show Bar the commits. After his OK: commit, then `eas update --branch preview --environment preview`.

**Phone test (Bar):** spec §5.
