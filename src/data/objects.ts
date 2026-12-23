/** Vlastnosti objektů. Rozměry v polích, časy v sekundách simulace při rychlosti 1×. */
export type Kind =
  | 'entrance' | 'counter' | 'deposit' | 'belt' | 'xray' | 'frame'
  | 'reclaim' | 'gate' | 'merger' | 'splitter' | 'crossing' | 'returns'

export interface ObjectDef {
  /** Délka ve směru objektu (u pásových objektů ve směru pásu). */
  length: number
  /** Šířka kolmo na směr. */
  width: number
  /** Kde smí stát. `wall` = průchod, prostřední pole leží ve stěně. */
  zone: 'public' | 'secure' | 'any' | 'wall'
  /** Doba obsluhy jednoho cestujícího nebo kusu. */
  seconds: number
  /** Kolik cestujících se obsluhuje najednou. */
  slots: number
  /** Nejvyšší délka fronty. Skutečná závisí i na volném místě. */
  queue: number
  /** Kolik zaměstnanců objekt potřebuje. Vznikají s ním a nepřesouvají se. */
  staff: number
  /** Mzda jednoho zaměstnance za herní den (Kč). */
  wage: number
}

export const objects: Record<Kind, ObjectDef> = {
  // U vstupu `queue` znamená, kolik lidí smí stát uvnitř bez cíle. Ostatní čekají venku.
  entrance: { length: 1, width: 1, zone: 'public', seconds: 0, slots: 0, queue: 4, staff: 0, wage: 0 },
  counter: { length: 2, width: 1, zone: 'public', seconds: 8, slots: 1, queue: 8, staff: 1, wage: 900 },
  deposit: { length: 2, width: 1, zone: 'public', seconds: 10, slots: 2, queue: 8, staff: 0, wage: 0 },
  belt: { length: 1, width: 1, zone: 'any', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0 },
  xray: { length: 3, width: 1, zone: 'wall', seconds: 6, slots: 0, queue: 0, staff: 1, wage: 1100 },
  frame: { length: 1, width: 1, zone: 'wall', seconds: 2, slots: 1, queue: 8, staff: 1, wage: 1000 },
  reclaim: { length: 2, width: 1, zone: 'secure', seconds: 8, slots: 2, queue: 8, staff: 0, wage: 0 },
  // U gatu je `seconds` nástup jednoho cestujícího. Čekajících není omezený počet.
  gate: { length: 4, width: 3, zone: 'secure', seconds: 1, slots: 0, queue: 0, staff: 1, wage: 900 },
  merger: { length: 1, width: 1, zone: 'any', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0 },
  splitter: { length: 1, width: 1, zone: 'any', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0 },
  crossing: { length: 1, width: 1, zone: 'any', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0 },
  // Zásoba boxů u odkládání. Zaměstnanec je nosič, který je vozí zpátky z vyzvednutí.
  returns: { length: 1, width: 1, zone: 'public', seconds: 0, slots: 0, queue: 0, staff: 1, wage: 700 },
}
