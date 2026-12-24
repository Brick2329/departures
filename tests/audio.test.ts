import { describe, expect, it } from 'vitest'
import { compose, STYLE_COUNT } from '../src/audio/compose.ts'
import { effects, instruments, loops, RATE, type Sound } from '../src/audio/synth.ts'

function check(name: string, s: Sound): void {
  let peak = 0
  let bad = 0
  for (const v of s) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)) }
  expect(bad, `${name} obsahuje neplatné hodnoty`).toBe(0)
  expect(peak, `${name} je ticho`).toBeGreaterThan(0.02)
  expect(peak, `${name} je přebuzené`).toBeLessThanOrEqual(1)
}

describe('zvuky', () => {
  it('jsou slyšet, nejsou přebuzené a končí v tichu', () => {
    for (const [name, make] of Object.entries(effects)) {
      const s = make()
      check(name, s)
      expect(s.length / RATE).toBeLessThan(8)
      expect(Math.abs(s.at(-1)!), `${name} na konci lupne`).toBeLessThan(0.02)
    }
  })

  it('smyčky ruchu na sebe navazují', () => {
    for (const [name, make] of Object.entries(loops)) {
      const s = make()
      check(name, s)
      expect(Math.abs(s[0] - s.at(-1)!), `${name} má slyšitelný šev`).toBeLessThan(0.05)
    }
  })

  it('nástroje mají všechny svoje tóny', () => {
    for (const [name, { notes, make }] of Object.entries(instruments)) for (const n of [notes[0], notes.at(-1)!]) check(`${name} ${n}`, make(n))
  })
})

describe('hudba', () => {
  it('skladby jsou seřazené, v rozsahu nástrojů a ze stejného semínka stejné', () => {
    for (let style = 0; style < STYLE_COUNT; style++) for (const seed of [1, 77, 4096]) {
      const t = compose(style, seed)
      expect(compose(style, seed)).toEqual(t)
      expect(t.notes.length).toBeGreaterThan(100)
      const seconds = (t.beats * 60) / t.bpm
      expect(seconds).toBeGreaterThan(50)
      expect(seconds).toBeLessThan(300)
      let last = 0
      for (const n of t.notes) {
        expect(n.at).toBeGreaterThanOrEqual(last)
        last = n.at
        expect(n.at).toBeLessThan(t.beats)
        expect(n.length).toBeGreaterThan(0)
        expect(n.gain).toBeGreaterThan(0)
        // Vzorek se smí přeladit nejvýš o půl oktávy, jinak zní nepřirozeně.
        expect(Math.min(...instruments[n.who].notes.map((m) => Math.abs(m - n.midi)))).toBeLessThanOrEqual(6)
      }
    }
  })
})
