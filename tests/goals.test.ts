import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { goals, nextRank, rankOf } from '../src/data/goals.ts'
import { basicLine, securedLine, trayLoop } from '../src/data/layouts.ts'
import { dataFor, modeOf } from '../src/data/modes.ts'
import { measure } from '../src/sim/goals.ts'
import { deserialize, serialize } from '../src/sim/save.ts'
import { Sim } from '../src/sim/sim.ts'
import { audit, runUntil } from './helpers.ts'

test('první odlet splní první cíl, vyplatí odměnu a ukáže další', () => {
  const sim = new Sim({ sandbox: false, data: dataFor('career') })
  sim.build(basicLine)
  const w = sim.world
  runUntil(sim, () => w.stats.departed === 1, 30_000)
  const money = w.money - (w.goal > 0 ? goals[0].reward : 0)
  sim.step(20)
  expect(w.goal).toBe(1)
  expect(w.news).toEqual([{ type: 'goal', index: 0 }])
  expect(w.money).toBe(money + goals[0].reward)
})

test('ve volném stavění cíle nejsou', () => {
  const sim = new Sim({ sandbox: true })
  sim.build(basicLine)
  runUntil(sim, () => sim.world.stats.departed === 1, 30_000)
  sim.step(100)
  expect(sim.world.goal).toBe(0)
})

test('konec dne zapíše souhrn, který sedí s provozem', () => {
  const sim = new Sim({ sandbox: false, data: dataFor('open') })
  sim.build(basicLine)
  const w = sim.world
  sim.step(12_000)
  expect(w.history).toHaveLength(1)
  expect(w.history[0]).toMatchObject({ day: 1, boarded: w.stats.boarded, departed: w.stats.departed })
  expect(w.history[0].income).toBeGreaterThan(0)
  expect(w.history[0].wages).toBeGreaterThan(0)
  expect(w.today.boarded).toBe(0)
  expect(w.news.some((n) => n.type === 'day')).toBe(true)
})

test('každá míra cíle jde spočítat a u vratného pásu roste', () => {
  const sim = new Sim({ sandbox: false, data: dataFor('open') })
  sim.build([...basicLine, ...trayLoop])
  for (const g of goals) expect(Number.isFinite(measure(sim.world, g.measure))).toBe(true)
  runUntil(sim, () => sim.world.stats.looped >= 5, 40_000)
  expect(audit(sim)).toEqual([])
})

test('cíle, statistiky a jméno letiště přežijí uložení a hra běží stejně dál', () => {
  const sim = new Sim({ sandbox: false, data: dataFor('open'), seed: 9 })
  sim.build(securedLine)
  sim.world.name = 'Borek'
  sim.step(14_000)
  const copy = Sim.from(deserialize(serialize(sim.world)))
  expect(copy.world.name).toBe('Borek')
  expect(copy.world.goal).toBe(sim.world.goal)
  expect(copy.world.history).toEqual(sim.world.history)
  sim.step(6000)
  copy.step(6000)
  expect(copy.hash()).toBe(sim.hash())
})

test('hra z verze 6 zůstane odemčená a dostane cíle podle toho, co už stihla', () => {
  const w = deserialize(readFileSync(new URL('fixtures/save-v6-secured.json', import.meta.url), 'utf8'))
  expect(modeOf(w.sandbox, w.data.unlockAll)).toBe('open')
  expect(w.stats.sales).toBe(w.ofKind('shop')[0].earned)
  const sim = Sim.from(w)
  const departed = w.stats.departed
  sim.step(100)
  expect(w.goal).toBeGreaterThanOrEqual(departed >= 4 ? 2 : 1)
  sim.step(5000)
  expect(audit(sim)).toEqual([])
})

test('označení letiště roste s cíli', () => {
  expect(rankOf(0)).toBe('Polní letiště')
  expect(rankOf(goals.length)).toBe('Světový uzel')
  expect(nextRank(0)?.at).toBe(3)
  expect(nextRank(goals.length)).toBeNull()
})
