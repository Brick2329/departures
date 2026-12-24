import { gameData, type GameData } from './game.ts'

export type Mode = 'career' | 'open' | 'free'

export interface ModeDef {
  id: Mode
  name: string
  text: string
}

/** Jak se dá hrát. */
export const modes: ModeDef[] = [
  { id: 'career', name: 'Kariéra', text: 'Začínáš s jednou společností. Stavby i kontrakty se odemykají s reputací a čtrnáct cílů tě provede až ke světovému uzlu.' },
  { id: 'open', name: 'Odemčená hra', text: 'Všechny stavby a společnosti máš od začátku, peníze ale platí.' },
  { id: 'free', name: 'Volné stavění', text: 'Všechno odemčené a zdarma. Na zkoušení nápadů a obří letiště.' },
]

/** Data nové hry v daném režimu. */
export function dataFor(mode: Mode): GameData {
  const d = JSON.parse(JSON.stringify(gameData)) as GameData
  d.unlockAll = mode === 'career' ? 0 : 1
  return d
}

export function modeOf(sandbox: boolean, unlockAll: number): Mode {
  return sandbox ? 'free' : unlockAll ? 'open' : 'career'
}

/** Návrhy jména nového letiště. */
export const AIRPORTS = ['Lipová', 'Borek', 'Vysoká', 'Olšany', 'Kamenec', 'Javorník', 'Doubrava', 'Lhota', 'Březová', 'Rokytná', 'Skalice', 'Vrbno']
