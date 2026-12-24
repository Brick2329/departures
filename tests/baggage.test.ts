import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { basicLine, sharedLine } from '../src/data/layouts.ts'
import { Sim } from '../src/sim/sim.ts'
import { audit, runUntil } from './helpers.ts'

const always = (airline = 0) => makeContract('regional', airline, { bagShare: 100 })

test('letadlo čeká na všechny odbavené kufry', () => {
  const sim = new Sim({ contracts: [always()] })
  const ids = sim.build(basicLine)
  const w = sim.world
  const last = basicLine.findIndex(([k, x, y]) => k === 'belt' && x === 18 && y === 12)
  sim.execute({ type: 'remove', id: ids[last] })
  sim.step(200)
  // Ke gatu bez pásu kufrů let vůbec nepřiletí.
  expect(w.flights.size).toBe(0)
  expect(w.ofKind('gate').some((g) => g.fed)).toBe(false)
  sim.build([basicLine[last]])
  sim.step(200)
  // Když se pás přeruší za provozu, přepážka cestující s kufrem nepřijme.
  const belt = w.objectAt[12 * w.width + 18]
  sim.execute({ type: 'remove', id: belt })
  sim.step(200)
  expect(sim.problems().noBagRoute).toBeGreaterThan(0)
  sim.build([basicLine[last]])
  runUntil(sim, () => { const f = [...w.flights.values()][0]; return f.boarded > 0 && f.loaded > 0 }, 20_000)
  runUntil(sim, () => w.stats.departed === 1, 20_000)
  expect(w.stats.boarded).toBe(12)
  expect(audit(sim)).toEqual([])
})

test('kufry se počítají jen jednou a jejich počet odpovídá podílu', () => {
  const sim = new Sim({ contracts: [makeContract('regional', 0, { bagShare: 50, passengers: 80 })] })
  sim.build(basicLine)
  let bags = 0
  runUntil(sim, () => { bags = Math.max(bags, ...[...sim.world.flights.values()].map((f) => f.bags)); return sim.world.stats.departed === 1 }, 60_000)
  expect(bags).toBeGreaterThan(25)
  expect(bags).toBeLessThan(55)
})

test('filtr rozdělovače pošle kufry každé společnosti k její nakládce', () => {
  const sim = new Sim({ contracts: [always(0), always(1)] })
  const ids = sim.build(sharedLine)
  const w = sim.world
  const at = (kind: string, n: number) => ids[sharedLine.map(([k], i) => (k === kind ? i : -1)).filter((i) => i >= 0)[n]]
  sim.execute({ type: 'assign', id: at('gate', 0), airline: 1 })
  sim.execute({ type: 'assign', id: at('gate', 1), airline: 0 })
  sim.execute({ type: 'assign', id: at('counter', 0), airline: 0 })
  sim.execute({ type: 'assign', id: at('counter', 1), airline: 1 })
  expect(w.ofKind('loader').map((o) => o.airline)).toEqual([1, 0])
  const loaded = () => w.ofKind('loader').map((o) => o.log.length)

  // Rozdělovač pozná cíl i bez filtru, protože špatnou větví by kufr nedojel.
  sim.step(1500)
  expect(loaded().every((n) => n > 0)).toBe(true)

  // Obrácený filtr naopak obě společnosti odřízne a přepážky to nahlásí.
  sim.execute({ type: 'filter', id: at('splitter', 0), airline: 1, out: 0 })
  sim.step(100)
  expect(sim.problems().noBagRoute + sim.problems().strandedBoxes).toBeGreaterThan(0)
  sim.execute({ type: 'filter', id: at('splitter', 0), airline: 1, out: 2 })
  sim.step(1500)
  expect(sim.problems().strandedBoxes).toBe(0)
  expect(audit(sim)).toEqual([])
})

test('společná linka dvou společností odbaví lety obou', () => {
  const sim = new Sim({ contracts: [always(0), always(1)] })
  sim.build(sharedLine)
  const w = sim.world
  expect(w.ofKind('gate').map((g) => g.airline)).toEqual([0, 1])
  runUntil(sim, () => w.stats.departed >= 4, 60_000)
  expect(new Set(w.departures.map((d) => d.airline)).size).toBe(2)
})

test('kufr cizí společnosti nakládka nepřijme', () => {
  const sim = new Sim({ contracts: [always(0)] })
  const ids = sim.build(basicLine)
  const w = sim.world
  const gate = ids[basicLine.findIndex(([k]) => k === 'gate')]
  sim.step(500)
  // Gate přejde k jiné společnosti, let i kufry čekají na svůj.
  sim.execute({ type: 'assign', id: gate, airline: 1 })
  sim.step(1500)
  expect([...w.flights.values()][0].gate).toBe(-1)
  expect(sim.problems().strandedBoxes + sim.problems().noBagRoute).toBeGreaterThan(0)
  expect(audit(sim)).toEqual([])
  sim.execute({ type: 'assign', id: gate, airline: 0 })
  runUntil(sim, () => w.stats.departed === 1, 20_000)
})
