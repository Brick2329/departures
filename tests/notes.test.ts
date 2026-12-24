import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { basicLine, securedLine, type Placement } from '../src/data/layouts.ts'
import { deserialize, serialize } from '../src/sim/save.ts'
import { Sim } from '../src/sim/sim.ts'
import { Alert, Stage, State, type GameObject } from '../src/sim/state.ts'
import { audit, runUntil, withData } from './helpers.ts'

const quiet = withData((d) => { d.beepShare = 0 })
const only = (sim: Sim, kind: GameObject['kind']) => sim.world.ofKind(kind)[0]
const place = (sim: Sim, ...[kind, x, y, rot, flip]: Placement) => {
  const r = sim.execute({ type: 'place', kind, x, y, rot, flip })
  if (!r.ok) throw new Error(`${kind}: ${r.error}`)
  return sim.world.objects.get(r.id)!
}

test('druhý gate stejné společnosti bez pásu kufrů nedostane žádný let', () => {
  const sim = new Sim({ seed: 2, data: quiet })
  sim.build(basicLine)
  const w = sim.world
  const [second, first] = w.ofKind('gate')
  sim.execute({ type: 'assign', id: second.id, airline: 0 })
  expect([first.fed, second.fed]).toEqual([true, false])
  runUntil(sim, () => {
    for (const f of w.flights.values()) expect(f.gate).toBe(first.id)
    return w.stats.departed === 3
  }, 60_000)
  expect(second.flight).toBe(-1)
  expect(audit(sim)).toEqual([])
})

test('ze dvou vratných bodů pracují oba nosiči', () => {
  const sim = new Sim({ seed: 4, data: quiet, contracts: [makeContract('holiday', 0, { alarm: 0 })] })
  sim.build([...basicLine, ['returns', 4, 2]])
  const [a, b] = sim.world.ofKind('returns')
  const carried = new Map([[a.id, 0], [b.id, 0]])
  runUntil(sim, () => {
    for (const r of [a, b]) if (r.porter!.load > 0) carried.set(r.id, carried.get(r.id)! + 1)
    return sim.world.stats.departed === 2
  }, 60_000)
  const [least, most] = [...carried.values()].sort((x, y) => x - y)
  expect(least).toBeGreaterThan(most / 3)
  expect(audit(sim)).toEqual([])
})

test('přepážka otočí svůj pás tam, kam hráč napojí další, lidé přistupují pořád ze stejné strany', () => {
  const sim = new Sim()
  const c = place(sim, 'counter', 4, 6)
  expect(c.rot).toBe(0)
  const people = [...c.spots].sort()
  const left = place(sim, 'belt', 3, 6, 2)
  expect(c.rot).toBe(2)
  expect([...c.spots].sort()).toEqual(people)
  sim.execute({ type: 'remove', id: left.id })
  place(sim, 'belt', 6, 6, 0)
  expect(c.rot).toBe(0)
  expect([...c.spots].sort()).toEqual(people)
})

test('kufr z přepážky odjede i do pásu, který vede dozadu od pultu', () => {
  const sim = new Sim({ data: quiet, contracts: [makeContract('regional', 0, { bagShare: 100, alarm: 0 })] })
  // Přepážka stojí o řadu výš než v základní lince a pás za ní vede kolmo.
  sim.build(basicLine.filter(([k, x, y]) => k !== 'counter' && !(k === 'belt' && y === 12 && x === 4)))
  place(sim, 'counter', 3, 9, 0, true)
  place(sim, 'belt', 4, 11, 1)
  place(sim, 'belt', 4, 12, 0)
  runUntil(sim, () => sim.world.stats.departed === 1, 30_000)
  expect(audit(sim)).toEqual([])
})

test('tunel nahradí pás před stěnou a vjede se do něj i ze zatáčky', () => {
  const sim = new Sim({ sandbox: false, data: withData((d) => { d.moneyStart = 100_000 }) })
  const w = sim.world
  const start = w.money
  place(sim, 'belt', 9, 3, 0)
  const tunnel = place(sim, 'tunnel', 9, 3)
  expect(w.ofKind('belt')).toHaveLength(0)
  expect(start - w.money).toBe(w.data.objects.tunnel.price)
  const corner = place(sim, 'belt', 9, 2, 1)
  expect(w.cells.next[corner.cell]).toBe(tunnel.cell)
  // Jinou stavbu než pás tunel nenahradí.
  place(sim, 'counter', 8, 7)
  expect(sim.execute({ type: 'place', kind: 'tunnel', x: 9, y: 7 })).toEqual({ ok: false, error: 'occupied' })
})

test('do obchodu se vchází, zákazník nakupuje uvnitř a každý další vypadá jinak', () => {
  const sim = new Sim({ seed: 8, data: quiet, contracts: [makeContract('business', 0, { alarm: 0, shoppers: 100 })] })
  sim.build(securedLine)
  const w = sim.world
  const shop = only(sim, 'shop')
  let inside = 0
  runUntil(sim, () => {
    for (let i = 0; i < w.people.hi; i++) {
      if (!w.people.f.alive[i] || w.people.f.stage[i] !== Stage.SHOP || w.people.f.state[i] !== State.SERVE) continue
      expect(shop.tiles.slice(2)).toContain(w.people.f.tile[i])
      inside++
    }
    return w.stats.departed === 1
  }, 40_000)
  expect(inside).toBeGreaterThan(0)
  expect(audit(sim)).toEqual([])

  const mall = new Sim()
  const looks = [0, 3, 6, 9].map((y) => place(mall, 'shop', 12, y).look)
  expect(looks.sort()).toEqual([0, 1, 2, 3])
})

test('rozdělovač bez filtru pošle na dodatečnou kontrolu jen podezřelé boxy a rentgen nestojí', () => {
  const run = (layout: Placement[]) => {
    const sim = new Sim({ seed: 3, data: quiet, contracts: [makeContract('longhaul', 0, { passengers: 20 })] })
    sim.build(layout.map(([k, x, y, r, f]) => [k, x, y, r, f]))
    const w = sim.world
    const check = w.ofKind('check')[0]
    // Počítadlo se nuluje s každým herním dnem.
    let held = 0
    let before = 0
    runUntil(sim, () => {
      if (check) for (let i = check.cell; i < check.cell + 2; i++) if (w.cells.item[i] >= 0) expect(w.boxes.f.alert[w.cells.item[i]]).toBe(Alert.WAITS)
      const now = only(sim, 'xray').held
      held += Math.max(0, now - before)
      before = now
      return w.stats.departed === 1
    }, 60_000)
    return { ticks: w.tick, held }
  }
  const plain = run(basicLine)
  const checked = run(securedLine)
  expect(plain.held).toBeGreaterThan(1000)
  expect(checked.held).toBe(0)
  expect(checked.ticks).toBeLessThan(plain.ticks)
})

test('kontrola, do které nevede pás z rentgenu, je označená jako nefunkční', () => {
  const sim = new Sim()
  sim.build(basicLine)
  const check = place(sim, 'check', 13, 1)
  expect([check.usable, check.issue]).toEqual([false, 'feed'])
  sim.build([])
  const wired = new Sim()
  wired.build(securedLine)
  expect([only(wired, 'check').usable, only(wired, 'check').issue]).toEqual([true, null])
})

test('hra s novými pravidly se uloží a pokračuje přesně stejně', () => {
  const sim = new Sim({ seed: 5, contracts: [makeContract('longhaul', 0, { passengers: 30 })] })
  sim.build(securedLine)
  sim.step(4000)
  const copy = Sim.from(deserialize(serialize(sim.world)))
  for (const s of [sim, copy]) s.step(4000)
  expect(copy.hash()).toBe(sim.hash())
})

test('rozehraná hra z verze 5 se převede, dokončí rozletěné lety a gate bez pásu už další nedostane', () => {
  const sim = Sim.from(deserialize(readFileSync(new URL('fixtures/save-v5-secured.json', import.meta.url), 'utf8')))
  const w = sim.world
  expect(w.data.unlockAll).toBe(1)
  expect(w.offers.map((c) => c.airline)).toEqual([1, 2, 3])
  expect(audit(sim)).toEqual([])
  const idle = w.ofKind('gate').find((g) => !g.fed)!
  const running = w.flights.size
  expect(running).toBe(2)
  runUntil(sim, () => w.stats.departed >= running + 2, 60_000)
  expect(idle.flight).toBe(-1)
  expect(audit(sim)).toEqual([])
})
