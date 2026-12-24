import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { basicLine, sharedLine } from '../src/data/layouts.ts'
import { feedOf } from '../src/sim/belts/cells.ts'
import { Sim } from '../src/sim/sim.ts'
import { HEADER, SPREADS, STRIDE } from '../src/sim/snapshot.ts'
import { State } from '../src/sim/state.ts'
import { landPrice } from '../src/sim/world/expand.ts'
import { audit, runUntil } from './helpers.ts'

const spots = (sim: Sim, kind: 'entrance' | 'gate' | 'loader') => sim.world.ofKind(kind).map((o) => [o.x, o.y]).sort((a, b) => a[1] - b[1])

test('vstupy stojí od začátku vlevo nahoře, gaty s nakládkou vpravo dole a nic nestojí', () => {
  const sim = new Sim({ sandbox: false })
  expect(spots(sim, 'entrance')).toEqual([[0, 7]])
  expect(spots(sim, 'gate')).toEqual([[17, 2], [17, 8]])
  expect(spots(sim, 'loader')).toEqual([[19, 1], [19, 12]])
  expect(sim.world.money).toBe(sim.world.data.moneyStart)
  // Volný gate nic nedělá a nikoho nezaměstnává.
  sim.step(3000)
  expect(sim.world.flights.size).toBe(0)
  expect(sim.world.wagesPerDay).toBe(0)
})

test('gate vyhrazený společnosti přitáhne její lety a převezme ho i nakládka vedle', () => {
  const sim = new Sim()
  const [first, second] = sim.world.ofKind('gate')
  expect(sim.execute({ type: 'assign', id: second.id, airline: 0 }).ok).toBe(true)
  expect(sim.world.ofKind('loader').map((o) => o.airline)).toEqual([-1, 0])
  expect(first.airline).toBe(-1)
  // Dokud ke gatu nevede pás kufrů od přepážky, žádný let nepřiletí.
  sim.step(200)
  expect(sim.world.flights.size).toBe(0)
  sim.build(basicLine)
  sim.step(200)
  expect([...sim.world.flights.values()].map((f) => f.gate)).toEqual([second.id])
  sim.execute({ type: 'assign', id: second.id, airline: -1 })
  expect(sim.world.ofKind('loader').every((o) => o.airline === -1 && !o.usable)).toBe(true)
})

test('rozšíření posune vstupy a gaty na nový kraj a do stran přidá další', () => {
  const sim = new Sim()
  const counts = () => (['entrance', 'gate', 'loader'] as const).map((k) => sim.world.ofKind(k).length)
  const ids = sim.world.ofKind('gate').map((o) => o.id)
  for (const [dir, expected] of [[0, [1, 2, 2]], [2, [1, 2, 2]], [1, [2, 3, 3]], [3, [3, 4, 4]]] as const) {
    expect(sim.execute({ type: 'expand', dir }).ok).toBe(true)
    expect(counts()).toEqual(expected)
    const w = sim.world
    for (const o of w.ofKind('entrance')) expect(o.x).toBe(0)
    for (const o of [...w.ofKind('gate'), ...w.ofKind('loader')]) expect(o.x + o.length).toBe(w.width)
  }
  // Původní gaty jsou pořád ty samé.
  expect(sim.world.ofKind('gate').map((o) => o.id)).toEqual(expect.arrayContaining(ids))
})

test('po rozšíření za gaty se pás kufrů sám protáhne a linka jede dál', () => {
  for (const dir of [0, 1, 2, 3]) {
    const sim = new Sim({ seed: 4 })
    sim.build(basicLine)
    // Uprostřed provozu, s lidmi v gatu i kufry na pásu.
    sim.step(3500)
    expect(sim.execute({ type: 'expand', dir }).ok).toBe(true)
    expect(audit(sim)).toEqual([])
    const before = sim.world.stats.departed
    runUntil(sim, () => sim.world.stats.departed >= before + 3, 40_000)
    expect(sim.problems().noBagRoute).toBe(0)
    expect(audit(sim)).toEqual([])
  }
})

test('stavba, na jejíž místo přijde při rozšíření nový vstup, zmizí a peníze se vrátí', () => {
  const sim = new Sim({ sandbox: false })
  sim.world.money = 1_000_000
  const placed = [0, 1].map((x) => sim.execute({ type: 'place', kind: 'belt', x, y: 0, rot: 1 }))
  const [gone, kept] = placed.map((r) => (r.ok ? r.id : 0))
  const before = sim.world.money
  const price = landPrice(sim.world, 3)
  sim.execute({ type: 'expand', dir: 3 })
  expect(spots(sim, 'entrance')).toEqual([[0, 7], [0, 14]])
  expect(sim.world.objects.has(gone)).toBe(false)
  expect(sim.world.objects.has(kept)).toBe(true)
  expect(sim.world.money).toBe(before - price + sim.world.data.objects.belt.price)
})

test('v rohu ví pás, odkud do něj věci jedou, a jejich pohyb je plynulý', () => {
  const sim = new Sim({ contracts: [makeContract('regional', 1, { bagShare: 100 })] })
  sim.build(sharedLine)
  const w = sim.world
  const corner = w.objects.get(w.objectAt[1 * w.width + 15])!
  expect([corner.rot, feedOf(w, corner)]).toEqual([0, 3])
  let before = new Map<number, [number, number]>()
  let passed = 0
  for (let n = 0; n < 6000; n++) {
    sim.step()
    const s = new Float32Array(sim.snapshot())
    const now = new Map<number, [number, number]>()
    for (let k = 0, o = HEADER + s[1] * STRIDE; k < s[2]; k++, o += STRIDE) {
      const [x, y] = [s[o + 1], s[o + 2]]
      now.set(s[o], [x, y])
      const old = before.get(s[o])
      if (!old || Math.floor(x) !== 15 || Math.floor(y) !== 1) continue
      passed++
      expect(Math.hypot(x - old[0], y - old[1])).toBeLessThan(0.12)
      // Oblouk nikdy nedojede až do středu ostrého rohu.
      expect(Math.hypot(x - 16, y - 2)).toBeCloseTo(0.5, 2)
    }
    before = now
  }
  expect(passed).toBeGreaterThan(50)
})

test('v rámu se každý zastaví s rozpaženýma rukama aspoň na vteřinu a půl', () => {
  const sim = new Sim({ seed: 2 })
  sim.build(basicLine)
  const w = sim.world
  const still = new Map<number, number>()
  for (let n = 0; n < 8000; n++) {
    sim.step()
    const s = new Float32Array(sim.snapshot())
    for (let k = 0, o = HEADER; k < s[1]; k++, o += STRIDE) {
      if (!(s[o + 4] & SPREADS)) continue
      expect([s[o + 1], s[o + 2]]).toEqual([w.wallX + 0.5, 8.5])
      still.set(s[o], (still.get(s[o]) ?? 0) + 1)
    }
  }
  expect(still.size).toBeGreaterThan(5)
  for (const ticks of still.values()) expect(ticks).toBeGreaterThanOrEqual(30)
})

test('nosič jde přes prázdnou frontu rovně a obchází jen toho, kdo tam opravdu stojí', () => {
  const sim = new Sim({ contracts: [] })
  sim.build(basicLine)
  const w = sim.world
  const [home] = w.ofKind('returns')
  const [zone] = w.ofKind('reclaim')
  const queue = new Set([...w.ofKind('frame')[0].chain, ...w.ofKind('deposit')[0].chain])
  zone.trays += 5
  home.trays -= 5
  let tiles = 0
  let crossed = false
  const h = home.porter!
  runUntil(sim, () => {
    if (h.to !== h.tile && h.prog === 0) { tiles++; crossed ||= queue.has(h.to) }
    return zone.trays === 0
  }, 3000)
  // Z [4, 5] rámem na [10, 8] a zpět nahoru k [14, 5]: šikmo to nejde kratší cestou než 10 kroků.
  expect(tiles).toBeLessThanOrEqual(12)
  expect(crossed).toBe(true)
  expect(audit(sim)).toEqual([])
})

test('nosič a cestující se v rámu nepotkají', () => {
  const sim = new Sim({ seed: 7, contracts: [makeContract('regional', 0, { passengers: 40 })] })
  sim.build(basicLine)
  const w = sim.world
  const frame = w.ofKind('frame')[0]
  const p = w.people.f
  for (let n = 0; n < 12_000; n++) {
    sim.step()
    const h = w.ofKind('returns')[0].porter!
    const inside = h.tile === frame.tiles[0] || h.to === frame.tiles[0]
    if (inside) expect(frame.slots.some((i) => i >= 0 && p.state[i] === State.SERVE)).toBe(false)
  }
})
