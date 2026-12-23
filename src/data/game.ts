import { objects, type Kind, type ObjectDef } from './objects.ts'

export interface Contract {
  airline: string
  /** Cestujících na jeden let. */
  passengers: number
}

export interface GameData {
  map: { width: number; height: number; /** Sloupec bezpečnostní stěny. */ wallX: number }
  /** Rychlost pásu a chůze v polích za sekundu. */
  beltSpeed: number
  walkSpeed: number
  /** Za jak dlouho přijdou všichni cestující jednoho letu (s). */
  arrivalWindow: number
  /** Pauza mezi odletem a ohlášením dalšího letu (s). */
  turnaround: number
  /** Kolik boxů potřebuje jeden cestující. */
  boxesMin: number
  boxesMax: number
  objects: Record<Kind, ObjectDef>
}

export const gameData: GameData = {
  map: { width: 20, height: 14, wallX: 10 },
  beltSpeed: 1,
  walkSpeed: 2,
  arrivalWindow: 60,
  turnaround: 5,
  boxesMin: 1,
  boxesMax: 3,
  objects,
}

export const firstContract: Contract = { airline: 'vltavia', passengers: 12 }
