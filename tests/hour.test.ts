import { expect, test } from 'vitest'
import { basicLine } from '../src/data/layouts.ts'
import { deserialize, serialize } from '../src/sim/save.ts'
import { Sim } from '../src/sim/sim.ts'
import { audit } from './helpers.ts'

test('hodina hry s načtením každých 10 minut dopadne stejně jako bez něj a vydělá', () => {
  const play = (reload: boolean) => {
    let sim = new Sim({ seed: 11, sandbox: false })
    sim.build(basicLine)
    const start = sim.world.money
    for (let part = 0; part < 6; part++) {
      sim.step(12_000)
      const offer = sim.world.offers.find((c) => c.airline === 0)
      if (part === 2 && offer) sim.execute({ type: 'accept', id: offer.id })
      if (reload) sim = Sim.from(deserialize(serialize(sim.world)))
    }
    expect(audit(sim)).toEqual([])
    expect(sim.world.money).toBeGreaterThan(start + 40_000)
    expect(sim.world.wagesPaid).toBe(6 * sim.world.wagesPerDay)
    return sim.hash()
  }
  expect(play(true)).toBe(play(false))
})
