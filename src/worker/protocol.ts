import type { Contract, GameData } from '../data/game.ts'
import type { Placement } from '../data/layouts.ts'
import type { Kind } from '../data/objects.ts'
import type { Blocker } from '../sim/sim.ts'
import type { BuildError, Command } from '../sim/world/build.ts'

/** Jak často chodí snímky (ms). Odpovídá jednomu tiku při rychlosti 1×. */
export const FRAME_MS = 50

export type ToWorker =
  | { type: 'start'; seed: number; data: GameData; contracts: Contract[]; layout: Placement[]; warmup: number }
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
  usable: boolean
}

export interface FlightInfo {
  id: number
  airline: string
  gate: number
  total: number
  boarded: number
  inside: number
  outside: number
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
  selected: { id: number; queue: number; coming: number; busy: number; perMinute: number; boxes: number } | null
  /** Průměrná doba jednoho tiku (ms). */
  tickMs: number
}

export type FromWorker =
  | { type: 'map'; data: GameData; objects: MapObject[] }
  | { type: 'frame'; buffer: ArrayBuffer }
  | { type: 'info'; info: Info }
  | { type: 'rejected'; error: BuildError }
