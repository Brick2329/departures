import { describe, expect, it } from 'vitest'
import { AIRPORTS, dataFor, modeOf, modes } from '../src/data/modes.ts'
import { gameData } from '../src/data/game.ts'
import { basicLine } from '../src/data/layouts.ts'
import { describe as slotInfo, SLOTS } from '../src/worker/slots.ts'
import { Sim } from '../src/sim/sim.ts'

describe('režimy a uložené pozice', () => {
  it('režim se pozná zpátky z uložené hry', () => {
    for (const m of modes) {
      const d = dataFor(m.id)
      expect(modeOf(m.id === 'free', d.unlockAll)).toBe(m.id)
    }
    // Společná data se tím nesmí změnit.
    expect(gameData.unlockAll).toBe(0)
  })

  it('popis pozice odpovídá hře', () => {
    const sim = new Sim({ sandbox: false, data: dataFor('career') })
    const w = sim.world
    w.name = AIRPORTS[0]
    for (const [kind, x, y, rot, flip] of basicLine) sim.execute({ type: 'place', kind, x, y, rot, flip })
    for (let k = 0; k < 200; k++) sim.step()
    const s = slotInfo(SLOTS[1], w, 123)
    expect(s).toMatchObject({ slot: SLOTS[1], name: AIRPORTS[0], at: 123, money: w.money })
  })
})
