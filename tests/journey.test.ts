import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { basicLine, branchedLine } from '../src/data/layouts.ts'
import { Sim } from '../src/sim/sim.ts'
import { Stage } from '../src/sim/state.ts'
import { audit, runUntil } from './helpers.ts'

test('všech 12 cestujících projde celou cestu a letadlo odletí', () => {
  const sim = new Sim({ contracts: [makeContract('regional', 0, { alarm: 0 })] })
  sim.build(basicLine)
  const w = sim.world
  const seen = new Map<number, number[]>()
  runUntil(sim, () => {
    for (let i = 0; i < w.people.hi; i++) {
      if (!w.people.f.alive[i] || w.people.f.flight[i] !== 1) continue
      // Stejný index může po nástupu dostat někdo další, proto klíčem je i vzhled.
      const stages = seen.get(w.people.f.look[i]) ?? []
      if (stages.at(-1) !== w.people.f.stage[i]) stages.push(w.people.f.stage[i])
      seen.set(w.people.f.look[i], stages)
      // Ke gatu nikdo nejde bez všech svých věcí: sbalené boxy zanikají.
      if (w.people.f.stage[i] === Stage.GATE) expect(w.people.f.boxes[i]).toBe(0)
    }
    return w.stats.departed === 1
  }, 20_000)
  expect(seen.size).toBe(12)
  for (const stages of seen.values()) expect(stages).toEqual([0, 1, 2, 3, 4])
  expect(w.stats.boarded).toBe(12)
  expect(w.boxes.count).toBe(0)
  expect(w.reputation).toBe(12)
  expect(audit(sim)).toEqual([])
})

test('po odletu se ohlásí další let', () => {
  const sim = new Sim()
  sim.build(basicLine)
  runUntil(sim, () => sim.world.stats.departed === 3, 60_000)
  expect(sim.world.stats.boarded).toBe(36)
})

test('cestující přicházejí rovnoměrně během 60 s', () => {
  const sim = new Sim()
  sim.build(basicLine)
  sim.step(20 * 30)
  expect(sim.world.stats.spawned).toBeGreaterThanOrEqual(6)
  expect(sim.world.stats.spawned).toBeLessThanOrEqual(7)
})

test.each([['základní', basicLine], ['rozvětvená', branchedLine]])('%s linka běží 2 hodiny simulace bez zaseknutí', (_, layout) => {
  const sim = new Sim({ seed: 7 })
  sim.build(layout)
  let last = 0
  for (let minute = 0; minute < 120; minute++) {
    sim.step(1200)
    expect(audit(sim)).toEqual([])
    if (minute % 10 === 9) {
      expect(sim.world.stats.departed, `minuta ${minute}`).toBeGreaterThan(last)
      last = sim.world.stats.departed
    }
  }
})

test('stejný seed dá stejný výsledek, jiný seed jiný', () => {
  const run = (seed: number) => {
    const sim = new Sim({ seed })
    const ids = sim.build(branchedLine)
    const hashes: number[] = []
    for (let k = 0; k < 20; k++) {
      sim.step(500)
      if (k === 8) sim.execute({ type: 'remove', id: ids[5] })
      if (k === 9) sim.execute({ type: 'place', kind: 'belt', x: 7, y: 1, rot: 0 })
      hashes.push(sim.hash())
    }
    return hashes
  }
  expect(run(5)).toEqual(run(5))
  expect(run(5)).not.toEqual(run(6))
})
