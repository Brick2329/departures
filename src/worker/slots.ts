import type { Mode } from '../data/modes.ts'
import { modeOf } from '../data/modes.ts'
import { deserialize } from '../sim/save.ts'
import { toTicks, type World } from '../sim/state.ts'
import { readSave, writeSave } from './storage.ts'

/** Místa pro uložené hry. První se jmenuje podle dob, kdy bylo jediné. */
export const SLOTS = ['auto', 'slot2', 'slot3']

/** Co se o uložené hře ukáže v menu. */
export interface SlotInfo {
  slot: string
  name: string
  mode: Mode
  day: number
  money: number
  boarded: number
  goal: number
  /** Kdy se naposledy uložila. */
  at: number
}

export function describe(slot: string, w: World, at: number): SlotInfo {
  return {
    slot, name: w.name, mode: modeOf(w.sandbox, w.data.unlockAll), day: Math.floor(w.tick / toTicks(w.data.dayLength)) + 1,
    money: w.money, boarded: w.stats.boarded, goal: w.goal, at,
  }
}

const infoKey = (slot: string) => `info ${slot}`

export const store = (info: SlotInfo, text: string): Promise<void> => writeSave({ [info.slot]: text, [infoKey(info.slot)]: info })
export const erase = (slot: string): Promise<void> => writeSave({ [slot]: null, [infoKey(slot)]: null })

/** Obsazená místa, null = volné. Nečitelná hra se ukáže jako poškozená, aby ji hráč omylem nepřepsal. */
export async function listSlots(): Promise<(SlotInfo | null)[]> {
  return Promise.all(SLOTS.map(async (slot) => {
    const info = await readSave<SlotInfo>(infoKey(slot))
    if (info) return info
    // Hra uložená dřív, než menu existovalo.
    const text = await readSave(slot)
    if (!text) return null
    try {
      return describe(slot, deserialize(text), 0)
    } catch {
      return { slot, name: 'Poškozená hra', mode: 'career' as const, day: 0, money: 0, boarded: 0, goal: 0, at: 0 }
    }
  }))
}
