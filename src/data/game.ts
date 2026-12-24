import { upgrades, type Upgrade } from './upgrades.ts'
import { objects, type Kind, type ObjectDef } from './objects.ts'

export interface GameData {
  map: { width: number; height: number; /** Sloupec bezpečnostní stěny. */ wallX: number }
  /** Rychlost pásu a chůze v polích za sekundu. */
  beltSpeed: number
  walkSpeed: number
  /** Za jak dlouho přijdou všichni cestující jednoho letu (s). */
  arrivalWindow: number
  /** Pauza mezi odletem a ohlášením dalšího letu (s). */
  turnaround: number
  /** Jaká část cestujících musí být v čekárně, než začne nástup (0–1). */
  boardingShare: number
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
  /** Pásky pro frontu: nejvíc polí a cena jednoho (Kč). */
  laneMax: number
  lanePrice: number
  /** Peníze na začátku: základní linka a asi 20 % rezervy (Kč). */
  moneyStart: number
  /** Mzdy nikdy nestlačí zůstatek a hodnotu staveb pod tuto částku, aby šla vždy postavit základní linka. */
  worthFloor: number
  trayPrice: number
  /** Parcela je pruh podél celé strany letiště. Cena pole roste s každou koupenou parcelou. */
  land: { rows: number; cols: number; tilePrice: number; growth: number }
  /** Kolik času má cestující od příchodu, než přestane nakupovat a začne být nespokojený (s). */
  freeTime: number
  /** Kolik obchodů nejvýš navštíví. */
  shopVisits: number
  /** Kolik procent lidí v rámu pípne. */
  beepShare: number
  /** Jak dlouho zdrží rentgen nebo rám ruční prověření, když na ně není zvláštní stanoviště (s). */
  handSeconds: number
  /** 1 = všechny stavby a společnosti jdou použít hned, bez reputace. Pro testování hry. */
  unlockAll: number
  objects: Record<Kind, ObjectDef>
  upgrades: Partial<Record<Kind, Upgrade[]>>
}

export const gameData: GameData = {
  map: { width: 20, height: 14, wallX: 10 },
  beltSpeed: 1,
  walkSpeed: 2,
  arrivalWindow: 60,
  turnaround: 5,
  boardingShare: 0.6,
  traysStart: 20,
  returnCapacity: 20,
  returnRange: 6,
  reclaimLimit: 10,
  porterCarry: 5,
  porterSeconds: 1,
  dayLength: 600,
  laneMax: 40,
  lanePrice: 20,
  moneyStart: 18600,
  worthFloor: 16000,
  trayPrice: 100,
  land: { rows: 7, cols: 10, tilePrice: 60, growth: 0.15 },
  freeTime: 180,
  shopVisits: 2,
  beepShare: 8,
  handSeconds: 20,
  unlockAll: 1,
  objects,
  upgrades,
}
