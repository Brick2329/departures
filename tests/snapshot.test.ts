import { expect, test } from 'vitest'
import { stressLines } from '../src/data/layouts.ts'
import { Sim } from '../src/sim/sim.ts'
import { HEADER, STRIDE } from '../src/sim/snapshot.ts'
import { withData } from './helpers.ts'

test('snímek obsahuje všechny lidi i boxy na pásech a buffer se používá znovu', () => {
  const sim = new Sim({ data: withData((d) => { d.map = { width: 40, height: 120, wallX: 20 }; d.traysStart = 200 }) })
  sim.build(stressLines(8))
  sim.step(3000)
  const a = sim.snapshot()
  const s = new Float32Array(a)
  const w = sim.world
  expect(s[0]).toBe(3000)
  expect(s[1]).toBe(w.people.count)
  let onBelts = 0
  for (let i = 0; i < w.cellCount; i++) if (w.cells.item[i] >= 0) onBelts++
  expect(s[2]).toBe(onBelts)
  expect(s[3]).toBe(8)
  for (let i = 0; i < s[1] + s[2] + s[3]; i++) {
    const x = s[HEADER + i * STRIDE + 1]
    const y = s[HEADER + i * STRIDE + 2]
    expect(x >= 0 && x <= 40 && y >= 0 && y <= 120).toBe(true)
  }
  expect(sim.snapshot(a)).toBe(a)
})
