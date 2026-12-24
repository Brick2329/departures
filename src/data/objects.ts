/** Vlastnosti objektů. Rozměry v polích, časy v sekundách simulace při rychlosti 1×. */
export type Kind =
  | 'entrance' | 'counter' | 'deposit' | 'belt' | 'xray' | 'frame'
  | 'reclaim' | 'gate' | 'merger' | 'splitter' | 'crossing' | 'returns' | 'tunnel' | 'loader' | 'underpass'
  | 'shop' | 'check' | 'search' | 'chute'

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
  /** Pořizovací cena (Kč). Bourání ji vrátí celou. */
  price: number
  /** Odemkne se, až hráč přijme kontrakt druhé společnosti. */
  locked?: boolean
  /** Odemkne se s touhle reputací. */
  reputation?: number
  /** Stojí na kraji letiště od začátku a posouvá se s ním. Hráč ho nestaví ani nebourá. */
  fixed?: boolean
}

export const objects: Record<Kind, ObjectDef> = {
  // U vstupu `queue` znamená, kolik lidí smí stát uvnitř bez cíle. Ostatní čekají venku.
  entrance: { length: 1, width: 1, zone: 'public', seconds: 0, slots: 0, queue: 4, staff: 0, wage: 0, price: 0, fixed: true },
  // Vzadu pás, před ním pracovník s pultem a vedle něj váha, ze které kufr sjede na pás.
  counter: { length: 2, width: 2, zone: 'public', seconds: 8, slots: 1, queue: 8, staff: 1, wage: 900, price: 1500 },
  deposit: { length: 2, width: 1, zone: 'public', seconds: 10, slots: 2, queue: 8, staff: 0, wage: 0, price: 1000 },
  belt: { length: 1, width: 1, zone: 'any', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0, price: 50 },
  // Druhá řada je pracoviště obsluhy.
  xray: { length: 3, width: 2, zone: 'wall', seconds: 6, slots: 0, queue: 0, staff: 1, wage: 1100, price: 5000 },
  // Druhé pole patří pracovníkovi s ručním detektorem.
  // Čas zahrnuje příchod do rámu, zastavení s rozpaženýma rukama a odchod.
  frame: { length: 1, width: 2, zone: 'wall', seconds: 3.5, slots: 1, queue: 8, staff: 1, wage: 1000, price: 3000 },
  reclaim: { length: 2, width: 1, zone: 'secure', seconds: 8, slots: 2, queue: 8, staff: 0, wage: 0, price: 1000 },
  // U gatu je `seconds` nástup jednoho cestujícího. Čekajících není omezený počet. Mzda běží, až když patří společnosti.
  gate: { length: 3, width: 4, zone: 'secure', seconds: 1, slots: 0, queue: 0, staff: 1, wage: 900, price: 0, fixed: true },
  merger: { length: 1, width: 1, zone: 'any', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0, price: 300, locked: true },
  splitter: { length: 1, width: 1, zone: 'any', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0, price: 400, locked: true },
  crossing: { length: 1, width: 1, zone: 'any', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0, price: 200, locked: true },
  // Zásoba boxů u odkládání. Zaměstnanec je nosič, který je vozí zpátky z vyzvednutí.
  returns: { length: 1, width: 1, zone: 'public', seconds: 0, slots: 0, queue: 0, staff: 1, wage: 700, price: 600 },
  // Průchod ve stěně pro odbavené kufry. První pole je venku, druhé ve stěně.
  tunnel: { length: 2, width: 1, zone: 'wall', seconds: 4, slots: 0, queue: 0, staff: 0, wage: 0, price: 2500 },
  // Nákladový otvor ve vnější stěně. Patří ke gatu, vedle kterého je.
  loader: { length: 1, width: 1, zone: 'secure', seconds: 3, slots: 0, queue: 0, staff: 1, wage: 800, price: 0, fixed: true },
  // Pás vede pod podlahou, lidé přes něj přejdou.
  underpass: { length: 1, width: 1, zone: 'any', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0, price: 250 },
  // Prodává těm, komu po kontrole zbyl volný čas.
  shop: { length: 2, width: 2, zone: 'secure', seconds: 15, slots: 2, queue: 4, staff: 1, wage: 900, price: 2500, reputation: 12 },
  // Dodatečná kontrola: věci projíždějí po pásu, podezřelá se zastaví u pracovníka ve druhé řadě.
  check: { length: 2, width: 2, zone: 'secure', seconds: 15, slots: 0, queue: 0, staff: 1, wage: 900, price: 2500, reputation: 36 },
  // Ruční prohlídka toho, na koho rám pípl.
  search: { length: 1, width: 1, zone: 'secure', seconds: 12, slots: 1, queue: 4, staff: 1, wage: 800, price: 1800, reputation: 24 },
  // Průchod ve stěně pro prázdné boxy, vede zpátky do veřejné části. První pole je za stěnou, druhé v ní.
  chute: { length: 2, width: 1, zone: 'wall', seconds: 0, slots: 0, queue: 0, staff: 0, wage: 0, price: 2500, reputation: 96 },
}
