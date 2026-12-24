import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { basicLine, branchedLine, type Placement } from '../src/data/layouts.ts'
import { Sim } from '../src/sim/sim.ts'
import { State } from '../src/sim/state.ts'
import { audit, runUntil, withData } from './helpers.ts'

const throughput = (trays: number, layout: Placement[] = basicLine) => {
  const sim = new Sim({ seed: 2, data: withData((d) => { d.traysStart = trays; d.objects.xray.seconds = 2 }) })
  sim.build(layout)
  sim.step(20 * 60 * 30)
  expect(audit(sim)).toEqual([])
  return sim.world.stats.boarded
}

test('nedostatek boxů brzdí tok a dokoupení ho zrychlí', () => {
  const few = throughput(4)
  const many = throughput(20)
  expect(few).toBeGreaterThan(0)
  expect(many).toBeGreaterThan(few * 1.3)
})

test('bez boxů cestující čekají u odkládání, po dokoupení pokračují', () => {
  const sim = new Sim({ data: withData((d) => { d.traysStart = 0 }) })
  sim.build(basicLine)
  sim.step(2000)
  expect(sim.problems().noTrays).toBe(2)
  expect([...Array(sim.world.boxes.hi).keys()].every((i) => sim.world.boxes.f.kind[i] === 1 || sim.world.boxes.f.loc[i] === 3)).toBe(true)
  expect(sim.execute({ type: 'trays', count: 5 }).ok).toBe(true)
  runUntil(sim, () => sim.world.stats.departed === 1, 40_000)
  expect(audit(sim)).toEqual([])
})

test('nosič vozí nejvýš 5 boxů a prochází rámem oběma směry', () => {
  const sim = new Sim()
  const ids = sim.build(basicLine)
  const w = sim.world
  const porter = () => w.objects.get(ids[1])!.porter!
  const sides = new Set<string>()
  let most = 0
  for (let n = 0; n < 12_000; n++) {
    sim.step()
    const x = porter().tile % w.width
    if (x === w.wallX) expect(porter().tile).toBe(w.objects.get(ids[8])!.tiles[0])
    else sides.add(`${x > w.wallX ? 'uvnitř' : 'venku'} ${porter().load > 0 ? 'plný' : 'prázdný'}`)
    most = Math.max(most, porter().load)
  }
  expect(sides).toContain('uvnitř plný')
  expect(sides).toContain('venku prázdný')
  expect(most).toBe(5)
})

test('hromada prázdných boxů u vyzvednutí zastaví pás', () => {
  const sim = new Sim({ data: withData((d) => { d.traysStart = 60; d.returnCapacity = 60 }) })
  const ids = sim.build(basicLine)
  const w = sim.world
  const zone = w.objects.get(basicLine.flatMap(([k], i) => (k === 'reclaim' ? [ids[i]] : []))[0])!
  // Nosič na cestu nikdy nevyrazí.
  for (let n = 0; n < 12_000; n++) { w.objects.get(ids[1])!.porter!.timer = 100; sim.step() }
  expect(zone.trays).toBeGreaterThanOrEqual(w.data.reclaimLimit)
  expect(w.cells.item[zone.cell + 1]).toBeGreaterThanOrEqual(0)
  const before = w.stats.boarded
  sim.step(6000)
  expect(w.stats.boarded).toBeGreaterThan(before)
})

test('odkládání bez vratného bodu v dosahu nefunguje a hlásí proč', () => {
  const sim = new Sim()
  const ids = sim.build(basicLine)
  sim.execute({ type: 'move', id: ids[1], x: 0, y: 0 })
  expect(sim.world.objects.get(ids[1])!.issue).toBe('deposit')
  sim.step(600)
  expect(sim.problems().noReturns).toBeGreaterThan(0)
  expect(sim.world.objects.get(ids[2])!.issue).toBe('returns')
  sim.execute({ type: 'move', id: ids[1], x: 4, y: 4 })
  runUntil(sim, () => sim.world.stats.departed === 1, 20_000)
  expect(audit(sim)).toEqual([])
})

test('málo boxů rozdělených mezi víc vratných bodů linku nezasekne', () => {
  for (const total of [3, 4, 6, 8]) {
    const sim = new Sim({ seed: total, contracts: [makeContract('regional', 0, { boxesMin: 3 })], data: withData((d) => { d.traysStart = total; d.returnRange = 2 }) })
    sim.build([
      ...branchedLine.filter(([k]) => k !== 'returns'),
      ['returns', 4, 4], ['returns', 4, 1], ['returns', 5, 0], ['returns', 6, 3],
    ])
    runUntil(sim, () => sim.world.stats.departed === 3, 200_000)
    expect(audit(sim)).toEqual([])
  }
})

test('mzdy se platí na konci dne za všechny zaměstnance', () => {
  const sim = new Sim()
  const ids = sim.build(basicLine)
  const w = sim.world
  // Přepážka, rentgen, rám, gate, nosič a nakládka.
  const day = 900 + 1100 + 1000 + 900 + 700 + 800
  expect(w.wagesPerDay).toBe(day)
  sim.step(11_999)
  expect(w.wagesPaid).toBe(0)
  sim.step(1)
  expect(w.wagesPaid).toBe(day)
  // Půl dne práce se zaplatí i po zbourání.
  sim.step(6000)
  sim.execute({ type: 'remove', id: ids[0] })
  sim.step(6000)
  expect(w.wagesPaid).toBe(day * 2 - 450)
})

test('vytížení ukáže rentgen jako úzké hrdlo a zablokovanou stanici před ním', () => {
  const sim = new Sim({ data: withData((d) => { d.beepShare = 0 }), contracts: [makeContract('regional', 0, { passengers: 80, alarm: 0 })] })
  const ids = sim.build(basicLine)
  sim.step(6000)
  const load = (kind: string) => sim.world.objects.get(ids[basicLine.findIndex(([k]) => k === kind)])!
  expect(load('xray').working).toBeGreaterThan(0.9)
  expect(load('deposit').blocked).toBeGreaterThan(0.3)
  expect(load('frame').working).toBeLessThan(0.5)
})

test('čekání na boxy je ve stavu cestujícího', () => {
  const sim = new Sim({ data: withData((d) => { d.traysStart = 0 }) })
  sim.build(basicLine)
  sim.step(1500)
  const p = sim.world.people.f
  expect([...Array(sim.world.people.hi).keys()].filter((i) => p.state[i] === State.WAIT_TRAYS)).toHaveLength(2)
})
