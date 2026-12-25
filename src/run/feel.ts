// RA-79 / RA-80: how hard a run felt (1–10, `rpe`) and its note. Pure. Check: node src/run/feel.check.ts
// Not called "effort" in the data: steps already use that word for Fast / Steady / Easy.

/** Name and description of 1 … 10. */
export const EFFORT: readonly (readonly [name: string, say: string])[] = [
  ['Very easy', 'Like a walk'],
  ['Easy', 'I could go on all day'],
  ['Easy', 'Full sentences, no trouble'],
  ['Moderate', 'Breathing a bit deeper'],
  ['Moderate', 'Short sentences only'],
  ['Fairly hard', 'Working, but in control'],
  ['Hard', 'A few words at a time'],
  ['Very hard', 'Hard to keep going'],
  ['Extremely hard', 'Almost everything I had'],
  ['All out', 'Nothing left'],
]
export const NOTE_MAX = 1000

export const validRpe = (v: number | null): boolean => v === null || (Number.isInteger(v) && v >= 1 && v <= 10)
export const effortText = (rpe: number): string => `${rpe} of 10, ${EFFORT[rpe - 1][0]}`

/** The step under a finger `y` points from the top of the control: 10 at the top, 1 at the bottom. */
export const stepAt = (y: number, height: number): number => Math.max(1, Math.min(10, Math.ceil((height - y) / height * 10)))

/** Typed text → what is stored; nothing but spaces = no note. */
export const cleanNote = (text: string): string | null => text.trim().slice(0, NOTE_MAX) || null

export interface Feel { rpe?: number | null; notes?: string | null }
/** Only the fields that differ from what the run has. */
export function feelPatch(run: Feel, rpe: number | null, text: string): Feel {
  const notes = cleanNote(text)
  return {
    ...(rpe !== (run.rpe ?? null) ? { rpe } : {}),
    ...(notes !== cleanNote(run.notes ?? '') ? { notes } : {}),
  }
}
