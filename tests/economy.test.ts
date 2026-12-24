import { audit, runUntil } from './helpers.ts'
import { goals } from '../src/data/goals.ts'
import { dataFor } from '../src/data/modes.ts'
import { expect, test } from 'vitest'
import { airlines } from '../src/data/airlines.ts'
import { gameData } from '../src/data/game.ts'
import { basicLine } from '../src/data/layouts.ts'
import type { Kind } from '../src/data/objects.ts'
import { netWorth } from '../src/sim/economy/economy.ts'
import { Sim } from '../src/sim/sim.ts'

const lineCost = basicLine.reduce((n, [k]) => n + gameData.objects[k].price, 0)
const game = (seed = 1) => new Sim({ seed, sandbox: false, data: dataFor('open') })
const locked = () => new Sim({ seed: 1, sandbox: false, data: dataFor('career') })
const pay = (sim: Sim) => basicLine.map(([kind, x, y, rot, flip]) => {
  if (kind === 'gate') return sim.build([[kind, x, y]])[0]
  const r = sim.execute({ type: 'place', kind, x, y, rot, flip })
  if (!r.ok) throw new Error(`${kind}: ${r.error}`)
  return r.id
})

test('počáteční peníze stačí na základní linku a zbude asi 20 %', () => {
  const sim = game()
  pay(sim)
  expect(sim.world.money).toBe(gameData.moneyStart - lineCost)
  expect(sim.world.money / lineCost).toBeGreaterThan(0.15)
  expect(sim.world.money / lineCost).toBeLessThan(0.3)
  expect(gameData.worthFloor).toBeGreaterThanOrEqual(lineCost)
})

test('základní linka se zaplatí asi za 5 letů i s mzdami', () => {
  for (const seed of [1, 2, 3]) {
    const sim = game(seed)
    pay(sim)
    const w = sim.world
    // Bez odměn za cíle, linka se má uživit sama.
    w.goal = goals.length
    const start = w.money
    // Nezaplacené mzdy se počítají, jako by se platily průběžně.
    runUntil(sim, () => w.money - w.wagesDue / (gameData.dayLength * 20) - start >= lineCost, 60_000)
    expect(w.stats.departed).toBeGreaterThanOrEqual(4)
    expect(w.stats.departed).toBeLessThanOrEqual(6)
  }
})

test('bourání vrátí celou cenu, přesun je zdarma', () => {
  const sim = game()
  const ids = pay(sim)
  const before = sim.world.money
  sim.execute({ type: 'move', id: ids[0], x: 2, y: 9 })
  expect(sim.world.money).toBe(before)
  for (const id of ids) sim.execute({ type: 'remove', id })
  expect(sim.world.ofKind('gate')).toHaveLength(2)
  expect(sim.world.money).toBe(gameData.moneyStart)
})

test('bez peněz nejde stavět, bourat ano', () => {
  const sim = game()
  const ids = pay(sim)
  sim.world.money = -500
  expect(sim.execute({ type: 'place', kind: 'belt', x: 1, y: 1 })).toEqual({ ok: false, error: 'noMoney' })
  expect(sim.execute({ type: 'trays', count: 1 })).toEqual({ ok: false, error: 'noMoney' })
  expect(sim.execute({ type: 'expand', dir: 0 })).toEqual({ ok: false, error: 'noMoney' })
  expect(sim.execute({ type: 'remove', id: ids[9] }).ok).toBe(true)
  expect(sim.world.money).toBeGreaterThan(-500)
  const contract = sim.world.contracts[0].id
  expect(sim.execute({ type: 'endContract', id: contract }).ok).toBe(true)
})

test('po dlouhé nečinnosti jde vždy znovu postavit základní linka', () => {
  const sim = game()
  const ids = pay(sim)
  // Linka bez rámu nic nevydělává, mzdy běží 5 herních dní.
  sim.execute({ type: 'remove', id: ids[basicLine.findIndex(([k]) => k === 'frame')] })
  sim.step(5 * 12_000)
  expect(netWorth(sim.world)).toBe(gameData.worthFloor)
  for (const id of [...sim.world.objects.keys()]) sim.execute({ type: 'remove', id })
  pay(sim)
  runUntil(sim, () => sim.world.stats.departed === 1, 20_000)
})

test('parcela ani boxy nejdou koupit na úkor základní linky', () => {
  const sim = game()
  expect(sim.execute({ type: 'expand', dir: 0 })).toEqual({ ok: false, error: 'reserve' })
  expect(sim.execute({ type: 'trays', count: 60 })).toEqual({ ok: false, error: 'reserve' })
  expect(sim.execute({ type: 'trays', count: 5 }).ok).toBe(true)
  expect(sim.world.money).toBe(gameData.moneyStart - 5 * gameData.trayPrice)
})

test('třídění se odemkne s druhou společností', () => {
  const sim = locked()
  const w = sim.world
  for (const kind of ['merger', 'splitter', 'crossing'] as Kind[]) {
    expect(sim.execute({ type: 'place', kind, x: 1, y: 1 })).toEqual({ ok: false, error: 'locked' })
  }
  pay(sim)
  runUntil(sim, () => w.stats.departed === 2, 30_000)
  const offer = w.offers.find((c) => c.airline !== 0)!
  expect(offer).toBeDefined()
  expect(sim.execute({ type: 'accept', id: offer.id }).ok).toBe(true)
  expect(sim.execute({ type: 'place', kind: 'splitter', x: 1, y: 1 }).ok).toBe(true)
})

test('nabídky společností přibývají s reputací, odemčená hra nabídne hned všechny', () => {
  const sim = locked()
  const w = sim.world
  for (const [reputation, count] of [[0, 0], [60, 1], [160, 2], [500, 3]]) {
    w.reputation = reputation
    w.tick = 12_000 - 1
    sim.step()
    expect(w.offers).toHaveLength(count)
    for (const c of w.offers) {
      expect(airlines[c.airline].reputation).toBeLessThanOrEqual(reputation)
      expect(c.kind).toBe(airlines[c.airline].kind)
    }
  }
  expect(game().world.offers.map((c) => c.airline)).toEqual([1, 2, 3])
})

test('výběrem společnosti u gatu se uzavře smlouva', () => {
  const sim = game()
  const w = sim.world
  const [a, b] = w.ofKind('gate')
  expect(sim.execute({ type: 'assign', id: a.id, airline: 2 }).ok).toBe(true)
  expect(w.contracts.map((c) => c.airline)).toEqual([0, 2])
  expect(w.offers.map((c) => c.airline)).toEqual([1, 3])
  expect(sim.execute({ type: 'assign', id: b.id, airline: 2 }).ok).toBe(true)
  expect(w.contracts).toHaveLength(2)
  // Bez dostatečné reputace zamčená hra společnost nepustí.
  const strict = locked()
  expect(strict.execute({ type: 'assign', id: strict.world.ofKind('gate')[0].id, airline: 3 })).toEqual({ ok: false, error: 'reputation' })
})

test('ukončený kontrakt dokončí ohlášený let a nový už nepošle', () => {
  const sim = game()
  const w = sim.world
  pay(sim)
  sim.step(100)
  sim.execute({ type: 'endContract', id: w.contracts[0].id })
  runUntil(sim, () => w.stats.departed === 1, 20_000)
  sim.step(3000)
  expect(w.flights.size).toBe(0)
  expect(w.people.count).toBe(0)
  // Úvodní kontrakt se musí vrátit do nabídky, jinak by nebylo jak pokračovat.
  expect(w.offers.some((c) => c.kind === 'regional')).toBe(true)
})

test('rozšíření na všechny strany uprostřed provozu nic neztratí', () => {
  const sim = new Sim({ seed: 5 })
  sim.build(basicLine)
  const w = sim.world
  for (const dir of [0, 1, 2, 3, 2, 3]) {
    sim.step(450)
    const { width, height } = w
    expect(sim.execute({ type: 'expand', dir }).ok).toBe(true)
    expect([w.width - width, w.height - height]).toEqual(dir % 2 ? [0, 7] : [10, 0])
    expect(audit(sim)).toEqual([])
    // Stěna je v jednom souvislém sloupci až ke krajům.
    for (let y = 0; y < w.height; y++) {
      const t = y * w.width + w.wallX
      expect(w.objectAt[t] !== 0 || w.walkable[t] === 0).toBe(true)
    }
  }
  runUntil(sim, () => w.stats.departed === 3, 60_000)
  expect(audit(sim)).toEqual([])
})
