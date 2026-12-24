export type Quality = 'auto' | 'full' | 'low'

export interface Settings {
  /** Hlasitosti 0–100. */
  music: number
  effects: number
  ambience: number
  muted: boolean
  quality: Quality
  /** Velikost panelů v procentech. */
  scale: number
  /** Bez ozdobných animací. */
  calm: boolean
  /** Posouvat mapu, když je kurzor u kraje. */
  edge: boolean
  /** Pozastavit, když hráč přepne jinam. */
  away: boolean
  fps: boolean
}

const KEY = 'departures-settings'
const DEFAULTS: Settings = {
  music: 45, effects: 70, ambience: 50, muted: false, quality: 'auto', scale: 100,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches, edge: false, away: false, fps: false,
}

function read(): Settings {
  const s = { ...DEFAULTS }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    // Jen známé hodnoty správného typu, soubor mohl zůstat po jiné verzi.
    for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (typeof saved[k] === typeof DEFAULTS[k]) Object.assign(s, { [k]: saved[k] })
  } catch { /* Bez úložiště platí výchozí hodnoty. */ }
  return s
}

export const settings: Settings = read()
const listeners: ((s: Settings) => void)[] = []

/** Zavolá se hned a po každé změně. */
export function onSettings(f: (s: Settings) => void): void {
  listeners.push(f)
  f(settings)
}

export function change(part: Partial<Settings>): void {
  Object.assign(settings, part)
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* Nastavení vydrží aspoň do zavření. */ }
  for (const f of listeners) f(settings)
}
