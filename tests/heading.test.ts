import { expect, test } from 'vitest'
import { makeContract } from '../src/data/contracts.ts'
import { sharedLine } from '../src/data/layouts.ts'
import { heading } from '../src/render/iso/heading.ts'
import { Sim } from '../src/sim/sim.ts'
import { HEADER, STRIDE } from '../src/sim/snapshot.ts'

test('při úhlopříčné chůzi se postava nepřeklápí', () => {
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let before = 0; before < 4; before++) {
    let dir = heading(before, sx * 0.1, sy * 0.1)
    const first = dir
    for (let n = 0; n < 50; n++) {
      const noise = n % 2 ? 1e-5 : -1e-5
      dir = heading(dir, sx * (0.1 + noise), sy * (0.1 - noise))
      expect(dir).toBe(first)
    }
  }
})

test('rovná chůze otočí postavu hned', () => {
  for (let before = 0; before < 4; before++) {
    expect([heading(before, 0.1, 0), heading(before, 0, 0.1), heading(before, -0.1, 0), heading(before, 0, -0.1)]).toEqual([0, 1, 2, 3])
  }
})

test('ve skutečné hře se nikdo neotočí tam a zpátky během čtvrt sekundy', () => {
  const sim = new Sim({ seed: 3, contracts: [makeContract('regional', 0), makeContract('regional', 1)] })
  sim.build(sharedLine)
  const seen = new Map<number, { x: number; y: number; naive: number; dir: number; turns: [number, number][] }>()
  let flips = 0
  let naiveFlips = 0
  for (let n = 0; n < 8000; n++) {
    sim.step()
    const s = new Float32Array(sim.snapshot())
    for (let k = 0; k < s[1]; k++) {
      const [id, x, y] = s.subarray(HEADER + k * STRIDE)
      const e = seen.get(id)
      if (!e || Math.abs(x - e.x) + Math.abs(y - e.y) > 1) { seen.set(id, { x, y, naive: 0, dir: 0, turns: [] }); continue }
      const dx = x - e.x
      const dy = y - e.y
      e.x = x
      e.y = y
      if (Math.abs(dx) + Math.abs(dy) < 0.001) continue
      const naive = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3
      if (naive !== e.naive) naiveFlips++
      e.naive = naive
      const dir = heading(e.dir, dx, dy)
      if (dir === e.dir) continue
      const last = e.turns.at(-1)
      if (last && n - last[0] < 5 && last[1] === dir) flips++
      e.turns.push([n, e.dir])
      e.dir = dir
    }
  }
  const turns = [...seen.values()].reduce((sum, e) => sum + e.turns.length, 0)
  expect(flips).toBe(0)
  expect(naiveFlips).toBeGreaterThan(turns * 2)
})
