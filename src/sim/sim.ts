import { firstContract, gameData, type Contract, type GameData } from '../data/game.ts'
import type { Placement } from '../data/layouts.ts'
import { strandedBoxes } from './belts/cells.ts'
import { moveBelts } from './belts/move.ts'
import { updateFlights } from './flights/flights.ts'
import { updatePeople } from './people/people.ts'
import { writeSnapshot } from './snapshot.ts'
import { Problem, World } from './state.ts'
import { updateReclaims } from './stations/reclaim.ts'
import { updateQueues } from './stations/stations.ts'
import { updateStats } from './stats.ts'
import { updateTrays } from './trays/trays.ts'
import { execute, type Command, type Result } from './world/build.ts'

export interface SimOptions {
  seed?: number
  data?: GameData
  contracts?: Contract[]
}

export interface Blocker {
  stage: number
  problem: number
  count: number
}

/** Jediný vstupní bod jádra. Stejný seed a stejné příkazy dají vždy stejný výsledek. */
export class Sim {
  readonly world: World

  constructor(options: SimOptions = {}) {
    // Kopie, aby šly hodnoty ladit za běhu bez vlivu na ostatní simulace.
    const data = structuredCloneData(options.data ?? gameData)
    this.world = new World(data, options.contracts ?? [firstContract], options.seed ?? 1)
  }

  /** Provede příkaz mezi dvěma tiky. Jde to i v pauze. */
  execute(command: Command): Result {
    return execute(this.world, command)
  }

  build(layout: Placement[]): number[] {
    return layout.map(([kind, x, y, rot, flip]) => {
      const r = this.execute({ type: 'place', kind, x, y, rot, flip })
      if (!r.ok) throw new Error(`${kind} [${x}, ${y}]: ${r.error}`)
      return r.id
    })
  }

  step(ticks = 1): void {
    for (let n = 0; n < ticks; n++) {
      this.world.tick++
      updateFlights(this.world)
      moveBelts(this.world)
      updateReclaims(this.world)
      updateQueues(this.world)
      updatePeople(this.world)
      updateTrays(this.world)
      updateStats(this.world)
    }
  }

  snapshot(reuse: ArrayBuffer | null = null): ArrayBuffer {
    return writeSnapshot(this.world, reuse)
  }

  /** Kolik lidí nemůže dál a proč, a kolik boxů uvázlo bez cesty. */
  problems(): { noStation: number; noPath: number; noBelt: number; noReturns: number; noTrays: number; strandedBoxes: number } {
    const p = this.world.people.f
    const n = [0, 0, 0, 0, 0, 0]
    for (let i = 0; i < this.world.people.hi; i++) if (p.alive[i]) n[p.problem[i]]++
    return {
      noStation: n[Problem.NO_STATION],
      noPath: n[Problem.NO_PATH],
      noBelt: n[Problem.NO_BELT],
      noReturns: n[Problem.NO_RETURNS],
      noTrays: n[Problem.NO_TRAYS],
      strandedBoxes: strandedBoxes(this.world),
    }
  }

  /** Příčiny, proč lidé nemůžou dál, s počtem lidí. Seřazené podle cesty cestujícího. */
  blockers(): Blocker[] {
    const p = this.world.people.f
    const found = new Map<number, Blocker>()
    for (let i = 0; i < this.world.people.hi; i++) {
      if (!p.alive[i] || p.problem[i] === Problem.NONE) continue
      const key = p.stage[i] * 10 + p.problem[i]
      const b = found.get(key)
      if (b) b.count++
      else found.set(key, { stage: p.stage[i], problem: p.problem[i], count: 1 })
    }
    return [...found.values()].sort((a, b) => a.stage - b.stage)
  }

  /** Otisk celého stavu pro kontrolu determinismu. */
  hash(): number {
    const w = this.world
    let h = 0x811c9dc5
    const mix = (v: number) => { h = Math.imul(h ^ v, 0x01000193) >>> 0 }
    mix(w.tick)
    for (const v of [w.rng.state, w.traysTotal, w.traysLoose, w.wagesDue, w.wagesPaid]) mix(v)
    for (const pool of [w.people, w.boxes]) {
      for (const key of ['alive', ...pool.keys] as const) {
        const a = (pool.f as Record<string, Int32Array>)[key]
        for (let i = 0; i < pool.hi; i++) mix(a[i])
      }
    }
    for (let i = 0; i < w.cellCount; i++) { mix(w.cells.item[i]); mix(w.cells.prog[i]) }
    for (const o of w.objects.values()) {
      for (const v of [o.id, o.inbound, o.timer, o.flight, o.trays, ...(o.porter ? Object.values(o.porter) as number[] : []), ...o.slots, ...o.queue, ...o.pending]) mix(v)
    }
    return h
  }
}

function structuredCloneData(data: GameData): GameData {
  return JSON.parse(JSON.stringify(data)) as GameData
}
