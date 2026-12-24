import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { gameData } from '../src/data/game.ts'
import { basicLine, securedLine, trayLoop } from '../src/data/layouts.ts'
import { deserialize, serialize } from '../src/sim/save.ts'
import { Sim } from '../src/sim/sim.ts'
import { Alert, FILTER_ALERT, Loc, Stage, State } from '../src/sim/state.ts'
import { audit, runUntil, withData } from './helpers.ts'

const quiet = withData((d) => { d.beepShare = 0 })
const id = (sim: Sim, kind: string) => [...sim.world.objects.values()].find((o) => o.kind === kind)!.id

/** Linka s kontrolou na odbočce, filtr posílá podezřelé doleva. */
function secured(alarm: number, beepShare: number, sandbox = true): Sim {
  const sim = new Sim({ seed: 3, sandbox, data: withData((d) => { d.beepShare = beepShare }), contracts: [makeContract('regional', 0, { alarm })] })
  sim.build(securedLine)
  expect(sim.execute({ type: 'filter', id: id(sim, 'splitter'), airline: FILTER_ALERT, out: 2 }).ok).toBe(true)
  return sim
}

test('bez dodatečné kontroly otevře podezřelý box obsluha a rentgen zatím stojí', () => {
  const time = (alarm: number) => {
    const sim = new Sim({ seed: 3, data: quiet, contracts: [makeContract('regional', 0, { alarm })] })
    sim.build(basicLine)
    const ticks = runUntil(sim, () => sim.world.stats.departed === 1, 20_000)
    expect(audit(sim)).toEqual([])
    return ticks
  }
  expect(time(100)).toBeGreaterThan(time(0) + 12 * 20 * 20)
})

test('podezřelé boxy odbočí na kontrolu, ostatní jedou rovně a majitel se dočká všech', () => {
  const sim = secured(40, 0)
  const w = sim.world
  const check = w.objects.get(id(sim, 'check'))!
  let seen = 0
  runUntil(sim, () => {
    if (w.tick % 20 === 0) expect(audit(sim)).toEqual([])
    const b = w.boxes.f
    for (let i = check.cell; i < check.cell + 2; i++) if (w.cells.item[i] >= 0) { seen++; expect(b.alert[w.cells.item[i]]).toBe(Alert.WAITS) }
    for (let i = 0; i < w.boxes.hi; i++) if (b.alive[i]) {
      expect(b.alert[i]).not.toBe(Alert.OPENED)
      if (b.loc[i] === Loc.ZONE) expect(b.alert[i]).toBe(Alert.NONE)
    }
    return w.stats.departed === 3
  }, 40_000)
  expect(seen).toBeGreaterThan(0)
})

test('zbourání kontroly uprostřed provozu nikoho nezasekne', () => {
  const sim = secured(100, 0)
  const w = sim.world
  runUntil(sim, () => [...Array(w.boxes.hi).keys()].filter((i) => w.boxes.f.alive[i] && w.boxes.f.alert[i] === 1).length >= 2, 5000)
  sim.execute({ type: 'remove', id: id(sim, 'check') })
  expect(audit(sim)).toEqual([])
  expect(sim.problems().strandedBoxes).toBe(0)
  runUntil(sim, () => w.stats.departed === 2, 40_000)
  expect(audit(sim)).toEqual([])
})

test('kontrola rovnou na hlavním pásu pustí nepodezřelé věci bez zastavení', () => {
  const run = (alarm: number) => {
    const sim = new Sim({ seed: 3, data: quiet, contracts: [makeContract('regional', 0, { alarm })] })
    sim.build([...basicLine.filter(([k, x, y]) => k !== 'reclaim' && !(k === 'belt' && x === 12 && y === 4)), ['check', 12, 4], ['reclaim', 14, 4, 0, true]].map((p) => p as (typeof basicLine)[number]))
    return runUntil(sim, () => sim.world.stats.departed === 1, 20_000)
  }
  expect(run(100)).toBeGreaterThan(run(0) + 1000)
})

test('po pípnutí jde cestující na ruční prohlídku, bez ní zdrží celý rám', () => {
  const sim = secured(0, 100)
  const w = sim.world
  let searched = 0
  runUntil(sim, () => {
    for (let i = 0; i < w.people.hi; i++) if (w.people.f.alive[i] && w.people.f.stage[i] === Stage.SEARCH && w.people.f.state[i] === State.SERVE) searched++
    return w.stats.departed === 1
  }, 20_000)
  expect(searched).toBe(12 * 12 * 20)
  expect(audit(sim)).toEqual([])

  const frame = w.objects.get(id(sim, 'frame'))!
  sim.execute({ type: 'remove', id: id(sim, 'search') })
  let longest = 0
  runUntil(sim, () => {
    for (const i of frame.slots) if (i >= 0 && w.people.f.state[i] === State.SERVE) longest = Math.max(longest, w.people.f.dur[i])
    return w.stats.departed === 2
  }, 30_000)
  expect(longest).toBe(70 + 400)
  expect(audit(sim)).toEqual([])
})

test('kdo má po kontrole čas, utratí ho v obchodě, a u gatu je včas', () => {
  const play = (freeTime: number) => {
    const sim = new Sim({ seed: 3, data: withData((d) => { d.beepShare = 0; d.freeTime = freeTime }), contracts: [makeContract('business', 0, { alarm: 0, shoppers: 100, passengers: 8 })] })
    sim.build(securedLine)
    runUntil(sim, () => sim.world.stats.departed === 1, 20_000)
    expect(audit(sim)).toEqual([])
    return sim.world
  }
  const rich = play(600)
  const shop = rich.ofKind('shop')[0]
  expect(shop.earned).toBeGreaterThan(8 * 420 * 0.6 - 1)
  expect(rich.salesToday).toBe(shop.earned)
  expect(rich.departures[0].happy).toBe(100)
  expect(rich.reputation).toBe(8)
  // Bez času se nenakupuje a za nespokojené cestující je jen polovina reputace. Odměna za let zůstává.
  const poor = play(10)
  expect(poor.ofKind('shop')[0].earned).toBe(0)
  expect(poor.departures[0].happy).toBe(0)
  expect(poor.reputation).toBe(4)
  expect(poor.departures[0].reward).toBe(rich.departures[0].reward)
})

test('nákup nikdy nezpůsobí, že cestující přijde ke gatu pozdě', () => {
  const sim = new Sim({ seed: 8, data: withData((d) => { d.beepShare = 0 }), contracts: [makeContract('business', 0, { alarm: 0, shoppers: 100 })] })
  sim.build(securedLine)
  const w = sim.world
  const p = w.people.f
  const bought = new Set<number>()
  runUntil(sim, () => {
    for (let i = 0; i < w.people.hi; i++) {
      if (!p.alive[i]) bought.delete(i)
      else if (p.lastShop[i] > 0) { bought.add(i); if (p.state[i] === State.GATE_WAIT) expect(p.late[i]).toBe(0) }
    }
    return w.stats.departed === 2
  }, 40_000)
  expect(w.ofKind('shop')[0].earned).toBeGreaterThan(0)
})

test('typ kontraktu mění vykládání i velikost letu', () => {
  const sim = new Sim({ data: quiet, contracts: [makeContract('holiday')] })
  sim.build(basicLine)
  const w = sim.world
  const deposit = w.ofKind('deposit')[0]
  runUntil(sim, () => deposit.slots.some((i) => i >= 0 && w.people.f.state[i] === State.SERVE), 5000)
  const i = deposit.slots.find((k) => k >= 0)!
  expect(w.people.f.timer[i]).toBeGreaterThan(300)
  expect([...w.flights.values()][0].total).toBe(40)
})

test('vylepšení stojí peníze, bourání je vrátí a víc úrovní už nejde', () => {
  const sim = new Sim({ sandbox: false, data: withData((d) => { d.moneyStart = 60_000 }) })
  const start = sim.world.money
  const r = sim.execute({ type: 'place', kind: 'counter', x: 2, y: 11, rot: 0, flip: true })
  if (!r.ok) throw new Error(r.error)
  const wages = sim.world.wagesPerDay
  expect(sim.execute({ type: 'upgrade', id: r.id }).ok).toBe(true)
  expect(sim.execute({ type: 'upgrade', id: r.id }).ok).toBe(true)
  expect(sim.world.money).toBe(start - 1500 - 1200 - 3500)
  // Samoobsluha nepotřebuje zaměstnance.
  expect(sim.world.wagesPerDay).toBe(wages - 900)
  expect(sim.execute({ type: 'upgrade', id: r.id })).toEqual({ ok: false, error: 'maxLevel' })
  sim.execute({ type: 'remove', id: r.id })
  expect(sim.world.money).toBe(start)
})

test('pás se zrychlí po celém úseku mezi stanicemi a jen ten', () => {
  const sim = new Sim({ data: quiet })
  sim.build(basicLine)
  const w = sim.world
  const at = (x: number, y: number) => w.objects.get(w.objectAt[y * w.width + x])!
  sim.execute({ type: 'upgrade', id: at(5, 12).id })
  expect([4, 5, 6, 7, 8].map((x) => at(x, 12).level)).toEqual([1, 1, 1, 1, 1])
  expect([at(12, 12).level, at(7, 4).level, at(9, 12).level]).toEqual([0, 0, 0])
  expect(w.cells.dur[at(5, 12).cell]).toBe(13)
  runUntil(sim, () => w.stats.departed === 1, 20_000)
  expect(audit(sim)).toEqual([])
})

test('odkládání i vyzvednutí z obou stran obslouží víc lidí najednou', () => {
  const sim = new Sim({ data: withData((d) => { d.beepShare = 0; d.traysStart = 60 }), contracts: [makeContract('regional', 0, { passengers: 40, alarm: 0 })] })
  sim.build(basicLine)
  const w = sim.world
  for (const kind of ['deposit', 'reclaim'] as const) sim.execute({ type: 'upgrade', id: id(sim, kind) })
  const deposit = w.ofKind('deposit')[0]
  expect(deposit.spots).toHaveLength(4)
  let most = 0
  runUntil(sim, () => {
    most = Math.max(most, deposit.slots.filter((i) => i >= 0).length)
    if (w.tick % 50 === 0) expect(audit(sim)).toEqual([])
    return w.stats.departed === 1
  }, 40_000)
  expect(most).toBeGreaterThanOrEqual(3)
})

test('větší letadlo odveze víc lidí a rychlejší rentgen zkrátí kontrolu', () => {
  const sim = new Sim({ data: quiet })
  sim.build(basicLine)
  const w = sim.world
  const gate = w.ofKind('gate').find((g) => g.airline === 0)!
  sim.execute({ type: 'upgrade', id: gate.id })
  sim.execute({ type: 'upgrade', id: gate.id })
  sim.execute({ type: 'upgrade', id: id(sim, 'xray') })
  sim.step(2)
  expect([...w.flights.values()][0].total).toBe(18)
  expect(w.cells.dur[w.ofKind('xray')[0].cell + 1]).toBe(90)
})

test('prázdné boxy se vracejí po pásu samy, žádný se neztratí', () => {
  const sim = new Sim({ seed: 4, data: withData((d) => { d.beepShare = 0; d.reclaimLimit = 1000 }) })
  sim.build([...basicLine, ...trayLoop])
  const w = sim.world
  let riding = 0
  runUntil(sim, () => {
    if (w.tick % 10 === 0) expect(audit(sim)).toEqual([])
    // Nosič nemá co vozit.
    for (const r of w.ofKind('returns')) expect(r.porter!.load).toBe(0)
    for (let i = 0; i < w.boxes.hi; i++) if (w.boxes.f.alive[i] && w.boxes.f.kind[i] === 3) riding++
    return w.stats.departed === 2
  }, 30_000)
  expect(riding).toBeGreaterThan(0)
  // Zbouraný úsek vrátí boxy do oběhu.
  runUntil(sim, () => w.cells.item[w.objects.get(w.objectAt[2 * w.width + 13])!.cell] >= 0, 10_000)
  sim.execute({ type: 'remove', id: w.objectAt[2 * w.width + 13] })
  expect(audit(sim)).toEqual([])
})

test('nové stavby odemyká reputace', () => {
  const sim = new Sim({ sandbox: false, data: withData((d) => { d.moneyStart = 100_000; d.unlockAll = 0 }) })
  const place = () => sim.execute({ type: 'place', kind: 'shop', x: 13, y: 4 })
  expect(place()).toEqual({ ok: false, error: 'reputation' })
  sim.execute({ type: 'grant', money: 0, reputation: gameData.objects.shop.reputation! })
  expect(place().ok).toBe(true)
  // Vratný tunel vede opačně než ostatní průchody.
  sim.execute({ type: 'grant', money: 0, reputation: 1000 })
  expect(sim.execute({ type: 'place', kind: 'chute', x: 10, y: 1, rot: 0 }).ok).toBe(false)
  expect(sim.execute({ type: 'place', kind: 'chute', x: 10, y: 1, rot: 2 }).ok).toBe(true)
})

test('hra se vším novým se uloží a pokračuje přesně stejně', () => {
  const sim = secured(30, 40)
  sim.build([['underpass', 15, 7, 1]])
  for (const kind of ['shop', 'check', 'search', 'deposit', 'counter', 'counter']) sim.execute({ type: 'upgrade', id: id(sim, kind) })
  sim.step(4000)
  const copy = Sim.from(deserialize(serialize(sim.world)))
  expect(copy.hash()).toBe(sim.hash())
  sim.step(3000)
  copy.step(3000)
  expect(copy.hash()).toBe(sim.hash())
  expect(audit(copy)).toEqual([])
})

test('hra z verze 4 se převede a dohraje', () => {
  const w = deserialize(readFileSync(new URL('fixtures/save-v4-basic.json', import.meta.url), 'utf8'))
  const sim = Sim.from(w)
  expect(audit(sim)).toEqual([])
  expect(w.people.count).toBeGreaterThan(0)
  const before = w.stats.departed
  for (let k = 0; k < 40; k++) { sim.step(200); expect(audit(sim)).toEqual([]) }
  expect(w.stats.departed).toBeGreaterThan(before)
  expect(w.mood).toBeGreaterThanOrEqual(0)
})
