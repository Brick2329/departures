import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { stressLines } from '../src/data/layouts.ts'
import { Sim } from '../src/sim/sim.ts'
import { withData } from './helpers.ts'

test('1000 cestujících: tik i snímek se pohodlně vejdou do 50 ms', () => {
  const count = 32
  const sim = new Sim({
    data: withData((d) => { d.map = { width: 40, height: count * 14, wallX: 20 }; d.traysStart = count * 25 }),
    contracts: [makeContract('regional', 0, { passengers: 80 })],
  })
  sim.build(stressLines(count))
  const w = sim.world
  while (w.people.count < 1000 && w.tick < 40_000) sim.step(20)
  expect(w.people.count).toBeGreaterThanOrEqual(1000)

  const times: number[] = []
  let buffer: ArrayBuffer | null = null
  for (let n = 0; n < 1000; n++) {
    const t = performance.now()
    sim.step()
    buffer = sim.snapshot(buffer)
    times.push(performance.now() - t)
  }
  times.sort((a, b) => a - b)
  const edit = performance.now()
  sim.execute({ type: 'place', kind: 'belt', x: 0, y: 0 })
  sim.step()
  const editMs = performance.now() - edit
  console.log(`lidí ${w.people.count}, boxů ${w.boxes.count}, medián ${times[500].toFixed(2)} ms, p99 ${times[990].toFixed(2)} ms, stavba ${editMs.toFixed(1)} ms`)
  // Rezerva kvůli pomalejším strojům, skutečné hodnoty vypisuje řádek výše.
  expect(times[500]).toBeLessThan(5)
})
