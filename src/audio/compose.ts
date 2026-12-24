import type { Instrument } from './synth.ts'

/** Jeden tón. Časy jsou v dobách. */
export interface Note { at: number; who: Instrument; midi: number; gain: number; length: number }

export interface Track { name: string; bpm: number; beats: number; notes: Note[] }

type Chord = [root: number, shape: keyof typeof SHAPES]
const SHAPES = { maj7: [0, 4, 7, 11, 14], min7: [0, 3, 7, 10, 14], dom9: [0, 4, 7, 10, 14], six: [0, 4, 7, 9, 14], half: [0, 3, 6, 10, 12] }
/** Tóny, po kterých smí jít melodie nad akordem. */
const SCALES: Record<keyof typeof SHAPES, number[]> = { maj7: [0, 2, 4, 7, 9, 11], min7: [0, 2, 3, 5, 7, 10], dom9: [0, 2, 4, 7, 9, 10], six: [0, 2, 4, 7, 9], half: [0, 3, 5, 6, 10] }

interface Style {
  name: string
  bpm: number
  /** Dob v taktu. */
  meter: number
  /** Základní tón a dvě části skladby, akord na takt. */
  key: number
  a: Chord[]
  b: Chord[]
  swing: number
  play: (bar: Bar) => void
  /** Rytmy melodie na dva takty, [doba, délka]. */
  phrases: [number, number][][]
  lead: 'vibes' | 'piano'
}

interface Bar { at: number; chord: Chord; next: Chord; full: boolean; index: number; meter: number; swing: number; key: number; put: (at: number, who: Instrument, midi: number, gain: number, length: number) => void; r: () => number }

function random(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Akord v úzkém rozložení kolem středu klaviatury, aby se ruka mezi akordy moc nehýbala. */
function voicing(key: number, [root, shape]: Chord): number[] {
  return SHAPES[shape].slice(1).map((n) => {
    let m = key + root + n
    while (m > 71) m -= 12
    while (m < 57) m += 12
    return m
  }).sort((x, y) => x - y)
}

function low(key: number, root: number, add = 0): number {
  let m = key + root + add
  while (m > 45) m -= 12
  while (m < 31) m += 12
  return m
}

const comp = (b: Bar, hits: [number, number][], gain: number, who: Instrument = 'piano') => {
  for (const [at, length] of hits) voicing(b.key, b.chord).forEach((m, k) => b.put(at + k * 0.012, who, m, gain * (0.85 + 0.3 * b.r()), length))
}

const STYLES: Style[] = [
  { name: 'Odbavovací hala', bpm: 124, meter: 4, key: 53, swing: 0, lead: 'vibes',
    a: [[0, 'maj7'], [0, 'six'], [2, 'dom9'], [2, 'dom9'], [2, 'min7'], [7, 'dom9'], [0, 'maj7'], [7, 'dom9']],
    b: [[5, 'min7'], [10, 'dom9'], [3, 'maj7'], [3, 'six'], [2, 'half'], [7, 'dom9'], [0, 'maj7'], [7, 'dom9']],
    phrases: [[[0.5, 1], [1.5, 0.5], [2.5, 1.5], [4.5, 0.5], [5, 2]], [[0, 1.5], [2, 0.5], [2.5, 1], [4, 2.5]], [[1, 0.5], [1.5, 0.5], [2, 1], [3.5, 3]]],
    play: (b) => {
      b.put(0, 'bass', low(b.key, b.chord[0]), 0.62, 1.4)
      b.put(1.5, 'bass', low(b.key, b.chord[0], 7), 0.42, 0.45)
      b.put(2, 'bass', low(b.key, b.chord[0], 7), 0.55, 1.4)
      b.put(3.5, 'bass', low(b.key, b.next[0]), 0.4, 0.45)
      comp(b, b.index % 2 ? [[0.5, 0.8], [2, 0.5], [3.5, 1]] : [[0, 1], [1.5, 0.8], [3, 0.8]], 0.2)
      if (!b.full) return
      for (let k = 0; k < 8; k++) b.put(k / 2, 'shaker', 70, k % 2 ? 0.75 : 0.42, 0.2)
      for (const at of [0, 1.5, 2, 3.5]) b.put(at, 'kick', 36, at % 2 ? 0.22 : 0.4, 0.3)
      for (const at of b.index % 2 ? [1, 2.5] : [0, 1.5, 3]) b.put(at, 'rim', 37, 0.4, 0.1)
    } },
  { name: 'Noční linka', bpm: 72, meter: 4, key: 50, swing: 0, lead: 'vibes',
    a: [[0, 'min7'], [8, 'maj7'], [3, 'maj7'], [10, 'dom9']],
    b: [[5, 'min7'], [0, 'min7'], [8, 'maj7'], [7, 'min7']],
    phrases: [[[1, 1.5], [3, 3]], [[0.5, 0.5], [1, 2], [4, 3]], [[2, 1], [3, 1], [5, 2.5]]],
    play: (b) => {
      voicing(b.key, b.chord).slice(0, 3).forEach((m) => b.put(0, 'pad', m, 0.42, 5))
      b.put(0, 'bass', low(b.key, b.chord[0]), 0.5, 3.4)
      const v = voicing(b.key, b.chord)
      for (let k = 0; k < 8; k++) if (k !== 0 || b.full) b.put(k / 2, 'piano', v[[0, 2, 1, 3, 2, 1, 3, 2][k]] + (k % 4 === 3 ? 12 : 0), 0.17 + 0.05 * b.r(), 1.4)
      if (b.full) { b.put(2, 'brush', 38, 0.35, 0.3); b.put(0, 'kick', 36, 0.3, 0.3) }
    } },
  { name: 'Duty free', bpm: 86, meter: 4, key: 51, swing: 0.16, lead: 'piano',
    a: [[2, 'min7'], [7, 'dom9'], [0, 'maj7'], [9, 'min7']],
    b: [[5, 'maj7'], [4, 'min7'], [2, 'min7'], [7, 'dom9']],
    phrases: [[[0.5, 0.5], [1, 0.5], [1.5, 1], [4, 0.5], [4.5, 1.5]], [[2, 0.5], [2.5, 0.5], [3, 2], [6, 1]], [[0, 1], [1.5, 0.5], [2, 2], [5.5, 1.5]]],
    play: (b) => {
      b.put(0, 'bass', low(b.key, b.chord[0]), 0.62, 1.2)
      b.put(1.75, 'bass', low(b.key, b.chord[0]), 0.35, 0.3)
      b.put(2.5, 'bass', low(b.key, b.chord[0], b.index % 2 ? 7 : 12), 0.5, 1)
      comp(b, b.index % 2 ? [[0, 1.6], [2.5, 1.2]] : [[0, 2.4]], 0.19)
      if (!b.full) return
      for (const at of [0, 1.75, 2.5]) b.put(at, 'kick', 36, at === 1.75 ? 0.25 : 0.5, 0.3)
      for (const at of [1, 3]) b.put(at, 'brush', 38, 0.62, 0.3)
      for (let k = 0; k < 8; k++) b.put(k / 2, 'shaker', 70, k % 2 ? 0.35 : 0.6, 0.2)
    } },
  { name: 'Ranní káva', bpm: 138, meter: 3, key: 55, swing: 0.14, lead: 'vibes',
    a: [[0, 'maj7'], [9, 'min7'], [2, 'min7'], [7, 'dom9'], [4, 'min7'], [9, 'min7'], [2, 'min7'], [7, 'dom9']],
    b: [[5, 'maj7'], [5, 'six'], [4, 'min7'], [9, 'min7'], [2, 'dom9'], [2, 'min7'], [7, 'dom9'], [7, 'dom9']],
    phrases: [[[0, 2], [2, 1], [3, 2.5]], [[1, 0.5], [1.5, 0.5], [2, 1], [3, 1], [4, 1.5]], [[0, 1], [1, 1], [2, 1], [3, 3]]],
    play: (b) => {
      b.put(0, 'bass', low(b.key, b.chord[0]), 0.6, 1.8)
      if (b.index % 2) b.put(2, 'bass', low(b.key, b.chord[0], 7), 0.42, 0.9)
      comp(b, b.index % 2 ? [[1.5, 1.2]] : [[1, 0.7], [2.5, 0.5]], 0.18)
      if (!b.full) return
      b.put(0, 'ride', 51, 0.7, 0.6); b.put(1, 'ride', 51, 0.5, 0.6); b.put(1.5, 'ride', 51, 0.3, 0.4); b.put(2, 'ride', 51, 0.5, 0.6)
      b.put(1, 'brush', 38, 0.28, 0.3); b.put(2, 'brush', 38, 0.2, 0.3)
      b.put(0, 'kick', 36, 0.32, 0.3)
    } },
]
export const STYLE_COUNT = STYLES.length

/** Složí celou skladbu: úvod, dvakrát A, B, A a dohra. Stejné číslo dá stejnou skladbu. */
export function compose(style: number, seed: number): Track {
  const s = STYLES[style % STYLES.length]
  const r = random(seed * 7919 + style * 104729 + 1)
  const key = s.key + Math.floor(r() * 5) - 2
  const notes: Note[] = []
  const grid = (at: number) => (s.swing && Math.abs((at % 1) - 0.5) < 0.01 ? at + s.swing : at)
  const repeat = (list: Chord[], bars: number) => Array.from({ length: bars }, (_, k) => list[k % list.length])
  const long = Math.max(8, s.a.length)
  // [akordy, hraje rytmika, hraje melodie]
  const parts: [Chord[], boolean, boolean][] = [
    [repeat(s.a, 4), false, false], [repeat(s.a, long), true, true], [repeat(s.a, long), true, true], [repeat(s.b, long), true, true],
    [repeat(s.a, long), true, false], [repeat(s.b, long), true, true], [repeat(s.a, long), true, true], [repeat(s.a, 4), false, false],
  ]
  const chords = parts.flatMap(([c]) => c)
  let index = 0
  for (const [list, full, sings] of parts) {
    // Každý díl má jeden motiv, který se opakuje a obměňuje podle akordu.
    const phrase = s.phrases[Math.floor(r() * s.phrases.length)]
    const shape = phrase.map(() => Math.floor(r() * 3) - 1)
    let step = 3
    list.forEach((chord, k) => {
      const at = index * s.meter
      const put: Bar['put'] = (t, who, midi, gain, length) => {
        // Drobná nepřesnost, aby to neznělo jako stroj. Nikdy před začátek skladby.
        const human = who === 'kick' || who === 'bass' ? 0 : (r() - 0.5) * 0.02
        notes.push({ at: Math.max(0, at + grid(t) + human), who, midi, gain, length })
      }
      s.play({ at, chord, next: chords[index + 1] ?? chord, full, index, meter: s.meter, swing: s.swing, key, put, r })
      // Fráze trvá dva takty, po každé druhé je chvíli ticho.
      if (sings && k % 2 === 0 && k % 8 !== 6) {
        const other = list[(k + 1) % list.length]
        phrase.forEach(([t, length], n) => {
          const over = t >= s.meter ? other : chord
          const scale = SCALES[over[1]]
          step = Math.max(0, Math.min(scale.length * 2 - 1, step + shape[n] + (k % 4 === 2 && n === phrase.length - 1 ? 1 : 0)))
          let midi = key + over[0] + scale[step % scale.length] + 12 * Math.floor(step / scale.length)
          while (midi > 86) midi -= 12
          while (midi < 67) midi += 12
          put(t, s.lead, midi, (s.lead === 'vibes' ? 0.3 : 0.28) * (0.85 + 0.3 * r()), length)
        })
      }
      index++
    })
  }
  // Závěrečný akord se nechá doznít.
  voicing(key, s.a[0]).forEach((m, k) => notes.push({ at: index * s.meter + k * 0.06, who: 'piano', midi: m, gain: 0.22, length: 4 }))
  notes.push({ at: index * s.meter, who: 'bass', midi: low(key, s.a[0][0]), gain: 0.5, length: 3 })
  notes.sort((a, b) => a.at - b.at)
  return { name: s.name, bpm: s.bpm, beats: index * s.meter + 6, notes }
}
