import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { basicLine } from '../src/data/layouts.ts'
import { deserialize, serialize } from '../src/sim/save.ts'
import { Sim } from '../src/sim/sim.ts'
import { State } from '../src/sim/state.ts'
import { audit, runUntil } from './helpers.ts'

/** Had před rámem na [10, 8]: tři řady nad sebou, od rámu doleva, zpátky a zase doleva. */
const at = (list: [number, number][]) => list.map(([x, y]) => y * 20 + x)
const SNAKE = at([[8, 8], [7, 8], [6, 8], [5, 8], [5, 7], [6, 7], [7, 7], [8, 7], [8, 6], [7, 6], [6, 6], [5, 6]])

function line(passengers = 40): { sim: Sim; frame: number } {
  const sim = new Sim({ seed: 3, contracts: [makeContract('regional', 0, { passengers, boxesMin: 1, boxesMax: 1 })] })
  const ids = sim.build(basicLine)
  return { sim, frame: ids[basicLine.findIndex(([k]) => k === 'frame')] }
}

test('fronta se drží pásek a lidé v ní stojí v pořadí', () => {
  const { sim, frame } = line()
  sim.world.data.objects.frame.seconds = 14
  expect(sim.execute({ type: 'lane', id: frame, tiles: SNAKE })).toEqual({ ok: true, id: frame })
  const w = sim.world
  const p = w.people.f
  const o = w.objects.get(frame)!
  expect(o.chain).toEqual(SNAKE)
  let longest = 0
  for (let n = 0; n < 14_000; n++) {
    sim.step()
    if (n % 20) continue
    const standing = o.queue.filter((i) => p.state[i] === State.QUEUE && p.to[i] === p.tile[i] && SNAKE.includes(p.tile[i]))
    longest = Math.max(longest, standing.length)
    // Kdo je ve frontě dřív, stojí blíž k rámu.
    const places = standing.map((i) => SNAKE.indexOf(p.tile[i]))
    expect(places).toEqual([...places].sort((a, b) => a - b))
    // Mezi páskami není nikdo, kdo do fronty nepatří.
    for (const t of SNAKE) if (w.occupant[t]) expect(p.station[w.occupant[t] - 1]).toBe(frame)
    expect(audit(sim)).toEqual([])
  }
  expect(longest).toBeGreaterThanOrEqual(8)
  expect(w.stats.boarded).toBeGreaterThan(20)
})

test('pásky jdou i u přepážky a odkládání, linka s nimi odbaví celý let', () => {
  const { sim } = line(20)
  const w = sim.world
  const counter = w.ofKind('counter')[0]
  const deposit = w.ofKind('deposit')[0]
  expect(sim.execute({ type: 'lane', id: counter.id, tiles: at([[2, 9], [3, 9], [4, 9], [4, 8], [3, 8], [2, 8]]) }).ok).toBe(true)
  expect(sim.execute({ type: 'lane', id: deposit.id, tiles: at([[5, 6], [4, 6], [3, 6]]) }).ok).toBe(true)
  runUntil(sim, () => w.stats.departed === 2, 60_000)
  expect(audit(sim)).toEqual([])
})

test('špatné pásky odmítne a řekne proč', () => {
  const { sim, frame } = line()
  const lane = (tiles: number[], id = frame) => sim.execute({ type: 'lane', id, tiles })
  expect(lane(at([[6, 8], [5, 8]]))).toEqual({ ok: false, error: 'laneStart' })
  expect(lane(at([[8, 8], [6, 8]]))).toEqual({ ok: false, error: 'laneShape' })
  expect(lane(at([[8, 8]]))).toEqual({ ok: false, error: 'laneShape' })
  expect(lane(at([[8, 8], [7, 8], [8, 8]]))).toEqual({ ok: false, error: 'laneShape' })
  // Pole s odkládáním je obsazené.
  expect(lane(at([[8, 8], [8, 7], [8, 6], [8, 5], [8, 4]]))).toEqual({ ok: false, error: 'occupied' })
  // Smyčka kolem vlastního konce: dovnitř by se nikdo nedostal.
  expect(lane(at([[8, 8], [7, 8], [6, 8], [5, 8], [5, 9], [5, 10], [6, 10], [7, 10], [7, 9], [6, 9]]))).toEqual({ ok: false, error: 'laneExit' })
  for (const kind of ['reclaim', 'xray', 'gate'] as const) {
    expect(lane(SNAKE, sim.world.ofKind(kind)[0].id)).toEqual({ ok: false, error: 'laneStart' })
  }
})

test('pásky něco stojí, po odstranění, přesunu i zbourání se peníze vrátí', () => {
  const sim = new Sim({ sandbox: false })
  const w = sim.world
  const r = sim.execute({ type: 'place', kind: 'frame', x: 10, y: 8 })
  if (!r.ok) throw new Error(r.error)
  const start = w.money
  const cost = SNAKE.length * w.data.lanePrice
  const put = () => { sim.execute({ type: 'lane', id: r.id, tiles: SNAKE }); expect(w.money).toBe(start - cost) }
  put()
  put()
  // Do pásek se nestaví.
  expect(sim.execute({ type: 'place', kind: 'belt', x: 6, y: 7 })).toEqual({ ok: false, error: 'occupied' })
  sim.execute({ type: 'lane', id: r.id, tiles: [] })
  expect(w.money).toBe(start)
  put()
  sim.execute({ type: 'move', id: r.id, x: 10, y: 5 })
  expect(w.money).toBe(start)
  expect(w.objects.get(r.id)!.lane).toEqual([])
  sim.execute({ type: 'move', id: r.id, x: 10, y: 8 })
  put()
  sim.execute({ type: 'remove', id: r.id })
  expect(w.money).toBe(start + w.data.objects.frame.price)
  expect(w.laneAt.every((v) => v === 0)).toBe(true)
})

test('pásky přežijí uložení i rozšíření a nakreslit i zrušit jde za provozu', () => {
  const { sim, frame } = line()
  sim.step(4000)
  sim.execute({ type: 'lane', id: frame, tiles: SNAKE })
  expect(audit(sim)).toEqual([])
  sim.step(2000)
  const copy = Sim.from(deserialize(serialize(sim.world)))
  for (const s of [sim, copy]) {
    s.execute({ type: 'expand', dir: 3 })
    expect(s.world.objects.get(frame)!.lane).toEqual(SNAKE.map((t) => t + 7 * 20))
    s.step(3000)
    s.execute({ type: 'lane', id: frame, tiles: [] })
    s.step(3000)
    expect(audit(s)).toEqual([])
  }
  expect(copy.hash()).toBe(sim.hash())
})
