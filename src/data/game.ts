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
  /** Kolik boxů má hráč na začátku. */
  traysStart: number
  /** Kolik boxů se vejde k jednomu vratnému bodu. */
  returnCapacity: number
  /** Do kolika polí od vratného bodu smí stát odkládací zóna. */
  returnRange: number
  /** Kolik prázdných boxů unese vyzvedávací zóna, než zastaví pás. */
  reclaimLimit: number
  /** Kolik boxů nosič uveze a jak dlouho je nakládá nebo skládá (s). */
  porterCarry: number
  porterSeconds: number
  /** Délka herního dne (s). Na jeho konci se platí mzdy. */
  dayLength: number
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
  traysStart: 20,
  returnCapacity: 20,
  returnRange: 6,
  reclaimLimit: 10,
  porterCarry: 5,
  porterSeconds: 1,
  dayLength: 600,
  objects,
}

export const firstContract: Contract = { airline: 'vltavia', passengers: 12 }
