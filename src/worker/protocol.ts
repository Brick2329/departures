import type { Contract } from '../data/contracts.ts'
import type { GameData } from '../data/game.ts'
import type { Placement } from '../data/layouts.ts'
import type { Kind } from '../data/objects.ts'
import type { Blocker } from '../sim/sim.ts'
import type { DayRecord, Departure, Issue, News } from '../sim/state.ts'
import type { SlotInfo } from './slots.ts'
import type { BuildError, Command } from '../sim/world/build.ts'

/** Jak často chodí snímky (ms). Odpovídá jednomu tiku při rychlosti 1×. */
export const FRAME_MS = 50

export type ToWorker =
  /** Nová hra. Bez `slot` se nikam neukládá: ladicí scéna nebo provoz na pozadí menu. */
  | { type: 'start'; seed: number; data: GameData; contracts: Contract[]; layout: Placement[]; warmup: number; sandbox: boolean; slot: string | null; name: string }
  /** Načte uloženou hru z daného místa. */
  | { type: 'resume'; slot: string }
  | { type: 'save' }
  | { type: 'export' }
  /** Soubor se načte do daného místa. */
  | { type: 'import'; text: string; slot: string }
  | { type: 'slots' }
  | { type: 'erase'; slot: string }
  | { type: 'commands'; list: Command[] }
  /** 0 = pauza. */
  | { type: 'speed'; value: number }
  | { type: 'select'; id: number }
  /** Vrácený buffer k dalšímu použití. */
  | { type: 'buffer'; buffer: ArrayBuffer }

export interface MapObject {
  id: number
  kind: Kind
  x: number
  y: number
  rot: number
  flip: boolean
  tiles: number[]
  spots: number[]
  chain: number[]
  /** Fronta vyznačená páskami a pole, kudy se do ní vchází. */
  lane: number[]
  mouth: number
  /** Pole, na které se ze vstupu nebo rámu vychází. */
  exit: number
  /** Směr, kterým do pásu přijíždějí věci, -1 = nic do něj nevede. */
  feed: number
  usable: boolean
  issue: Issue
  airline: number
  level: number
  filter: number
  filterOut: number
  /** Přepážka: vede od ní pás kufrů až k nakládce její společnosti. */
  bags: boolean
  /** Gate: vede k jeho nakládce pás kufrů od přepážky téže společnosti. */
  fed: boolean
  /** Rozdělovač sám posílá podezřelé boxy na dodatečnou kontrolu. */
  screens: boolean
  /** Podoba obchodu. */
  look: number
}

/** Průběžný stav objektu pro přehled vytížení. */
export interface ObjectStatus {
  id: number
  working: number
  blocked: number
  /** Zaplnění fronty 0–1. */
  queue: number
  trays: number
  /** Kolik sekund dnes stál, protože obsluha prověřovala na místě. */
  held: number
}

export interface FlightInfo {
  id: number
  airline: number
  gate: number
  total: number
  boarded: number
  bags: number
  loaded: number
  inside: number
  outside: number
  /** Nástup začal. */
  open: boolean
}

export interface Info {
  tick: number
  departed: number
  boarded: number
  people: number
  boxes: number
  perMinute: number
  flights: FlightInfo[]
  blockers: Blocker[]
  stranded: number
  trays: { total: number; ready: number; loose: number }
  wages: { perDay: number; paid: number }
  money: number
  incomeToday: number
  salesToday: number
  /** Spokojenost posledních letů v procentech, -1 = ještě nic neodletělo. */
  mood: number
  reputation: number
  /** Stavění zdarma v ladicí scéně. */
  sandbox: boolean
  sortingUnlocked: boolean
  contracts: Contract[]
  offers: Contract[]
  /** Cena parcely vpravo, dole, vlevo a nahoře. */
  land: number[]
  /** Odlety od posledního hlášení. */
  departures: Departure[]
  /** Ukládá se tahle hra sama? */
  persist: boolean
  day: number
  /** Jaká část dne uplynula (0–1). */
  dayPart: number
  name: string
  /** Pořadí cíle, kolik z něj je splněno, a zprávy od posledního hlášení. */
  goal: { index: number; value: number }
  news: News[]
  history: DayRecord[]
  today: { boarded: number; departed: number }
  totals: { sales: number; byAirline: number[] }
  status: ObjectStatus[]
  selected: { id: number; queue: number; coming: number; busy: number; perMinute: number; boxes: number
    slots: number; wage: number; earned: number
    /** Nosič vratného bodu: co dělá a kolik boxů nese. */
    porter: { state: number; load: number } | null
    /** Kolik vrátí zbourání. */
    value: number
    level: number
    /** Další vylepšení. U pásu platí pro `count` polí naráz. */
    upgrade: { name: string; text: string; price: number; count: number } | null
  } | null
  /** Průměrná doba jednoho tiku (ms). */
  tickMs: number
}

export type FromWorker =
  | { type: 'map'; data: GameData; objects: MapObject[]; origin: { x: number; y: number } }
  | { type: 'frame'; buffer: ArrayBuffer }
  | { type: 'info'; info: Info }
  | { type: 'rejected'; error: BuildError }
  /** Začala jiná hra, kamera i panely se nastaví znovu. */
  | { type: 'started' }
  /** Uložené hry, null = volné místo. */
  | { type: 'slots'; list: (SlotInfo | null)[] }
  /** Uloženou hru nešlo načíst. */
  | { type: 'failed' }
  | { type: 'saved'; at: number }
  | { type: 'exported'; text: string }
  | { type: 'notice'; text: string; bad: boolean }
