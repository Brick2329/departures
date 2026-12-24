import type { Kind } from './objects.ts'

/** Jedno vylepšení. Hodnoty platí celkem po jeho koupi, ne navíc k předchozímu. */
export interface Upgrade {
  name: string
  /** Co se změní, pro hráče. */
  text: string
  /** Cena (Kč). Bourání ji vrátí celou. */
  price: number
  /** Násobek doby obsluhy nebo průjezdu. */
  time?: number
  /** Násobek pravděpodobnosti poplachu nebo pípnutí. */
  alarm?: number
  /** Lidé přistupují i z druhé strany. */
  bothSides?: boolean
  /** Násobek kapacity: boxů u vratného bodu, cestujících v letadle. */
  capacity?: number
  /** Násobek útraty v obchodě. */
  spend?: number
  /** Kolik zaměstnanců objekt nově potřebuje. */
  staff?: number
}

const faster = (price: number): Upgrade => ({ name: 'Rychlejší pás', text: 'Celý úsek jede o polovinu rychleji.', price, time: 0.667 })

/** Vylepšení podle druhu objektu, kupují se po sobě. U pásů platí pro celý souvislý úsek a cena je za pole. */
export const upgrades: Partial<Record<Kind, Upgrade[]>> = {
  counter: [
    { name: 'Rychlejší odbavení', text: 'Odbavení trvá o čtvrtinu kratší dobu.', price: 1200, time: 0.75 },
    { name: 'Samoobsluha', text: 'Cestující se odbaví sám. Bez zaměstnance a ještě rychleji.', price: 3500, time: 0.6, staff: 0 },
  ],
  deposit: [{ name: 'Přístup z obou stran', text: 'Vykládat jde i z druhé strany, místa jsou až čtyři.', price: 1500, bothSides: true }],
  reclaim: [{ name: 'Přístup z obou stran', text: 'Balit jde i z druhé strany, místa jsou až čtyři.', price: 1500, bothSides: true }],
  belt: [faster(40)],
  merger: [faster(40)],
  splitter: [faster(40)],
  crossing: [faster(40)],
  underpass: [faster(40)],
  chute: [faster(40)],
  xray: [
    { name: 'Lepší snímky', text: 'Kontrola kusu je o čtvrtinu kratší a falešných poplachů je o třetinu méně.', price: 3000, time: 0.75, alarm: 0.67 },
    { name: 'Automatické vyhodnocení', text: 'Kontrola trvá polovinu času a falešných poplachů je třetina.', price: 6000, time: 0.5, alarm: 0.33 },
  ],
  frame: [
    { name: 'Jemnější nastavení', text: 'Rám pípá o polovinu méně.', price: 2000, alarm: 0.5 },
    { name: 'Skener těla', text: 'Rám pípá výjimečně a průchod je kratší.', price: 5000, alarm: 0.2, time: 0.8 },
  ],
  check: [
    { name: 'Stěrový test', text: 'Kontrola zavazadla je o třetinu kratší.', price: 1500, time: 0.667 },
    { name: 'Druhá obrazovka', text: 'Kontrola zavazadla trvá polovinu času.', price: 3000, time: 0.5 },
  ],
  search: [{ name: 'Ruční detektor', text: 'Prohlídka je o třetinu kratší.', price: 1500, time: 0.667 }],
  returns: [
    { name: 'Vyšší stojan', text: 'Vejde se sem 30 boxů.', price: 600, capacity: 1.5 },
    { name: 'Dvojitý stojan', text: 'Vejde se sem 40 boxů.', price: 1000, capacity: 2 },
  ],
  gate: [
    { name: 'Větší letadlo', text: 'Další lety odvezou o čtvrtinu víc lidí.', price: 4000, capacity: 1.25 },
    { name: 'Velké letadlo', text: 'Další lety odvezou o polovinu víc lidí.', price: 9000, capacity: 1.5 },
  ],
  shop: [
    { name: 'Lepší sortiment', text: 'Lidé utratí o třetinu víc.', price: 2000, spend: 1.33 },
    { name: 'Značkové zboží', text: 'Lidé utratí o dvě třetiny víc.', price: 4000, spend: 1.67 },
  ],
  tunnel: [{ name: 'Rychlejší kontrola', text: 'Kontrola kufru je o třetinu kratší.', price: 1500, time: 0.667 }],
  loader: [{ name: 'Rychlejší nakládka', text: 'Naložení kufru je o třetinu kratší.', price: 1500, time: 0.667 }],
}
