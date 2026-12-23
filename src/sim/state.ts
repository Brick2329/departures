import type { Contract, GameData } from '../data/game.ts'
import type { Kind } from '../data/objects.ts'
import { makeFields, Pool, type Fields } from './pool.ts'
import { Rng } from './rng.ts'

export const TICKS_PER_SECOND = 20

/** Co má cestující ještě před sebou. */
export const Stage = { COUNTER: 0, DEPOSIT: 1, FRAME: 2, RECLAIM: 3, GATE: 4 } as const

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
} as const

/** Proč cestující nemůže dál. Fronta problém není. */
export const Problem = { NONE: 0, NO_STATION: 1, NO_PATH: 2, NO_BELT: 3, NO_RETURNS: 4, NO_TRAYS: 5 } as const

/** Kde je box. */
export const Loc = {
  /** `ref` = buňka pásu. */
  BELT: 0,
  /** Vyložený v odkládací zóně, čeká na pás. `ref` = objekt. */
  PENDING: 1,
  /** Ve vyzvedávací zóně. `ref` = objekt. */
  ZONE: 2,
  CARRIED: 3,
  /** Po bourání, dokud není kam ho vrátit. `ref` = pole mapy. */
  STRAY: 4,
} as const

export const MAX_BOXES = 3

const PERSON_KEYS = [
  'stage', 'state', 'tile', 'to', 'prog', 'dur', 'station', 'slot', 'timer', 'chain',
  'flight', 'boxes', 'box0', 'box1', 'box2', 'problem', 'look', 'trays',
] as const
const BOX_KEYS = ['owner', 'loc', 'ref', 'screened', 'last'] as const
export const CELL_KEYS = [
  'obj', 'tile', 'dir', 'from', 'item', 'prog', 'slow', 'split', 'next',
  'in0', 'in1', 'in2', 'out0', 'out1', 'out2',
  'out', 'group', 'lockOwner', 'lockSrc', 'rr', 'reach',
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
}

/** Proč objekt nefunguje. */
export type Issue = 'space' | 'belt' | 'returns' | 'deposit' | null

export interface GameObject {
  id: number
  kind: Kind
  x: number
  y: number
  /** Směr: 0 východ, 1 jih, 2 západ, 3 sever. */
  rot: number
  /** Lidé přistupují z levé strany směru místo pravé. */
  flip: boolean
  tiles: number[]
  /** Pole, na kterých stojí obsluhovaní. */
  spots: number[]
  /** Pole fronty od hlavy ke konci. */
  chain: number[]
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
  field: Int32Array | null
  fieldVersion: number
  /** Totéž pro zaměstnance, ti smějí i rámem. */
  staffField: Int32Array | null
  staffFieldVersion: number
}

export interface Flight {
  id: number
  airline: string
  total: number
  spawned: number
  boarded: number
  startTick: number
  gate: number
}

export class World {
  readonly data: GameData
  readonly rng: Rng
  readonly width: number
  readonly height: number
  readonly wallX: number
  contracts: Contract[]
  tick = 0
  /** Zvýší se s každou změnou mapy, zneplatní flow fieldy. */
  version = 1

  objects = new Map<number, GameObject>()
  byKind = new Map<Kind, GameObject[]>()
  nextObjectId = 1
  /** Id objektu na poli, 0 = volno. */
  objectAt: Int32Array
  walkable: Uint8Array
  staffWalkable: Uint8Array
  /** Která fronta zabírá pole a kolikáté místo to je. */
  chainOwner: Int32Array
  chainPos: Int32Array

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
  nextContract = 0
  nextEntrance = 0
  stats = { spawned: 0, boarded: 0, departed: 0 }
  /** Tiky nástupů za poslední minutu. */
  log: number[] = []

  constructor(data: GameData, contracts: Contract[], seed: number) {
    this.data = data
    this.contracts = contracts
    this.rng = new Rng(seed)
    this.width = data.map.width
    this.height = data.map.height
    this.wallX = data.map.wallX
    const n = this.width * this.height
    this.objectAt = new Int32Array(n)
    this.walkable = new Uint8Array(n)
    for (let t = 0; t < n; t++) this.walkable[t] = t % this.width === this.wallX ? 0 : 1
    this.staffWalkable = this.walkable.slice()
    this.traysTotal = data.traysStart
    this.traysLoose = data.traysStart
    this.chainOwner = new Int32Array(n)
    this.chainPos = new Int32Array(n)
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
