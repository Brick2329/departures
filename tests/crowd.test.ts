import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { basicLine, sharedLine, type Placement } from '../src/data/layouts.ts'
import { beltSuitcase, tray } from '../src/render/iso/bags.ts'
import { airlines } from '../src/data/airlines.ts'
import { Sim } from '../src/sim/sim.ts'
import { HEADER, STRIDE } from '../src/sim/snapshot.ts'
import { State } from '../src/sim/state.ts'
import { step } from '../src/sim/world/geometry.ts'
import { audit, runUntil } from './helpers.ts'

test('na základní lince se 40 cestujícími nikdo nikým neprojde', () => {
  const sim = new Sim({ seed: 3, contracts: [makeContract('regional', 0, { passengers: 40, bagShare: 60 })] })
  sim.build(basicLine)
  const w = sim.world
  let nearest = Infinity
  for (let n = 0; n < 12_000; n++) {
    sim.step()
    const p = w.people.f
    for (let i = 0; i < w.people.hi; i++) if (p.alive[i]) expect(p.ghost[i]).toBe(0)
    const s = new Float32Array(sim.snapshot())
    const at: [number, number][] = []
    for (let k = 0; k < s[1]; k++) {
      const [id, x, y] = s.subarray(HEADER + k * STRIDE)
      if (p.state[id] !== State.GATE_WAIT && p.state[id] !== State.BOARD) at.push([x, y])
    }
    for (let a = 0; a < at.length; a++) for (let b = 0; b < a; b++) nearest = Math.min(nearest, Math.hypot(at[a][0] - at[b][0], at[a][1] - at[b][1]))
  }
  expect(nearest).toBeGreaterThan(0.45)
  expect(audit(sim)).toEqual([])
})

test('fronta nikdy nepřehradí průchod', () => {
  // Chodba široká jedno pole vede kolem čela přepážky, fronta v ní vzniknout nesmí.
  const corridor: Placement[] = [['entrance', 0, 5], ['counter', 3, 6, 0, true]]
  for (let x = 1; x < 10; x++) corridor.push(['belt', x, 4])
  for (const x of [1, 2, 5, 6, 7, 8, 9]) corridor.push(['belt', x, 6])
  for (const layout of [corridor, basicLine, sharedLine]) {
    const sim = new Sim()
    sim.build(layout)
    const w = sim.world
    const reach = (blocked: (t: number) => boolean) => {
      const from = w.ofKind('entrance')[0].exit
      const seen = new Set([from])
      for (const t of seen) for (let d = 0; d < 4; d++) {
        const n = step(w, t, d)
        if (n >= 0 && w.walkable[n] && !blocked(n)) seen.add(n)
      }
      return seen
    }
    const all = reach(() => false)
    const free = reach((t) => w.chainOwner[t] !== 0)
    for (const t of all) if (!w.chainOwner[t]) expect(free.has(t)).toBe(true)
    if (layout === corridor) expect(w.ofKind('counter')[0].chain).toEqual([])
  }
})

test('kdo přijde pozdě, stoupne si na konec fronty a pořadí odpovídá tomu, kde kdo stojí', () => {
  const sim = new Sim({ seed: 9, contracts: [makeContract('regional', 0, { passengers: 40 })] })
  sim.build(basicLine)
  const w = sim.world
  let longest = 0
  for (let n = 0; n < 6000; n++) {
    sim.step()
    for (const o of w.objects.values()) {
      if (o.kind === 'gate' || o.queue.length < 2) continue
      longest = Math.max(longest, o.queue.length)
      const places = o.queue.map((i) => w.chainPos[w.people.f.to[i]])
      for (let k = 1; k < places.length; k++) expect(places[k]).toBeGreaterThan(places[k - 1])
    }
  }
  expect(longest).toBeGreaterThan(5)
})

test('úplně ucpané letiště se po uvolnění místa zase rozjede', () => {
  const sim = new Sim({ seed: 4, contracts: [makeContract('regional', 0, { passengers: 40 })] })
  const ids = sim.build(basicLine)
  const frame = basicLine.findIndex(([k]) => k === 'frame')
  sim.execute({ type: 'remove', id: ids[frame] })
  sim.step(8000)
  expect(audit(sim)).toEqual([])
  sim.build([basicLine[frame]])
  runUntil(sim, () => sim.world.stats.departed === 1, 40_000)
  expect(audit(sim)).toEqual([])
})

test('věc na pásu je při kreslení jeden celek, aby ji nepřekryl další pás', () => {
  for (const rot of [0, 1, 2, 3]) {
    expect(beltSuitcase(0.8, 0.5, 0.27, rot, 2, airlines[0]).prims).toHaveLength(1)
    expect(tray(0.8, 0.5, 0.27, rot, { type: 'backpack', variant: 0, airline: airlines[0] }).prims).toHaveLength(1)
  }
})
