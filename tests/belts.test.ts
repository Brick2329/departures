import { expect, test } from 'vitest'
import { branchedLine, type Placement } from '../src/data/layouts.ts'
import { Sim } from '../src/sim/sim.ts'
import { Loc, type World } from '../src/sim/state.ts'
import { audit, runUntil } from './helpers.ts'

/** Pošle z odkládací zóny skupinu boxů, jako by je vyložil jeden cestující. */
function drop(w: World, deposit: number, owner: number, count: number): number[] {
  const out: number[] = []
  for (let k = 0; k < count; k++) {
    const i = w.boxes.add()
    const b = w.boxes.f
    b.owner[i] = owner
    b.loc[i] = Loc.PENDING
    b.ref[i] = deposit
    b.last[i] = k === count - 1 ? 1 : 0
    w.objects.get(deposit)!.pending.push(i)
    out.push(i)
  }
  return out
}

/** Zapisuje pořadí majitelů, jak projíždějí danou buňkou. */
function passing(sim: Sim, object: number, ticks: number): number[] {
  const w = sim.world
  const out: number[] = []
  let last = -1
  for (let n = 0; n < ticks; n++) {
    sim.step()
    const item = w.cells.item[w.objects.get(object)!.cell]
    if (item >= 0 && item !== last) out.push(w.boxes.f.owner[item])
    last = item
  }
  return out
}

const line: Placement[] = [
  ['deposit', 3, 4], ['belt', 5, 4], ['belt', 6, 4], ['belt', 7, 4], ['belt', 8, 4],
  ['xray', 9, 4], ['belt', 12, 4], ['reclaim', 13, 4],
]

test('box ujede pole za sekundu', () => {
  const sim = new Sim({ contracts: [] })
  const ids = sim.build(line)
  const w = sim.world
  const [box] = drop(w, ids[0], 0, 1)
  runUntil(sim, () => w.boxes.f.ref[box] === w.objects.get(ids[1])!.cell && w.boxes.f.loc[box] === Loc.BELT, 100)
  const ticks = runUntil(sim, () => w.boxes.f.ref[box] === w.objects.get(ids[4])!.cell, 100)
  expect(ticks).toBe(60)
})

test('plný pás zastaví vše před sebou a po uvolnění se rozjede', () => {
  const sim = new Sim({ contracts: [] })
  const ids = sim.build(line.filter(([kind]) => kind !== 'reclaim'))
  const w = sim.world
  // Bez vyzvednutí odkládání není použitelné, proto nejdřív celou linku a pak přerušit.
  const reclaim = sim.build([['reclaim', 13, 4]])[0]
  drop(w, ids[0], 0, 12)
  // Majitel nikdy nepřijde, druhý cestující obsadí druhé místo a třetí už neprojde.
  drop(w, ids[0], 1, 1)
  drop(w, ids[0], 2, 12)
  sim.step(6000)
  const full = [...w.cells.item]
  sim.step(200)
  expect([...w.cells.item]).toEqual(full)
  expect(w.objects.get(ids[0])!.pending.length).toBeGreaterThan(0)

  w.objects.get(reclaim)!.slots[0] = -1
  sim.step(2000)
  expect(w.objects.get(ids[0])!.pending.length).toBe(0)
})

test('spojka střídá vstupy po cestujících a skupiny nemíchá', () => {
  const sim = new Sim({ contracts: [] })
  const ids = sim.build([
    ['deposit', 3, 4], ['belt', 5, 4], ['deposit', 3, 1], ['belt', 5, 1], ['belt', 6, 1, 1],
    ['belt', 6, 2, 1], ['belt', 6, 3, 1], ['merger', 6, 4], ['belt', 7, 4], ['belt', 8, 4],
    ['xray', 9, 4], ['belt', 12, 4], ['reclaim', 13, 4],
  ])
  for (const owner of [0, 2, 4]) drop(sim.world, ids[0], owner, 3)
  for (const owner of [1, 3, 5]) drop(sim.world, ids[2], owner, 3)
  sim.world.data.objects.xray.seconds = 1
  sim.world.data.objects.reclaim.slots = 6
  sim.world.objects.get(ids[12])!.slots = [-1, -1, -1, -1, -1, -1]
  const order = passing(sim, ids[7], 2000)
  expect(order).toHaveLength(18)
  const groups = order.filter((_, i) => i % 3 === 0)
  order.forEach((owner, i) => expect(owner).toBe(groups[Math.floor(i / 3)]))
  groups.forEach((owner, i) => { if (i > 0) expect(owner % 2).not.toBe(groups[i - 1] % 2) })
})

test('rozdělovač použije obě větve a skupinu nerozdělí', () => {
  const sim = new Sim({ seed: 3 })
  const ids = sim.build(branchedLine)
  const w = sim.world
  const reclaims = branchedLine.flatMap(([kind], i) => (kind === 'reclaim' ? [ids[i]] : []))
  const used = new Map(reclaims.map((id) => [id, new Set<number>()]))
  const branch = new Map<number, number>()
  for (let n = 0; n < 40_000; n++) {
    sim.step()
    for (const id of reclaims) {
      // Sleduje se pás zóny: ze zóny si cestující bere věci ještě v tomtéž tiku.
      const item = w.cells.item[w.objects.get(id)!.cell]
      if (item < 0) continue
      const who = w.people.f.look[w.boxes.f.owner[item]]
      expect(branch.get(who) ?? id).toBe(id)
      branch.set(who, id)
      used.get(id)!.add(who)
    }
  }
  // Vytížení větví má být vyrovnané.
  const [a, b] = reclaims.map((id) => used.get(id)!.size)
  expect(a + b).toBeGreaterThan(50)
  expect(Math.abs(a - b)).toBeLessThanOrEqual(2)
})

test('křížení vede dva pásy přes sebe bez propojení', () => {
  const sim = new Sim({ contracts: [] })
  const ids = sim.build([
    ['deposit', 3, 4], ['belt', 5, 4], ['crossing', 6, 4], ['belt', 7, 4], ['belt', 8, 4],
    ['xray', 9, 4], ['belt', 12, 4], ['reclaim', 13, 4],
    ['deposit', 4, 2], ['belt', 6, 2, 1], ['belt', 6, 3, 1], ['belt', 6, 5, 1], ['belt', 6, 6, 1],
    ['belt', 6, 7, 0], ['belt', 7, 7, 0], ['belt', 8, 7, 0], ['xray', 9, 7], ['belt', 12, 7], ['reclaim', 13, 7],
  ])
  const w = sim.world
  const straight = drop(w, ids[0], 0, 3)
  const down = drop(w, ids[8], 1, 3)
  sim.step(3000)
  for (const b of straight) expect(w.boxes.f.ref[b]).toBe(ids[7])
  for (const b of down) expect(w.boxes.f.ref[b]).toBe(ids[18])
})

test('do obyčejného pásu vede jen jeden vstup, spojka přijme tři', () => {
  const inputs = (kind: 'belt' | 'merger') => {
    const sim = new Sim({ contracts: [] })
    const ids = sim.build([['belt', 4, 5, 0], ['belt', 5, 4, 1], ['belt', 5, 6, 3], [kind, 5, 5, 0]])
    const c = sim.world.cells
    const cell = sim.world.objects.get(ids[3])!.cell
    return [c.in0[cell], c.in1[cell], c.in2[cell]].filter((x) => x >= 0).length
  }
  expect(inputs('belt')).toBe(1)
  expect(inputs('merger')).toBe(3)
})

test('zůstane konzistentní i při provozu', () => {
  const sim = new Sim({ seed: 9 })
  sim.build(branchedLine)
  for (let n = 0; n < 10_000; n++) {
    sim.step()
    const errors = audit(sim)
    if (errors.length) expect(errors).toEqual([])
  }
})
