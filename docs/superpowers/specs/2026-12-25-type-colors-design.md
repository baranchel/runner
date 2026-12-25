# Run type colours (RA-65) and consistency by run type (RA-64)

Status: approved by Bar (2026-12-25). Branch `feature/type-colors`. A mockup was shown in the session (with 14 colours; Bar then asked for more, such as yellow).

## Goal

The user chooses the colour of each run type, and can colour the consistency map by run type to see how their training is mixed.

JS only: no migration, no new package, no new build. It goes out with `eas update` to build 1.6.0.

## Not in this version

- Adding, renaming or deleting run types.
- A free colour wheel. A fixed palette keeps the colours apart and the numbers on them readable.
- Remembering the map's switch. It opens on Distance.

## 1. The palette

28 colours, four rows of seven. The first two rows are today's brightness and include the seven colours in use now.

| Row | Lightness, chroma | Hues |
|---|---|---|
| Normal | 0.66, 0.17 | 20, 45, 70, 95, 120, 145, 170 |
| Normal | 0.66, 0.17 | 195, 220, 245, 270, 295, 320, 350 |
| Light | 0.83, 0.16 | 20 pink, 60 light orange, 95 yellow, 125 lime, 165 mint, 230 sky, 310 lilac |
| Dark | 0.43, 0.12 | 20 dark red, 55 brown, 110 olive, 150 forest, 215 petrol, 265 navy, 320 plum |

**Measured:** black day numbers are at least 4.9:1 on normal and light; white ones at least 7.3:1 on dark. Every colour is clearly apart from the grey of runs without a type and from empty days. The closest pair is hue 45 and 70, two oranges.

**Stored in the number that exists.** `run_types.hue` is a whole number, and hues repeat every 360. So `hue` = normal, `hue + 360` = light, `hue + 720` = dark (yellow = 455). `runTypeColor()` reads the shade from it. An app version without this change shows the same hue at normal brightness, so nothing breaks on a friend's phone that hasn't updated.

## 2. Run types page

- More → Training → **Run types**, below Heart-rate zones. Page `app/run-types.tsx`, native header, large title.
- One `Group` with a row per type: dot, name, chevron. A tap opens the 28 colours under the row; another tap closes it. One row is open at a time.
- The type's own colour has a ring. A colour another type uses shows the first two letters of that type.
- **A free colour** is set at once. No Save button.
- **A used colour** asks first (native alert): "Swap colors?" / "Hills uses this color. Easy gets it, and Hills gets Easy's color." / Cancel, Swap. Swap changes both; Cancel changes nothing.
- VoiceOver: each colour has a name ("Yellow", "Dark red") and says "selected" or "used by Hills". Touch targets are at least 40 pt.
- No vibration (the list of places in `FRONTEND_SPEC.md` stays as it is).

**Where it shows:** everywhere the type's colour is used today, because all of it goes through `runTypeColor()`: run cards, run screen, tables, maps, sharing, shoes, recap. Friends (if the user shares the run type) and coaches get it when their app next loads the runs. It syncs to the user's other devices like any other change, also after being offline.

**Known limit:** two devices changed offline can end with the same colour on two types. The page then shows it, and choosing a free colour fixes it (a swap would pass the double colour on).

**Order of types:** lists are sorted by hue today, so a new colour would move a type. New order: Race, Tempo, Hills, Easy, Long, Fartlek, Interval (today's order), any other type after them by name.

## 3. Consistency map

- A second switch, **Distance | Run type**, above Month / 20 weeks / Year. Distance looks and works as today.
- **Run type:** a day takes the colour of its longest run. A run without a type gives `palette.inkQuaternary`, the grey used for it elsewhere; an empty day keeps `palette.fill`.
- Month view: the day number is black on normal and light colours, white on dark ones (`runTypeInk()`).
- **Legend:** below the "Tap a day" line, only the types in the period shown, in the order of section 2, "Unclassified" last. It wraps to more lines. It stays visible when a day is picked.
- **Picked day:** "Long · 21.1 km"; with more runs that day "Long + 1 more · 26.1 km". The distance is the day's total, as today. So the type can be read without telling colours apart.
- The three numbers below the map don't change.

## 4. Code

- `src/utils/tokens.ts`: `runTypeColor(hue)` with the three shades, `runTypeInk(hue)`, and `typePalette` (hue + name, 28 entries).
- `src/runtypes/runTypes.ts` (pure): `inOrder()`, and `recolor(types, id, hue)` → the changes to write (one, or two for a swap).
- `useRunTypeStore`: `load()` sorts with `inOrder()`; `setColor(id, hue)` writes the changes with `writeChange('run_types', 'update', …)`, then `load()` and `syncNow()`, like `setDefaultShoe`.
- `src/heatmap/heatmap.ts`: `Day` gets `typeId` (of its longest run) and `runs` (how many). It stays pure and knows no colours.
- `src/components/Heatmap.tsx`: the switch, colours, legend and the picked day's text.
- `app/run-types.tsx`, its header in `app/_layout.tsx`, one row in More.

## 5. Testing

- `src/utils/tokens.check.ts`: 28 different colours; the seven old hues give exactly the colours they give now; number contrast at least 4.5:1 on each; each apart from both greys.
- `src/runtypes/runTypes.check.ts`: free colour = one change; used colour = a swap; own colour = none; the order doesn't depend on hue.
- `src/heatmap/heatmap.check.ts`: longest run wins, untyped run, several runs, a day without a run.
- `src/share/scene.check.ts`: its "progress can be seen" check covers all 28.
- `npx tsc --noEmit`, all self-checks, the iOS bundle.
- **On the phone:** set yellow; swap and cancel; change a colour offline, then sync; the map in all three views; the lightest and darkest route on the street map, satellite and Share; a friend's and a coach's view; VoiceOver.

## 6. Docs

`FRONTEND_SPEC.md` (run type colours, consistency map, More), `architecture.md` (run types, heatmap), `CLAUDE.md` (run type colours), `docs/HANDOFF.md`.
