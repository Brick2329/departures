import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { basicLine, basicLineAt, branchedLine } from '../src/data/layouts.ts'
import type { GameData } from '../src/data/game.ts'
import type { Kind } from '../src/data/objects.ts'
import { Rng } from '../src/sim/rng.ts'
import { deserialize, SAVE_VERSION, SaveError, serialize } from '../src/sim/save.ts'
import { Sim } from '../src/sim/sim.ts'
import { audit } from './helpers.ts'

test('načtená hra pokračuje přesně stejně jako původní', () => {
  for (const when of [0, 333, 1777, 4801]) {
    const sim = new Sim({ seed: when, sandbox: false })
    const ids = sim.build(branchedLine)
    sim.step(when)
    const copy = Sim.from(deserialize(serialize(sim.world)))
    expect(copy.hash()).toBe(sim.hash())
    for (const s of [sim, copy]) {
      s.step(2500)
      s.execute({ type: 'remove', id: ids[7] })
      s.step(300)
      s.build([branchedLine[7]])
      s.step(4000)
    }
    expect(copy.hash()).toBe(sim.hash())
    expect(audit(copy)).toEqual([])
  }
})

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

test('poškozené, cizí a novější soubory odmítne', () => {
  const good = serialize(new Sim().world)
  for (const bad of ['', 'ahoj', '{}', 'null', '[]', '{"format":"departures","version":1}', '{"format":"departures","version":1,"world":{}}', good.replace(`"version":${SAVE_VERSION}`, '"version":99'), good.slice(0, -50)]) {
    expect(() => deserialize(bad)).toThrow(SaveError)
  }
  expect(deserialize(good).tick).toBe(0)
})

test.each(['basic', 'shared'])('hra z verze 1 se převede na širší stanice a běží dál (%s)', (name) => {
  const text = readFileSync(new URL(`fixtures/save-v1-${name}.json`, import.meta.url), 'utf8')
  const w = deserialize(text)
  const old = (JSON.parse(text) as { world: { money: number; data: GameData; objects: { kind: Kind }[] } }).world
  const sim = Sim.from(w)
  for (const kind of ['counter', 'xray', 'frame'] as Kind[]) {
    for (const o of w.ofKind(kind)) expect(o.tiles.length).toBe(2 * o.length)
  }
  // Co se na nové místo nevešlo, to se vrátilo v penězích.
  const worth = (list: Iterable<{ kind: Kind }>, data: GameData) => [...list].reduce((sum, o) => sum + data.objects[o.kind].price, 0)
  expect(w.money + worth(w.objects.values(), w.data)).toBe(old.money + worth(old.objects, old.data))
  expect(audit(sim)).toEqual([])
  const before = w.stats.departed
  for (let k = 0; k < 40; k++) { sim.step(200); expect(audit(sim)).toEqual([]) }
  if (name === 'basic') expect(w.stats.departed).toBeGreaterThan(before)
  const again = Sim.from(deserialize(serialize(w)))
  expect(again.hash()).toBe(sim.hash())
})

test('hodnotu, kterou starší uložená hra nezná, doplní', () => {
  const file = JSON.parse(serialize(new Sim().world)) as { world: { data: Record<string, unknown> } }
  delete file.world.data.trayPrice
  expect(deserialize(JSON.stringify(file)).data.trayPrice).toBe(100)
})

test.each(Array.from({ length: 24 }, (_, i) => i + 1))('náhodná hra se třemi společnostmi, seed %i', (seed) => {
  let sim = new Sim({ seed, contracts: [0, 1, 2].map((a) => makeContract('regional', a, { bagShare: 60 })) })
  sim.build(seed % 2 ? basicLine : branchedLine)
  const rng = new Rng(seed * 104729)
  const kinds = Object.keys(sim.world.data.objects) as Kind[]
  for (let n = 0; n < 220; n++) {
    sim.step(rng.int(1, 60))
    const w = sim.world
    const ids = [...w.objects.keys()]
    const id = ids.length ? ids[rng.int(0, ids.length - 1)] : 0
    const x = rng.int(0, w.width - 1)
    const y = rng.int(0, w.height - 1)
    const roll = rng.int(0, 19)
    if (roll < 9) sim.execute({ type: 'place', kind: kinds[rng.int(0, kinds.length - 1)], x, y, rot: rng.int(0, 3) })
    else if (roll < 12) sim.execute({ type: 'move', id, x, y, rot: rng.int(0, 3) })
    else if (roll < 13) sim.execute({ type: 'remove', id })
    else if (roll < 14) {
      // Náhodná klikatá fronta od stanice.
      const lane: number[] = [w.objects.get(id)?.spots[0] ?? 0]
      for (let k = rng.int(2, 12); k > 0; k--) lane.push(lane.at(-1)! + [1, -1, w.width, -w.width][rng.int(0, 3)])
      sim.execute({ type: 'lane', id, tiles: lane.slice(1) })
    }
    else if (roll < 17) sim.execute({ type: 'assign', id, airline: rng.int(0, 2) })
    else if (roll < 18) sim.execute({ type: 'filter', id, airline: rng.int(-1, 2), out: rng.int(0, 2) })
    else if (roll < 19 && w.parcels < 4) sim.execute({ type: 'expand', dir: rng.int(0, 3) })
    else sim = Sim.from(deserialize(serialize(w)))
    expect(audit(sim)).toEqual([])
  }
  // Nová linka musí postupně odbavit každého, kdo na letišti zůstal.
  const w = sim.world
  w.contracts = []
  for (const id of [...w.objects.keys()]) sim.execute({ type: 'remove', id })
  for (const g of w.ofKind('gate')) sim.execute({ type: 'assign', id: g.id, airline: -1 })
  // Pás k nakládce vede přes celou šířku. Kdo zůstal pod ním, přejde podjezdem.
  const ids = sim.build(basicLineAt(w.width, w.originX, w.originY).map((p, _, all) =>
    (p[0] === 'belt' && p[1] === w.width - 5 && p[2] === all[0][2] + 1 ? ['underpass', p[1], p[2], 0] : p)))
  // Společnosti se u jediné přepážky střídají: lidé bez ní drží vchod i ostatním.
  for (let round = 0; round < 60 && w.flights.size > 0; round++) {
    for (const id of [ids[0], ids.at(-1)!]) expect(sim.execute({ type: 'assign', id, airline: round % 3 }).ok).toBe(true)
    sim.step(4000)
  }
  expect(w.flights.size).toBe(0)
  expect(w.people.count).toBe(0)
  expect(w.boxes.count).toBe(0)
  expect(audit(sim)).toEqual([])
})
