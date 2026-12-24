/** Výroba zvuků po vzorcích. Čisté funkce bez prohlížeče, běží ve vlastním vlákně a jdou testovat. */
export const RATE = 44100
const TAU = Math.PI * 2

export type Sound = Float32Array<ArrayBuffer>

/** Opakovatelný šum, aby hra zněla pokaždé stejně. */
function noise(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13; s >>>= 0
    s ^= s >>> 17
    s ^= s << 5; s >>>= 0
    return s / 2147483648 - 1
  }
}

const make = (seconds: number): Sound => new Float32Array(Math.ceil(seconds * RATE))
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)
/** Rychlý náběh a exponenciální dozvuk, `half` je doba, za kterou zeslábne na desetinu. */
const env = (t: number, attack: number, half: number): number => (t < attack ? t / attack : Math.exp((-2.3 * (t - attack)) / half))

function add(out: Sound, from: number, seconds: number, f: (t: number, i: number) => number): Sound {
  const a = Math.round(from * RATE)
  const n = Math.min(out.length - a, Math.round(seconds * RATE))
  for (let i = 0; i < n; i++) out[a + i] += f(i / RATE, i)
  return out
}

/** Jednoduchá dolní propust prvního řádu. */
function lowpass(x: Sound, cut: (t: number) => number): Sound {
  let y = 0
  for (let i = 0; i < x.length; i++) { y += (1 - Math.exp((-TAU * cut(i / RATE)) / RATE)) * (x[i] - y); x[i] = y }
  return x
}

function highpass(x: Sound, cut: number): Sound {
  const k = 1 - Math.exp((-TAU * cut) / RATE)
  let y = 0
  for (let i = 0; i < x.length; i++) { y += k * (x[i] - y); x[i] -= y }
  return x
}

/** Pásmová propust druhého řádu. */
function band(x: Sound, f: number, q: number): Sound {
  const w = (TAU * f) / RATE
  const a = Math.sin(w) / (2 * q)
  const [b0, a1, a2] = [a / (1 + a), (-2 * Math.cos(w)) / (1 + a), (1 - a) / (1 + a)]
  let [x1, x2, y1, y2] = [0, 0, 0, 0]
  for (let i = 0; i < x.length; i++) {
    const y = b0 * x[i] - b0 * x2 - a1 * y1 - a2 * y2
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y
  }
  return x
}

/** Dozvuk velké haly. Vypočítá se rovnou do zvuku, za běhu pak nic nestojí. */
function hall(x: Sound, wet: number, tail: number, decay = 0.78): Sound {
  const out = new Float32Array(x.length + Math.round(tail * RATE))
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((n) => ({ buf: new Float32Array(n * 2), at: 0, low: 0 }))
  const passes = [225, 556, 441].map((n) => ({ buf: new Float32Array(n * 2), at: 0 }))
  for (let i = 0; i < out.length; i++) {
    const dry = i < x.length ? x[i] : 0
    let v = 0
    for (const c of combs) {
      const y = c.buf[c.at]
      c.low = y * 0.65 + c.low * 0.35
      c.buf[c.at] = dry * 0.17 + c.low * decay
      if (++c.at === c.buf.length) c.at = 0
      v += y
    }
    for (const p of passes) {
      const y = p.buf[p.at]
      p.buf[p.at] = v + y * 0.5
      v = y - v * 0.5
      if (++p.at === p.buf.length) p.at = 0
    }
    out[i] = dry * (1 - wet * 0.4) + v * wet
  }
  return fade(out, 0.05)
}

function fade(x: Sound, seconds: number): Sound {
  const n = Math.min(x.length, Math.round(seconds * RATE))
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n
  return x
}

/** Nastaví nejvyšší výchylku. */
function level(x: Sound, peak: number): Sound {
  let top = 0
  for (const v of x) top = Math.max(top, Math.abs(v))
  if (top > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / top
  return x
}

/** Zvonek letištního rozhlasu: čistý tón s měkkým nárazem. */
const bell = (out: Sound, at: number, midi: number, length: number, gain: number) =>
  add(out, at, length, (t) => gain * env(t, 0.006, length * 0.75) * (Math.sin(TAU * hz(midi) * t) + 0.28 * Math.sin(TAU * hz(midi) * 2 * t) * Math.exp(-5 * t) + 0.1 * Math.sin(TAU * hz(midi) * 3.01 * t) * Math.exp(-9 * t)))

const burst = (out: Sound, at: number, length: number, gain: number, seed: number, half = length * 0.6) => {
  const n = noise(seed)
  return add(out, at, length, (t) => gain * env(t, 0.001, half) * n())
}
/** Tupý úder s klesající výškou. */
const thump = (out: Sound, at: number, f: number, drop: number, half: number, gain: number) =>
  add(out, at, half * 2.5, (t) => gain * env(t, 0.002, half) * Math.sin(TAU * (f * t + (drop / 30) * (1 - Math.exp(-30 * t)))))

/** Krátké zvuky hry. */
export const effects = {
  click: () => level(highpass(thump(burst(make(0.05), 0, 0.012, 0.5, 3), 0, 1500, 500, 0.014, 0.8), 500), 0.35),
  pick: () => level(thump(thump(make(0.09), 0, 760, 200, 0.03, 0.7), 0.028, 1140, 200, 0.03, 0.6), 0.32),
  tab: () => level(lowpass(burst(make(0.12), 0, 0.12, 0.8, 9, 0.05), (t) => 900 + 9000 * t), 0.22),
  turn: () => level(thump(make(0.07), 0, 520, 300, 0.028, 1), 0.35),
  build: () => {
    const out = thump(make(0.34), 0, 88, 120, 0.12, 1)
    lowpass(burst(out, 0, 0.05, 0.6, 21), () => 3200)
    for (const [f, g] of [[1180, 0.16], [1730, 0.1], [2540, 0.06]]) add(out, 0.012, 0.25, (t) => g * env(t, 0.001, 0.07) * Math.sin(TAU * f * t))
    return level(out, 0.6)
  },
  belt: () => {
    const out = make(0.36)
    for (let k = 0; k < 5; k++) { thump(out, k * 0.052, 190 + k * 28, 90, 0.035, 0.8); burst(out, k * 0.052, 0.018, 0.35, 40 + k) }
    return level(lowpass(out, () => 4200), 0.45)
  },
  remove: () => {
    const out = thump(make(0.36), 0, 120, -60, 0.1, 0.8)
    for (let k = 0; k < 7; k++) burst(out, k * 0.03 + (k % 3) * 0.007, 0.05, 0.5 - k * 0.05, 60 + k)
    return level(lowpass(out, (t) => 2600 - 4500 * t), 0.5)
  },
  error: () => level(lowpass(add(add(make(0.32), 0, 0.13, (t) => env(t, 0.005, 0.12) * Math.sign(Math.sin(TAU * 196 * t))), 0.13, 0.18, (t) => env(t, 0.005, 0.15) * Math.sign(Math.sin(TAU * 155.6 * t))), () => 900), 0.4),
  upgrade: () => {
    const out = make(0.9);
    [67, 71, 74, 79].forEach((n, k) => bell(out, k * 0.07, n, 0.55, 0.6))
    return level(hall(out, 0.2, 0.5), 0.45)
  },
  /** Znělka před nástupem. */
  chime: () => {
    const out = make(2.3);
    [[76, 0], [72, 0.42], [67, 0.84]].forEach(([n, at]) => bell(out, at, n, 1.4, 0.8))
    return level(hall(out, 0.42, 1.2, 0.84), 0.5)
  },
  /** Vzlet za stěnou haly, tlumený a vzdálený. */
  depart: () => {
    const out = make(4.4)
    const n = noise(77)
    let whine = 0
    add(out, 0, 4.4, (t) => {
      const swell = Math.sin(Math.PI * Math.min(1, t / 4.4) ** 0.7) ** 2
      whine += (TAU * (520 + 420 * t - 60 * t * t)) / RATE
      return swell * (n() + 0.05 * Math.sin(whine))
    })
    lowpass(lowpass(out, (t) => 160 + 620 * Math.sin(Math.PI * Math.min(1, t / 4.2)) ** 2), () => 1400)
    return fade(level(out, 0.55), 0.6)
  },
  cash: () => {
    const out = make(0.9)
    for (let k = 0; k < 4; k++) burst(out, k * 0.035, 0.02, 0.3, 90 + k)
    bell(out, 0.13, 91, 0.6, 0.7); bell(out, 0.2, 96, 0.65, 0.6)
    return level(highpass(hall(out, 0.15, 0.4), 300), 0.38)
  },
  till: () => { const out = make(0.4); bell(out, 0, 88, 0.3, 0.5); bell(out, 0.055, 93, 0.3, 0.4); return level(out, 0.25) },
  goal: () => {
    const out = make(2.6);
    [[60, 0], [64, 0.12], [67, 0.24], [72, 0.38], [76, 0.38], [79, 0.38], [84, 0.56]].forEach(([n, at]) => {
      add(out, at, 1.7, (t) => 0.3 * env(t, 0.02, 1.1) * [1, 2, 3, 4, 5].reduce((s, h) => s + (Math.sin(TAU * hz(n) * h * t + h) / h) * Math.exp(-t * h * 1.4), 0))
    })
    return level(hall(out, 0.3, 1), 0.55)
  },
  day: () => { const out = make(1.6); bell(out, 0, 79, 1.2, 0.6); bell(out, 0.22, 84, 1.3, 0.5); return level(hall(out, 0.35, 1), 0.35) },
  land: () => {
    const out = thump(make(0.9), 0, 60, 90, 0.3, 1)
    for (let k = 0; k < 6; k++) { thump(out, 0.1 + k * 0.09, 150 + k * 30, 80, 0.05, 0.5); burst(out, 0.1 + k * 0.09, 0.04, 0.3, 120 + k) }
    return level(hall(lowpass(out, () => 3000), 0.15, 0.4), 0.55)
  },
  /** Rám pípl. */
  beep: () => level(add(add(make(0.24), 0, 0.08, (t) => Math.min(1, t * 300, (0.08 - t) * 300) * Math.sin(TAU * 2300 * t)), 0.12, 0.08, (t) => Math.min(1, t * 300, (0.08 - t) * 300) * Math.sin(TAU * 2300 * t)), 0.2),
  /** Rentgen našel něco podezřelého. */
  alert: () => level(add(add(make(0.42), 0, 0.18, (t) => Math.min(1, t * 90, (0.18 - t) * 90) * (Math.sin(TAU * 740 * t) + 0.3 * Math.sin(TAU * 1480 * t))), 0.2, 0.2, (t) => Math.min(1, t * 90, (0.2 - t) * 90) * (Math.sin(TAU * 587 * t) + 0.3 * Math.sin(TAU * 1174 * t))), 0.22),
  scan: () => level(add(make(0.12), 0, 0.12, (t) => Math.sin(Math.PI * t / 0.12) * Math.sin(TAU * (980 + 700 * t) * t)), 0.12),
  /** Kufr dopadl na váhu. */
  thud: () => level(lowpass(burst(thump(make(0.2), 0, 105, 60, 0.07, 1), 0, 0.05, 0.4, 33), () => 1500), 0.4),
  /** Razítko na přepážce. */
  stamp: () => level(lowpass(burst(thump(make(0.12), 0, 240, 200, 0.03, 0.8), 0, 0.03, 0.6, 35), () => 2600), 0.3),
  /** Překlopení písmena na tabuli. */
  flap: () => level(highpass(burst(thump(make(0.03), 0, 900, 400, 0.008, 0.4), 0, 0.02, 0.8, 37, 0.007), 700), 0.16),
}
export type Effect = keyof typeof effects

/** Smyčky prostředí. Konec plynule přechází do začátku. */
export const loops = {
  /** Vzdálený hovor v hale: mnoho hlasů, kterým není rozumět. */
  crowd: () => {
    const seconds = 9
    const out = make(seconds + 1)
    const n = noise(501)
    for (let v = 0; v < 26; v++) {
      const base = 95 + 130 * (n() * 0.5 + 0.5)
      const formant = 380 + 900 * (n() * 0.5 + 0.5)
      const voice = make(seconds + 1)
      let at = n() * 0.5 + 0.5
      while (at < seconds + 0.6) {
        // Slovo má několik slabik a pak pauzu.
        const syllables = 2 + Math.floor((n() * 0.5 + 0.5) * 5)
        for (let k = 0; k < syllables; k++) {
          const length = 0.09 + 0.09 * (n() * 0.5 + 0.5)
          const pitch = base * (1 + 0.12 * n())
          const loud = 0.5 + 0.4 * n()
          add(voice, at, length, (t) => {
            const phase = (t * pitch) % 1
            return loud * Math.sin((Math.PI * t) / length) * ((1 - phase) ** 3 - 0.25)
          })
          at += length + 0.02
        }
        at += 0.25 + 1.1 * (n() * 0.5 + 0.5)
      }
      band(voice, formant, 1.6)
      for (let i = 0; i < out.length; i++) out[i] += voice[i]
    }
    return seam(level(lowpass(hall(out, 0.6, 0, 0.8), () => 1500), 0.5), 1)
  },
  /** Běžící pásy: hukot motoru a rytmus válečků. */
  belts: () => {
    const seconds = 4
    const out = make(seconds + 0.5)
    const n = noise(601)
    add(out, 0, seconds + 0.5, () => n())
    lowpass(lowpass(out, () => 260), () => 420)
    level(out, 0.5)
    add(out, 0, seconds + 0.5, (t) => 0.16 * Math.sin(TAU * 100 * t) + 0.08 * Math.sin(TAU * 150 * t) + 0.05 * Math.sin(TAU * 200 * t + 1))
    for (let k = 0; k * 0.25 < seconds + 0.5; k++) thump(out, k * 0.25, 170 + (k % 2) * 25, 40, 0.03, 0.12)
    return seam(level(out, 0.5), 0.5)
  },
  /** Klid velké budovy, vzduchotechnika a silnice venku. */
  air: () => {
    const seconds = 7
    const out = make(seconds + 1)
    const n = noise(701)
    add(out, 0, seconds + 1, (t) => n() * (1 + 0.2 * Math.sin((TAU * t) / 3.5)))
    lowpass(lowpass(out, () => 380), () => 700)
    return seam(level(highpass(out, 60), 0.5), 1)
  },
}
export type Loop = keyof typeof loops

/** Prolne konec smyčky do jejího začátku se stálou hlasitostí. */
function seam(x: Sound, seconds: number): Sound {
  const n = Math.round(seconds * RATE)
  const out = x.slice(0, x.length - n)
  for (let i = 0; i < n; i++) {
    const k = i / n
    out[i] = out[i] * Math.sqrt(k) + x[out.length + i] * Math.sqrt(1 - k)
  }
  return out
}

/** Nástroje hudby. Nahrají se jen některé tóny, mezi nimi se zvuk přeladí. */
export const instruments = {
  /** Elektrické piano. */
  piano: { notes: [40, 45, 50, 55, 60, 65, 70, 75, 80, 85], make: (m: number) => {
    const f = hz(m)
    const out = make(2.6)
    const bright = Math.max(0.25, 1.5 - (m - 40) / 40)
    add(out, 0, 2.6, (t) => env(t, 0.004, 2.1 - (m - 40) * 0.02) *
      (Math.sin(TAU * f * t + bright * Math.exp(-3.2 * t) * Math.sin(TAU * f * t)) + 0.22 * Math.exp(-14 * t) * Math.sin(TAU * f * 7 * t) * bright))
    return level(hall(out, 0.22, 0.5), 0.5)
  } },
  bass: { notes: [28, 33, 38, 43, 48], make: (m: number) => {
    const f = hz(m)
    const out = make(1.5)
    add(out, 0, 1.5, (t) => env(t, 0.008, 1.1) * (Math.sin(TAU * f * t) + 0.45 * Math.sin(TAU * f * 2 * t) * Math.exp(-3 * t) + 0.2 * Math.sin(TAU * f * 3 * t) * Math.exp(-6 * t)))
    burst(out, 0, 0.02, 0.08, 800 + m)
    return fade(level(lowpass(out, () => 1200), 0.6), 0.1)
  } },
  vibes: { notes: [60, 65, 70, 75, 80, 85, 90], make: (m: number) => {
    const f = hz(m)
    const out = make(2.6)
    add(out, 0, 2.6, (t) => env(t, 0.003, 2) * (1 + 0.22 * Math.sin(TAU * 4.6 * t)) * (Math.sin(TAU * f * t) + 0.2 * Math.sin(TAU * f * 4 * t) * Math.exp(-6 * t)))
    return level(hall(out, 0.4, 0.8), 0.42)
  } },
  pad: { notes: [48, 53, 58, 63, 68, 73], make: (m: number) => {
    const out = make(7)
    for (const d of [-0.07, 0, 0.08]) {
      const f = hz(m + d)
      add(out, 0, 7, (t) => { let s = 0; for (let h = 1; h <= 5; h++) s += Math.sin(TAU * f * h * t + h * d * 9) / (h * h); return s * Math.min(1, t / 1.6, (7 - t) / 2.4) })
    }
    return level(hall(lowpass(out, () => 1500), 0.35, 0.6), 0.32)
  } },
  kick: { notes: [36], make: () => level(thump(make(0.3), 0, 48, 55, 0.13, 1), 0.6) },
  rim: { notes: [37], make: () => level(highpass(burst(thump(make(0.08), 0, 1650, 300, 0.02, 0.9), 0, 0.01, 0.4, 911), 400), 0.3) },
  brush: { notes: [38], make: () => level(highpass(lowpass(burst(make(0.26), 0, 0.26, 1, 913, 0.16), () => 5200), 900), 0.25) },
  shaker: { notes: [70], make: () => {
    const n = noise(915)
    return level(highpass(add(make(0.09), 0, 0.09, (t) => Math.sin(Math.PI * Math.min(1, t / 0.09)) ** 2 * n()), 5000), 0.14)
  } },
  ride: { notes: [51], make: () => {
    const n = noise(917)
    const out = add(make(0.7), 0, 0.7, (t) => env(t, 0.002, 0.4) * (0.5 * n() + [3170, 4310, 5230, 6890].reduce((s, f) => s + 0.18 * Math.sin(TAU * f * t), 0)))
    return level(highpass(out, 3500), 0.13)
  } },
} satisfies Record<string, { notes: number[]; make: (midi: number) => Sound }>
export type Instrument = keyof typeof instruments
