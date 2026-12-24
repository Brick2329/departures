import type { ContractKind } from './contracts.ts'

export type Logo = 'circle' | 'triangle' | 'square' | 'diamond'

export interface Airline {
  id: string
  name: string
  /** Předpona čísla letu. */
  code: string
  color: string
  logo: Logo
  /** Jaké lety provozuje. */
  kind: ContractKind
  /** Na co se zaměřuje a co to po hráči chce. */
  focus: string
  /** Od jaké reputace nabízí smlouvu. */
  reputation: number
}

/** Smyšlené letecké společnosti. Simulace je zná podle pořadí v seznamu, nové proto přidávej na konec. */
export const airlines: Airline[] = [
  { id: 'vltavia', name: 'Vltavia Air', code: 'VA', color: '#2457D6', logo: 'circle', kind: 'regional', reputation: 0,
    focus: 'Krátké regionální lety. Malá letadla, málo kufrů a klidní cestující, dobrá na začátek.' },
  { id: 'solara', name: 'Solara', code: 'SO', color: '#B85400', logo: 'triangle', kind: 'holiday', reputation: 120,
    focus: 'Dovolená u moře. Rodiny s kufry vykládají pomalu, chce to víc odkládání a boxů.' },
  { id: 'nordika', name: 'Nordika', code: 'NO', color: '#0B6E64', logo: 'square', kind: 'business', reputation: 24,
    focus: 'Služební cesty. Rychlí lidé skoro bez kufrů, kteří hodně utratí v obchodech.' },
  { id: 'kormoran', name: 'Kormorán', code: 'KO', color: '#6B2FA0', logo: 'diamond', kind: 'longhaul', reputation: 300,
    focus: 'Dálkové lety. Plná letadla, kufr má skoro každý a rentgen často hlásí podezření.' },
]
