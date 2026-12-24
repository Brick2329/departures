import { describe, expect, test } from 'vitest'
import { basicLine, branchedLine } from '../src/data/layouts.ts'
import type { Kind } from '../src/data/objects.ts'
import { Rng } from '../src/sim/rng.ts'
import { Sim } from '../src/sim/sim.ts'
import { audit, runUntil } from './helpers.ts'

const place = (sim: Sim, kind: Kind, x: number, y: number, rot = 0) =>
  sim.execute({ type: 'place', kind, x, y, rot })

describe('umístění', () => {
  test('odmítne obsazené pole, okraj mapy a špatnou zónu', () => {
    const sim = new Sim()
    expect(place(sim, 'counter', 2, 2).ok).toBe(true)
    expect(place(sim, 'belt', 3, 2)).toEqual({ ok: false, error: 'occupied' })
    expect(place(sim, 'xray', 9, 13)).toEqual({ ok: false, error: 'outOfMap' })
    expect(place(sim, 'reclaim', 2, 5)).toEqual({ ok: false, error: 'wrongZone' })
    for (const kind of ['gate', 'entrance', 'loader'] as Kind[]) expect(place(sim, kind, 12, 5)).toEqual({ ok: false, error: 'fixed' })
    expect(place(sim, 'counter', 12, 5)).toEqual({ ok: false, error: 'wrongZone' })
    expect(place(sim, 'belt', 10, 5)).toEqual({ ok: false, error: 'wrongZone' })
    expect(place(sim, 'xray', 8, 5)).toEqual({ ok: false, error: 'wrongZone' })
    expect(place(sim, 'xray', 9, 5).ok).toBe(true)
    expect(place(sim, 'frame', 10, 8, 2)).toEqual({ ok: false, error: 'wrongZone' })
  })

  test('otočení prohodí rozměry a obrátí směr', () => {
    const sim = new Sim()
    const r = place(sim, 'counter', 2, 2)
    if (!r.ok) throw new Error()
    const o = sim.world.objects.get(r.id)!
    expect(o.tiles).toEqual([42, 43, 62, 63])
    sim.execute({ type: 'rotate', id: r.id })
    expect(o.tiles).toEqual([43, 63, 42, 62])
    sim.execute({ type: 'rotate', id: r.id })
    expect(o.tiles).toEqual([63, 62, 43, 42])
  })

  test('neplatný přesun nic nezmění', () => {
    const sim = new Sim()
    const ids = sim.build(basicLine)
    sim.step(1000)
    const before = sim.hash()
    expect(sim.execute({ type: 'move', id: ids[0], x: 12, y: 1 }).ok).toBe(false)
    expect(sim.hash()).toBe(before)
  })
})

describe('chybějící cesta', () => {
  test('bez rámu je problém označený a po dostavbě zmizí', () => {
    const sim = new Sim()
    sim.build(basicLine.filter(([kind]) => kind !== 'frame'))
    sim.step(2000)
    expect(sim.problems().noStation).toBeGreaterThan(0)
    place(sim, 'frame', 10, 8)
    sim.step(100)
    expect(sim.problems().noStation).toBe(0)
    runUntil(sim, () => sim.world.stats.departed === 1, 20_000)
  })

  test('přerušený pás před rentgenem hlásí chybějící pás', () => {
    const sim = new Sim()
    sim.build(basicLine.filter(([kind, x, y]) => !(kind === 'belt' && x === 8 && y === 4)))
    sim.step(1000)
    expect(sim.problems().noBelt).toBeGreaterThan(0)
  })

  test('zazděná přepážka hlásí chybějící cestu', () => {
    const sim = new Sim()
    sim.build(basicLine)
    for (let y = 0; y < 14; y++) if (y !== 7) place(sim, 'belt', 1, y, 1)
    // Vstup ústí na [1, 7]. Zbývá jediné pole, ze kterého vede cesta doprava.
    for (const y of [6, 7, 8]) place(sim, 'belt', 2, y, 1)
    sim.step(200)
    expect(sim.problems().noPath).toBeGreaterThan(0)
  })
})

describe('bourání za provozu', () => {
  test.each(basicLine.map(([kind, x, y], i) => [`${kind} [${x}, ${y}]`, i] as const).filter(([name]) => !name.startsWith('gate')))(
    '%s: zbourání a nová stavba nikoho a nic neztratí', (_, i) => {
      for (const when of [500, 900, 1300, 1700]) {
        const sim = new Sim({ seed: when })
        const ids = sim.build(basicLine)
        sim.step(when)
        sim.execute({ type: 'remove', id: ids[i] })
        expect(audit(sim)).toEqual([])
        sim.step(400)
        expect(audit(sim)).toEqual([])
        sim.build([basicLine[i]])
        runUntil(sim, () => sim.world.stats.departed === 2, 40_000)
        expect(audit(sim)).toEqual([])
      }
    })

  test('stavba na lidech je odsune', () => {
    const sim = new Sim()
    sim.build(basicLine)
    sim.step(700)
    const w = sim.world
    for (let t = 0; t < w.walkable.length; t++) {
      const busy = [...Array(w.people.hi).keys()].some((i) => w.people.f.alive[i] && w.people.f.tile[i] === t)
      if (busy && w.walkable[t]) place(sim, 'belt', t % w.width, Math.floor(t / w.width))
    }
    for (let i = 0; i < w.people.hi; i++) if (w.people.f.alive[i]) expect(w.walkable[w.people.f.to[i]] || w.people.f.state[i] === 10).toBeTruthy()
    expect(audit(sim)).toEqual([])
  })

  test.each(Array.from({ length: 24 }, (_, i) => i + 1))('náhodné přestavby, seed %i', (seed) => {
    const sim = new Sim({ seed })
    sim.build(seed % 2 ? basicLine : branchedLine)
    const w = sim.world
    const rng = new Rng(seed * 7919)
    const kinds = Object.keys(w.data.objects) as Kind[]
    for (let n = 0; n < 250; n++) {
      sim.step(rng.int(1, 60))
      const ids = [...w.objects.keys()]
      const id = ids.length ? ids[rng.int(0, ids.length - 1)] : 0
      const x = rng.int(0, w.width - 1)
      const y = rng.int(0, w.height - 1)
      const roll = rng.int(0, 9)
      if (roll < 6) place(sim, kinds[rng.int(0, kinds.length - 1)], x, y, rng.int(0, 3))
      else if (roll < 8) sim.execute({ type: 'move', id, x, y, rot: rng.int(0, 3) })
      else if (roll < 9) sim.execute({ type: 'rotate', id })
      else sim.execute({ type: 'remove', id })
      expect(audit(sim)).toEqual([])
    }
    // Po zbourání všeho musí nová linka dostat na palubu každého, kdo na letišti zůstal.
    for (const id of [...w.objects.keys()]) sim.execute({ type: 'remove', id })
    expect(audit(sim)).toEqual([])
    expect(w.traysLoose + [...Array(w.people.hi).keys()].reduce((n, i) => n + (w.people.f.alive[i] ? w.people.f.trays[i] : 0), 0)).toBe(w.traysTotal)
    const people = w.stats.spawned
    const flights = w.flights.size
    const done = w.stats.departed
    sim.build(basicLine)
    runUntil(sim, () => w.stats.departed >= done + flights + 1, 60_000 + flights * 10_000)
    expect(w.stats.boarded).toBeGreaterThanOrEqual(people)
    expect(audit(sim)).toEqual([])
  })
})
