import { COLORS } from '../render/theme.ts'
import type { ObjectStatus } from '../worker/protocol.ts'

export type Load = 'idle' | 'good' | 'busy' | 'jam'

/** Zácpa = stojí a nemá kam pustit dál. Vytížený = blíží se svému maximu nebo mu roste fronta. */
export function loadOf(s: ObjectStatus): Load {
  if (s.blocked > 0.4) return 'jam'
  if (s.working > 0.85 || s.queue > 0.6) return 'busy'
  return s.working > 0.03 || s.queue > 0 ? 'good' : 'idle'
}

export function loadColor(s: ObjectStatus): number | null {
  const load = loadOf(s)
  return load === 'jam' ? COLORS.jam : load === 'busy' ? COLORS.queue : load === 'good' ? COLORS.good : null
}
