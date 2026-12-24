import { airlines } from '../data/airlines.ts'
import type { Contract } from '../data/contracts.ts'
import type { GameData } from '../data/game.ts'
import type { Kind } from '../data/objects.ts'
import { makeFields, Pool, type Fields } from './pool.ts'
import { Rng } from './rng.ts'

export const TICKS_PER_SECOND = 20

/** Co má cestující ještě před sebou. */
export const Stage = { COUNTER: 0, DEPOSIT: 1, FRAME: 2, RECLAIM: 3, GATE: 4, SHOP: 5, SEARCH: 6 } as const

/** Co cestující právě dělá. */
export const State = {
  /** Vybírá další stanici. Dokud nemá kam jít, drží místo v té předchozí. */
  CHOOSE: 0,
  WALK: 1,
  QUEUE: 2,
  TO_SLOT: 3,
  SERVE: 4,
  /** Věci vyložené, čeká, až je pás odebere. */
  UNLOAD: 5,
  RECLAIM_WALK: 6,
  RECLAIM_WAIT: 7,
  PACK: 8,
  GATE_WALK: 9,
  GATE_WAIT: 10,
  /** Stojí u odkládání a čeká na prázdné boxy. */
  WAIT_TRAYS: 11,
  /** Jde z místa v čekárně do nástupních dveří. */
  BOARD: 12,
} as const

/** Proč cestující nemůže dál. Fronta problém není. */
export const Problem = { NONE: 0, NO_STATION: 1, NO_PATH: 2, NO_BELT: 3, NO_RETURNS: 4, NO_TRAYS: 5, NO_BAG_ROUTE: 6 } as const

/** Kde je box. */
export const Loc = {
  /** `ref` = buňka pásu. */
  BELT: 0,
  /** Vyložený ve stanici, čeká na pás. `ref` = objekt. */
  PENDING: 1,
  /** Ve vyzvedávací zóně. `ref` = objekt. */
  ZONE: 2,
  CARRIED: 3,
  /** Po bourání, dokud není kam ho vrátit. `ref` = pole mapy. */
  STRAY: 4,
} as const

export const MAX_BOXES = 3

/** Co jede po pásu. */
export const Item = {
  TRAY: 0,
  BAG: 1,
  /** Jen v maskách: box, který rentgen označil za podezřelý. */
  ALERT: 2,
  /** Prázdný box na cestě zpátky k vratnému bodu. */
  EMPTY: 3,
} as const

/** Druh a společnost jako jeden bit, aby šel cíl pásu ověřit maskou. */
export function itemBit(kind: number, airline: number): number {
  return 1 << (kind * 8 + airline)
}
export const TRAY_MASK = 0xff
export const BAG_MASK = 0xff00
export const ALERT_MASK = 0xff0000
export const EMPTY_BIT = 1 << 24
/** Filtr rozdělovače, který vybírá podezřelé boxy místo společnosti. */
export const FILTER_ALERT = 8
/** Podezřelý box: čeká na dodatečnou kontrolu, nebo ho otevírá obsluha rentgenu na místě. */
export const Alert = { NONE: 0, WAITS: 1, OPENED: 2 } as const

const PERSON_KEYS = [
  'stage', 'state', 'tile', 'to', 'prog', 'dur', 'station', 'slot', 'timer', 'chain',
  'flight', 'boxes', 'box0', 'box1', 'box2', 'problem', 'look', 'trays',
  'airline', 'bag',
  'wait', 'want', 'wantAt', 'side', 'ghost', 'goal', 'via',
  'born', 'shops', 'lastShop', 'beep', 'late',
] as const
const BOX_KEYS = ['owner', 'loc', 'ref', 'screened', 'last', 'kind', 'airline', 'flight', 'shape', 'alert'] as const
export const CELL_KEYS = [
  'obj', 'tile', 'dir', 'from', 'item', 'prog', 'slow', 'split', 'next',
  'in0', 'in1', 'in2', 'out0', 'out1', 'out2',
  'out', 'group', 'lockOwner', 'lockSrc', 'rr', 'reach', 'takes', 'bend', 'dur', 'screen',
] as const

export type PersonKey = (typeof PERSON_KEYS)[number]
export type BoxKey = (typeof BOX_KEYS)[number]
export type CellKey = (typeof CELL_KEYS)[number]

export const PorterState = { IDLE: 0, FETCH: 1, BACK: 2 } as const

/** Nosič boxů. Patří k vratnému bodu a jako jediný prochází rámem oběma směry. */
export interface Porter {
  tile: number
  to: number
  prog: number
  dur: number
  state: number
  target: number
  load: number
  timer: number
  /** Zbytek cesty, od konce. Naplánuje se při vykročení podle toho, kde zrovna stojí lidé. */
  path: number[]
  /** Už kvůli někomu v cestě jednou přeplánoval. */
  detour: number
}

/** Proč objekt nefunguje. */
export type Issue = 'space' | 'belt' | 'returns' | 'deposit' | 'feed' | null

export interface GameObject {
  id: number
  kind: Kind
  x: number
  y: number
  /** Směr: 0 východ, 1 jih, 2 západ, 3 sever. */
  rot: number
  /** Lidé přistupují z levé strany směru místo pravé. */
  flip: boolean
  /** Kolik vylepšení má. */
  level: number
  /** Podoba obchodu. */
  look: number
  /** Gate a nakládka: vede sem pás kufrů od přepážky téhle společnosti. */
  fed: boolean
  /** Jak dlouho dnes rentgen nebo rám stál, protože obsluha prověřovala na místě (tiky). */
  held: number
  /** Tržba obchodu celkem (Kč). */
  earned: number
  /** Společnost přepážky, gatu a nakládky, jinak -1. */
  airline: number
  /** Rozdělovač: společnost (nebo `FILTER_ALERT`), kterou posílá do větve `filterOut` (0 rovně, 1 vpravo, 2 vlevo). -1 = bez filtru. */
  filter: number
  filterOut: number
  /** Pole po řadách ve směru pásu, první řadou vede pás. */
  tiles: number[]
  /** Kolik polí má jedna řada. */
  length: number
  /** Pole, na kterých stojí obsluhovaní. */
  spots: number[]
  /** Pole fronty od hlavy ke konci. */
  chain: number[]
  /** Fronta vyznačená páskami, od stanice ke konci. Prázdná = tvar si zvolí hra. */
  lane: number[]
  /** Pole za rámem nebo před vstupem, jinak -1. */
  exit: number
  usable: boolean
  issue: Issue
  /** První buňka pásu nebo -1. */
  cell: number
  /** Kdo je u obsluhy, -1 = volno. */
  slots: number[]
  queue: number[]
  /** Kolik lidí sem jde (u vstupu: kolik jich čeká uvnitř bez cíle). */
  inbound: number
  /** Boxy čekající na pás. */
  pending: number[]
  /** Kompletní cestující bez místa k balení mají přednost. */
  wantSlot: number
  timer: number
  flight: number
  /** Tiky, kdy objekt někoho nebo něco odbavil, za poslední minutu. */
  log: number[]
  /** Boxy připravené u vratného bodu, u vyzvednutí prázdné boxy k odvozu. */
  trays: number
  porter: Porter | null
  /** Jakou část času objekt pracuje a jakou stojí, protože nemá kam pustit dál (0–1). */
  working: number
  blocked: number
  /** Vzdálenosti ke vstupním místům fronty: od čela, od půlky a od konce. */
  fields: (Int32Array | null)[]
  fieldVersions: number[]
  /** Totéž pro zaměstnance, ti smějí i rámem. */
  staffField: Int32Array | null
  staffFieldVersion: number
}

export interface Flight {
  id: number
  contract: number
  airline: number
  reward: number
  bagShare: number
  boxesMin: number
  boxesMax: number
  alarm: number
  unload: number
  shoppers: number
  spend: number
  /** Kolik nastoupilo spokojených, tedy těch, kdo byli u gatu včas. */
  happy: number
  total: number
  spawned: number
  boarded: number
  /** Odbavené kufry cestujících a z nich ty už naložené. */
  bags: number
  loaded: number
  startTick: number
  gate: number
  /** Nástup začal. */
  open: boolean
}

export interface Departure {
  airline: number
  flight: number
  reward: number
  /** Kolik procent lidí odletělo spokojených. */
  happy: number
}

/** Souhrn jednoho herního dne. */
export interface DayRecord {
  day: number
  boarded: number
  departed: number
  income: number
  sales: number
  wages: number
  /** Spokojenost na konci dne v procentech, -1 = ještě nic neodletělo. */
  mood: number
}

/** Co se stalo od posledního hlášení hráči. */
export type News = { type: 'goal'; index: number } | { type: 'day'; record: DayRecord }

/** Kolik posledních dní si hra pamatuje. */
export const HISTORY = 60

const perAirline = (): number[] => airlines.map(() => 0)

export class World {
  readonly data: GameData
  /** Stavění zdarma a vše odemčené. Pro testy a ladicí scény. */
  readonly sandbox: boolean
  readonly rng: Rng
  width: number
  height: number
  wallX: number
  /** O kolik polí se mapa rozšířila doleva a nahoru. */
  originX = 0
  originY = 0
  parcels = 0
  contracts: Contract[]
  offers: Contract[] = []
  nextContractId = 1
  money: number
  reputation = 0
  /** Odměny za lety od začátku herního dne. */
  incomeToday = 0
  /** Z toho tržby obchodů. */
  salesToday = 0
  /** Spokojenost posledních letů v procentech, -1 = ještě nic neodletělo. */
  mood = -1
  /** Spojky, rozdělovače a křížení. */
  sortingUnlocked: boolean
  /** Odlety od posledního vyzvednutí, pro hlášení hráči. Neukládají se. */
  departures: Departure[] = []
  tick = 0
  /** Jméno letiště. */
  name = 'Departures'
  /** Pořadí cíle, na kterém hráč pracuje. */
  goal = 0
  /** Provoz od začátku herního dne a dny předtím. */
  today = { boarded: 0, departed: 0, byAirline: perAirline() }
  history: DayRecord[] = []
  /** Zprávy pro hráče od posledního vyzvednutí. Neukládají se. */
  news: News[] = []
  /** Staví se víc objektů naráz, viz `rebuild`. */
  building = false
  /** Zvýší se s každou změnou mapy, zneplatní flow fieldy. */
  version = 1

  objects = new Map<number, GameObject>()
  byKind = new Map<Kind, GameObject[]>()
  nextObjectId = 1
  /** Id objektu na poli, 0 = volno. */
  objectAt = new Int32Array(0)
  walkable = new Uint8Array(0)
  staffWalkable = new Uint8Array(0)
  /** Která fronta zabírá pole a kolikáté místo to je. */
  chainOwner = new Int32Array(0)
  chainPos = new Int32Array(0)

  /** Pole, kudy se má chodit jen v nouzi: místa obsluhy, výstupy a stanoviště nosičů. */
  reserved = new Uint8Array(0)
  /** Která fronta s páskami na poli leží. Procházet se tudy nedá, jen čekat. */
  laneAt = new Int32Array(0)
  /** Kdo na poli stojí nebo na něj vchází (číslo + 1). Každé pole pojme jednoho člověka. */
  occupant = new Int32Array(0)
  /** Kdo si pole vybral, aby na něm počkal na své věci (číslo + 1). */
  claims = new Int32Array(0)

  people = new Pool<PersonKey>(PERSON_KEYS)
  boxes = new Pool<BoxKey>(BOX_KEYS)
  strays = 0
  /** Všechny boxy, které hráč má, a z nich ty ve skladu mimo mapu. */
  traysTotal: number
  traysLoose: number
  /** Mzdy: denní součet, nezaplacená část (Kč × tik) a zaplaceno celkem. */
  wagesPerDay = 0
  wagesDue = 0
  wagesPaid = 0

  cells: Fields<CellKey> = makeFields(CELL_KEYS, 0)
  cellCount = 0
  /** Pořadí zpracování od konce pásů k začátku. */
  cellOrder: number[] = []

  flights = new Map<number, Flight>()
  nextFlightId = 1
  nextEntrance = 0
  stats = {
    spawned: 0, boarded: 0, departed: 0,
    /** Tržby obchodů a boxy, které se vrátily po pásu, za celou hru. */
    sales: 0, looped: 0,
    /** Odlety podle společností. */
    byAirline: perAirline(),
  }
  /** Tiky nástupů za poslední minutu. */
  log: number[] = []

  constructor(data: GameData, contracts: Contract[], seed: number, sandbox = true) {
    this.data = data
    this.sandbox = sandbox
    this.sortingUnlocked = sandbox
    this.money = data.moneyStart
    this.contracts = contracts.map((c) => ({ ...c, id: this.nextContractId++ }))
    this.rng = new Rng(seed)
    this.width = data.map.width
    this.height = data.map.height
    this.wallX = data.map.wallX
    this.traysTotal = data.traysStart
    this.traysLoose = data.traysStart
    this.resizeMaps()
  }

  /** Založí pole velikosti mapy a zapíše do nich objekty a fronty. */
  resizeMaps(): void {
    const n = this.width * this.height
    this.objectAt = new Int32Array(n)
    this.walkable = new Uint8Array(n)
    this.chainOwner = new Int32Array(n)
    this.chainPos = new Int32Array(n)
    this.reserved = new Uint8Array(n)
    this.occupant = new Int32Array(n)
    this.claims = new Int32Array(n)
    this.laneAt = new Int32Array(n)
    this.staffWalkable = new Uint8Array(n)
    for (const o of this.objects.values()) {
      for (const t of o.tiles) this.objectAt[t] = o.id
      this.reserve(o)
      o.chain.forEach((t, k) => { this.chainOwner[t] = o.id; this.chainPos[t] = k })
    }
    this.openTiles()
  }

  /** Spočítá, kudy se dá chodit. */
  openTiles(): void {
    this.laneAt.fill(0)
    for (let t = 0; t < this.walkable.length; t++) this.walkable[t] = this.objectAt[t] === 0 && t % this.width !== this.wallX ? 1 : 0
    for (const o of this.objects.values()) {
      if (o.kind === 'underpass') this.walkable[o.tiles[0]] = 1
      // Do obchodu se chodí dovnitř, jen zadní řadu zabírají regály.
      if (o.kind === 'shop') for (const t of o.tiles.slice(this.data.objects.shop.length)) this.walkable[t] = 1
      for (const t of o.lane) { this.laneAt[t] = o.id; this.walkable[t] = 0 }
    }
    this.staffWalkable.set(this.walkable)
    for (const o of this.objects.values()) if (o.kind === 'frame') this.staffWalkable[o.tiles[0]] = 1
  }

  reserve(o: GameObject): void {
    if (o.exit >= 0) this.reserved[o.exit] = 1
    if (o.kind === 'returns') { if (o.spots.length > 0) this.reserved[o.spots[0]] = 1 }
    else for (const t of o.spots) this.reserved[t] = 1
  }

  ofKind(kind: Kind): GameObject[] {
    return this.byKind.get(kind) ?? []
  }
}

export function toTicks(seconds: number): number {
  return Math.max(1, Math.round(seconds * TICKS_PER_SECOND))
}

/** Zapíše odbavení a zahodí záznamy starší než minuta. */
export function record(log: number[], tick: number): void {
  log.push(tick)
  while (log[0] <= tick - 60 * TICKS_PER_SECOND) log.shift()
}

/** Počet odbavení za poslední minutu simulace. */
export function perMinute(log: number[], tick: number): number {
  let n = 0
  for (let i = log.length - 1; i >= 0 && log[i] > tick - 60 * TICKS_PER_SECOND; i--) n++
  return n
}

/** Index n-tého boxu cestujícího. */
export function boxOf(w: World, person: number, n: number): number {
  const f = w.people.f
  return n === 0 ? f.box0[person] : n === 1 ? f.box1[person] : f.box2[person]
}
