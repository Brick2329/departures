import { firstContract, type Contract } from '../data/contracts.ts'
import { gameData, type GameData } from '../data/game.ts'
import type { Placement } from '../data/layouts.ts'
import { strandedBoxes } from './belts/cells.ts'
import { moveBelts } from './belts/move.ts'
import { refreshOffers } from './economy/economy.ts'
import { updateGoals } from './goals.ts'
import { updateFlights } from './flights/flights.ts'
import { updatePeople } from './people/people.ts'
import { writeSnapshot } from './snapshot.ts'
import { Problem, World } from './state.ts'
import { updateReclaims } from './stations/reclaim.ts'
import { updateLoaders, updateQueues } from './stations/stations.ts'
import { updateStats } from './stats.ts'
import { updateTrays } from './trays/trays.ts'
import { defaultAirline, execute, rebuild, type Command, type Result } from './world/build.ts'
import { addFixtures } from './world/fixtures.ts'

export interface SimOptions {
  seed?: number
  data?: GameData
  contracts?: Contract[]
  /** Bez placení a zámků. Hra sama ho vypíná, výchozí je pro testy a ladicí scény. */
  sandbox?: boolean
}

export interface Blocker {
  airline: number
  stage: number
  problem: number
  count: number
}

/** Jediný vstupní bod jádra. Stejný seed a stejné příkazy dají vždy stejný výsledek. */
export class Sim {
  readonly world: World

  /** Pokračuje z uloženého světa. */
  static from(world: World): Sim {
    const sim = Object.create(Sim.prototype) as { world: World }
    sim.world = world
    return sim as Sim
  }

  constructor(options: SimOptions = {}) {
    // Kopie, aby šly hodnoty ladit za běhu bez vlivu na ostatní simulace.
    const data = structuredCloneData(options.data ?? gameData)
    this.world = new World(data, options.contracts ?? [firstContract], options.seed ?? 1, options.sandbox ?? true)
    refreshOffers(this.world)
    addFixtures(this.world)
    rebuild(this.world)
  }

  /** Provede příkaz mezi dvěma tiky. Jde to i v pauze. */
  execute(command: Command): Result {
    return execute(this.world, command)
  }

  /** Postaví připravenou linku. Gate se nestaví, jen se přidělí společnosti, která jich má nejméně. */
  build(layout: Placement[]): number[] {
    this.world.building = true
    const ids = layout.map(([kind, x, y, rot, flip, filter]) => {
      if (kind === 'gate') {
        const gate = this.world.objects.get(this.world.objectAt[y * this.world.width + x])
        if (gate?.kind !== 'gate') throw new Error(`gate [${x}, ${y}] tu nestojí`)
        execute(this.world, { type: 'assign', id: gate.id, airline: defaultAirline(this.world, 'gate') }, true)
        return gate.id
      }
      const r = execute(this.world, { type: 'place', kind, x, y, rot, flip }, true)
      if (!r.ok) throw new Error(`${kind} [${x}, ${y}]: ${r.error}`)
      const o = this.world.objects.get(r.id)!
      if (filter) [o.filter, o.filterOut] = filter
      return r.id
    })
    this.world.building = false
    rebuild(this.world)
    return ids
  }

  step(ticks = 1): void {
    for (let n = 0; n < ticks; n++) {
      this.world.tick++
      updateFlights(this.world)
      moveBelts(this.world)
      updateReclaims(this.world)
      updateLoaders(this.world)
      updateQueues(this.world)
      updatePeople(this.world)
      updateTrays(this.world)
      updateStats(this.world)
      updateGoals(this.world)
    }
  }

  snapshot(reuse: ArrayBuffer | null = null): ArrayBuffer {
    return writeSnapshot(this.world, reuse)
  }

  /** Kolik lidí nemůže dál a proč, a kolik boxů uvázlo bez cesty. */
  problems(): { noStation: number; noPath: number; noBelt: number; noReturns: number; noTrays: number; noBagRoute: number; strandedBoxes: number } {
    const p = this.world.people.f
    const n = [0, 0, 0, 0, 0, 0, 0]
    for (let i = 0; i < this.world.people.hi; i++) if (p.alive[i]) n[p.problem[i]]++
    return {
      noStation: n[Problem.NO_STATION],
      noPath: n[Problem.NO_PATH],
      noBelt: n[Problem.NO_BELT],
      noReturns: n[Problem.NO_RETURNS],
      noTrays: n[Problem.NO_TRAYS],
      noBagRoute: n[Problem.NO_BAG_ROUTE],
      strandedBoxes: strandedBoxes(this.world),
    }
  }

  /** Příčiny, proč lidé nemůžou dál, s počtem lidí. Seřazené podle cesty cestujícího. */
  blockers(): Blocker[] {
    const p = this.world.people.f
    const found = new Map<number, Blocker>()
    for (let i = 0; i < this.world.people.hi; i++) {
      if (!p.alive[i] || p.problem[i] === Problem.NONE) continue
      const key = (p.airline[i] * 10 + p.stage[i]) * 10 + p.problem[i]
      const b = found.get(key)
      if (b) b.count++
      else found.set(key, { airline: p.airline[i], stage: p.stage[i], problem: p.problem[i], count: 1 })
    }
    return [...found.values()].sort((a, b) => a.stage - b.stage)
  }

  /** Otisk celého stavu pro kontrolu determinismu. */
  hash(): number {
    const w = this.world
    let h = 0x811c9dc5
    const mix = (v: number) => { h = Math.imul(h ^ v, 0x01000193) >>> 0 }
    mix(w.tick)
    for (const v of [w.rng.state, w.traysTotal, w.traysLoose, w.wagesDue, w.wagesPaid, w.money, w.reputation, w.mood, w.parcels, w.width, w.goal, w.stats.sales, w.stats.looped, w.today.boarded]) mix(v)
    for (const pool of [w.people, w.boxes]) {
      for (const key of ['alive', ...pool.keys] as const) {
        const a = (pool.f as Record<string, Int32Array>)[key]
        for (let i = 0; i < pool.hi; i++) mix(a[i])
      }
    }
    for (let i = 0; i < w.cellCount; i++) { mix(w.cells.item[i]); mix(w.cells.prog[i]) }
    for (const f of w.flights.values()) for (const v of [f.id, f.boarded, f.bags, f.loaded, f.gate, f.happy]) mix(v)
    for (const c of [...w.contracts, ...w.offers]) for (const v of [c.id, c.airline, c.reward, c.lastFlight]) mix(v)
    for (const o of w.objects.values()) {
      const h = o.porter
      const porter = h ? [h.tile, h.to, h.prog, h.dur, h.state, h.target, h.load, h.timer, h.detour, ...h.path] : []
      for (const v of [o.id, o.level, o.earned, o.airline, o.filter, o.filterOut, o.inbound, o.timer, o.flight, o.trays, ...porter, ...o.slots, ...o.queue, ...o.pending, ...o.lane]) mix(v)
    }
    return h
  }
}

function structuredCloneData(data: GameData): GameData {
  return JSON.parse(JSON.stringify(data)) as GameData
}
