import { expect, test } from 'vitest'
import { gameData } from '../src/data/game.ts'
import type { Kind } from '../src/data/objects.ts'
import { LOOKS } from '../src/render/iso/people.ts'
import { objectModel } from '../src/render/iso/objects.ts'
import { slice } from '../src/render/iso/slice.ts'
import { Track } from '../src/render/tracks.ts'
import { LOOK_COUNT } from '../src/sim/people/look.ts'
import { STRIDE } from '../src/sim/snapshot.ts'

const slices = (kind: Kind, rot = 0, flip = false) => slice(objectModel(kind, 0, 0, rot, flip, { bare: true }).prims, 1.5)

test('řez objektu nezávisí na tom, jestli svítí, aby šly podoby skládat přes sebe', () => {
  for (const kind of ['xray', 'counter', 'frame'] as Kind[]) for (const rot of [0, 1, 2, 3]) for (const flip of [false, true]) {
    const keys = (active: boolean) => slice(objectModel(kind, 0, 0, rot, flip, { bare: true, active, glow: active ? 1 : undefined }).prims, 1.5).pieces.map((p) => p.key)
    expect(keys(true)).toEqual(keys(false))
  }
})

test('kdo stojí před rentgenem nebo za ním, je na správné straně všech jeho dílů', () => {
  // Bez otočení zabírá rentgen pole 0–3 × 0–2. Ve stejném svislém pruhu musí být sousedé vždy před ním nebo za ním.
  const { pieces } = slices('xray')
  const { length, width } = gameData.objects.xray
  for (const p of pieces) {
    if (!p.clip) continue
    const s = (p.clip[0] + p.clip[1]) / 2 / 32
    const behind = Math.max(-s, s) // hloubka zadní hrany půdorysu v tomto pruhu
    const front = Math.min(2 * length - s, 2 * width + s)
    expect(p.key).toBeGreaterThan(behind - 0.6)
    expect(p.key).toBeLessThan(front + 0.6)
  }
})

test('pás je celý pod věcmi, rám stojí nad podlahou', () => {
  for (const rot of [0, 1, 2, 3]) {
    expect(slices('belt', rot).pieces).toEqual([])
    expect(slices('belt', rot).low).not.toBeNull()
    expect(slices('frame', rot).pieces.length).toBeGreaterThan(0)
  }
})

test('simulace zná stejný počet podob, jaký je nakreslený', () => {
  expect(LOOKS).toHaveLength(LOOK_COUNT)
})

test('pohyb naváže tam, kde obraz zrovna je, a nová postava nepřiletí přes mapu', () => {
  const t = new Track()
  const shot = (x: number, y: number) => {
    const s = new Float32Array(STRIDE)
    s.set([5, x, y, 1, 0])
    return s
  }
  t.read(shot(1, 1), 0, 1, 1, 1)
  t.read(shot(2, 1), 0, 1, 2, 1)
  expect([t.x0[5], t.x1[5], t.dir[5]]).toEqual([1, 2, 0])
  t.read(shot(2, 2), 0, 1, 3, 0.5)
  expect([t.x0[5], t.x1[5], t.dir[5]]).toEqual([1.5, 2, 1])
  t.read(shot(20, 9), 0, 1, 4, 0.5)
  expect([t.x0[5], t.y0[5]]).toEqual([20, 9])
  expect(t.stride[5]).toBe(0)
})
