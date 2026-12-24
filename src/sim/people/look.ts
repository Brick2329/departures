import type { World } from '../state.ts'

/** Kolik je podob cestujících. Musí odpovídat kresbám v `render/iso/people.ts`. */
export const LOOK_COUNT = 12

export function lookOf(w: World, i: number): number {
  return (w.people.f.look[i] >>> 0) % LOOK_COUNT
}
