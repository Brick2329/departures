import { expect, test } from 'vitest'
import { GATE_DOOR, GATE_SEATS, gateSpot, pathIn, pathOut } from '../src/data/gate.ts'
import { makeContract } from '../src/data/contracts.ts'
import { basicLine } from '../src/data/layouts.ts'
import { Sim } from '../src/sim/sim.ts'
import { HEADER, STRIDE } from '../src/sim/snapshot.ts'
import { Loc, State } from '../src/sim/state.ts'
import { gateLocal, gateToMap } from '../src/sim/world/gateroom.ts'
import { audit, runUntil } from './helpers.ts'

test('cestující si v čekárně sednou každý na své místo a nástup začne, až se sejde většina letu', () => {
  const sim = new Sim({ seed: 5 })
  sim.build(basicLine)
  const w = sim.world
  const p = w.people.f
  const gate = w.ofKind('gate').find((o) => o.airline >= 0)!
  let seated = 0
  runUntil(sim, () => {
    const waiting = gate.queue.filter((i) => p.to[i] === p.tile[i])
    expect(new Set(gate.queue.map((i) => p.slot[i])).size).toBe(gate.queue.length)
    const flight = w.flights.get(gate.flight)
    if (flight && !flight.open) { seated = Math.max(seated, waiting.length); expect(flight.boarded).toBe(0) }
    return w.stats.departed === 1
  }, 20_000)
  expect(seated).toBeGreaterThanOrEqual(6)
  expect(gate.slots.every((s) => s === -1)).toBe(true)
})

test('pohyb v čekárně je plynulý, nikdo neskáče', () => {
  const sim = new Sim({ seed: 2, contracts: [makeContract('regional', 0, { passengers: 26, alarm: 0 })] })
  sim.build(basicLine)
  let before = new Map<number, [number, number]>()
  for (let n = 0; n < 9000; n++) {
    sim.step()
    const s = new Float32Array(sim.snapshot())
    const now = new Map<number, [number, number]>()
    for (let k = 0; k < s[1]; k++) {
      const o = HEADER + k * STRIDE
      now.set(s[o], [s[o + 1], s[o + 2]])
      const old = before.get(s[o])
      // Číslo odbaveného cestujícího může hned dostat nový u vstupu.
      if (old && !(s[o + 1] < 2)) expect(Math.hypot(s[o + 1] - old[0], s[o + 2] - old[1])).toBeLessThan(0.25)
    }
    before = now
  }
  expect(sim.world.stats.departed).toBeGreaterThan(0)
  expect(audit(sim)).toEqual([])
})

test('souřadnice čekárny sedí u každého gatu a dveře vedou ven z letiště', () => {
  const sim = new Sim()
  expect(sim.world.ofKind('gate')).toHaveLength(2)
  for (const o of sim.world.ofKind('gate')) {
    expect(gateToMap(o, GATE_DOOR.s, GATE_DOOR.v)[0]).toBe(sim.world.width)
    for (const t of o.tiles) {
      const [s, v] = gateLocal(sim.world, o, t)
      const [x, y] = gateToMap(o, s, v)
      expect([Math.floor(x), Math.floor(y)]).toEqual([t % 20, Math.floor(t / 20)])
    }
    expect(o.spots).toHaveLength(4)
    for (const t of o.spots) expect(gateLocal(sim.world, o, t)[0]).toBe(3.5)
  }
})

test('sedaček je dost pro malý let a cesty končí na místě a ve dveřích', () => {
  expect(GATE_SEATS.length).toBe(20)
  for (let n = 0; n < 90; n++) {
    const spot = gateSpot(n)
    expect(pathIn(2.5, n).at(-1)).toEqual([spot.s, spot.v])
    expect(pathOut(n)[0]).toEqual([spot.s, spot.v])
  }
})

test('gate odebraný společnosti během nástupu nikoho neztratí', () => {
  const sim = new Sim({ seed: 5 })
  const ids = sim.build(basicLine)
  const w = sim.world
  runUntil(sim, () => [...Array(w.people.hi).keys()].some((i) => w.people.f.alive[i] && w.people.f.state[i] === State.BOARD), 20_000)
  const at = basicLine.findIndex(([k]) => k === 'gate')
  expect(sim.execute({ type: 'remove', id: ids[at] })).toEqual({ ok: false, error: 'fixed' })
  expect(sim.execute({ type: 'assign', id: ids[at], airline: -1 }).ok).toBe(true)
  expect(audit(sim)).toEqual([])
  sim.build([basicLine[at]])
  runUntil(sim, () => w.stats.departed === 1, 20_000)
  expect(w.stats.boarded).toBe(12)
  expect(audit(sim)).toEqual([])
})

test('kufr z přepážky jede přes váhu na pás za pracovníkem', () => {
  const sim = new Sim({ contracts: [makeContract('regional', 0, { bagShare: 100 })] })
  sim.build(basicLine)
  const w = sim.world
  const counter = w.ofKind('counter')[0]
  runUntil(sim, () => w.cells.item[counter.cell + 2] >= 0, 5000)
  expect(w.cells.tile[counter.cell + 2]).toBe(counter.tiles[3])
  const bag = w.cells.item[counter.cell + 2]
  runUntil(sim, () => w.cells.item[counter.cell + 1] === bag, 100)
  expect(w.cells.tile[counter.cell + 1]).toBe(counter.tiles[1])
  runUntil(sim, () => !w.boxes.f.alive[bag] || w.boxes.f.loc[bag] !== Loc.BELT, 5000)
  expect(audit(sim)).toEqual([])
})
