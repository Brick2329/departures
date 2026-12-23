export type Logo = 'circle' | 'triangle' | 'square' | 'diamond'

export interface Airline {
  id: string
  name: string
  /** Předpona čísla letu. */
  code: string
  color: string
  logo: Logo
  /** Od jaké reputace nabízí kontrakty. */
  reputation: number
}

/** Smyšlené letecké společnosti. Simulace je zná podle pořadí v seznamu, nové proto přidávej na konec. */
export const airlines: Airline[] = [
  { id: 'vltavia', name: 'Vltavia Air', code: 'VA', color: '#2457D6', logo: 'circle', reputation: 0 },
  { id: 'solara', name: 'Solara', code: 'SO', color: '#B85400', logo: 'triangle', reputation: 24 },
  { id: 'nordika', name: 'Nordika', code: 'NO', color: '#0B6E64', logo: 'square', reputation: 120 },
  { id: 'kormoran', name: 'Kormorán', code: 'KO', color: '#6B2FA0', logo: 'diamond', reputation: 300 },
]
