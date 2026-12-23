import { expect, test } from 'vitest'
import { gameData } from '../src/data/game.ts'
import { basicLine } from '../src/data/layouts.ts'
import { Sim } from '../src/sim/sim.ts'
import { CARRIES, HEADER, STRIDE, STUCK } from '../src/sim/snapshot.ts'
import { perMinute, Problem, Stage } from '../src/sim/state.ts'
import { audit, runUntil } from './helpers.ts'

test('hodnoty jdou měnit za provozu a neovlivní výchozí data', () => {
  const time = (seconds: number) => {
    const sim = new Sim()
    sim.build(basicLine)
    sim.step(600)
    expect(sim.execute({ type: 'tune', kind: 'xray', field: 'seconds', value: seconds }).ok).toBe(true)
    expect(audit(sim)).toEqual([])
    return runUntil(sim, () => sim.world.stats.departed === 2, 40_000)
  }
  expect(time(2)).toBeLessThan(time(6) * 0.8)
  expect(gameData.objects.xray.seconds).toBe(6)
})

test('počet míst a délka fronty jdou snížit i zvýšit uprostřed provozu', () => {
  const sim = new Sim({ seed: 4 })
  sim.build(basicLine)
  for (const [slots, queue] of [[4, 3], [1, 8], [2, 1], [3, 8]]) {
    sim.step(700)
    for (const kind of ['deposit', 'reclaim'] as const) {
      sim.execute({ type: 'tune', kind, field: 'slots', value: slots })
      sim.execute({ type: 'tune', kind, field: 'queue', value: queue })
    }
    expect(audit(sim)).toEqual([])
  }
  runUntil(sim, () => sim.world.stats.departed === 3, 60_000)
  expect(audit(sim)).toEqual([])
})

test('nesmyslné hodnoty odmítne', () => {
  const sim = new Sim()
  const bad = (field: 'beltSpeed' | 'boxesMax' | 'boxesMin', value: number) =>
    expect(sim.execute({ type: 'tune', kind: null, field, value })).toEqual({ ok: false, error: 'badValue' })
  bad('beltSpeed', 0)
  bad('beltSpeed', NaN)
  bad('beltSpeed', -1)
  bad('boxesMax', 4)
  bad('boxesMin', 0)
  expect(sim.execute({ type: 'tune', kind: 'deposit', field: 'slots', value: 1.5 }).ok).toBe(false)
  expect(sim.execute({ type: 'tune', kind: 'deposit', field: 'slots', value: 0 }).ok).toBe(false)
})

test('chybějící rám je vidět v příčinách i ve snímku', () => {
  const sim = new Sim()
  sim.build(basicLine.filter(([kind]) => kind !== 'frame'))
  sim.step(2000)
  const [b] = sim.blockers()
  expect(b).toMatchObject({ stage: Stage.FRAME, problem: Problem.NO_STATION })
  const s = new Float32Array(sim.snapshot())
  let stuck = 0
  for (let i = 0; i < s[1]; i++) {
    const flags = s[HEADER + i * STRIDE + 3]
    if (flags & STUCK) { stuck++; expect(flags & CARRIES).toBe(0) }
  }
  expect(stuck).toBe(b.count)
})

test('průtok počítá jen poslední minutu', () => {
  const sim = new Sim()
  sim.build(basicLine)
  runUntil(sim, () => sim.world.stats.departed === 1, 20_000)
  const w = sim.world
  expect(perMinute(w.log, w.tick)).toBeGreaterThan(1)
  expect(perMinute(w.log, w.tick)).toBeLessThan(12)
  expect(perMinute(w.log, w.tick + 1200)).toBe(0)
})
