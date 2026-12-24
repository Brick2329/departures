import type { Settings } from '../ui/settings.ts'
import { compose, STYLE_COUNT, type Track } from './compose.ts'
import type { Rendered } from './render.worker.ts'
import { RATE, type Effect, type Instrument, type Loop } from './synth.ts'

/** Nejkratší rozestup stejného zvuku (ms). Při rychlosti 4× by se jinak slily do rachotu. */
const GAP: Partial<Record<Effect, number>> = { beep: 700, alert: 900, scan: 450, thud: 260, stamp: 300, till: 500, flap: 38, chime: 5000, depart: 2500, cash: 400, build: 60, remove: 50, error: 200 }
/** Kolik krátkých zvuků smí hrát naráz. */
const VOICES = 14
/** Na kolik vteřin dopředu se plánuje hudba. Zásek hry ji tak nepřeruší. */
const AHEAD = 1.6
/** Ticho mezi skladbami (s). */
const REST = 9

/** Zvuk hry. Všechno hraje zvukové vlákno prohlížeče, hra mu jen říká kdy. */
export class Audio {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private readonly buses = {} as Record<'music' | 'effects' | 'ambience', GainNode>
  private readonly loops = {} as Record<Loop, GainNode>
  private readonly effects = new Map<string, AudioBuffer>()
  private readonly notes = new Map<string, [number, AudioBuffer][]>()
  private readonly played = new Map<string, number>()
  private voices = 0
  private settings: Settings | null = null
  private track: Track | null = null
  private next = 0
  private startAt = 0
  private style = Math.floor(Math.random() * STYLE_COUNT)
  private ready = false
  private away = false
  /** Prohlížeč pustí zvuk až po prvním klepnutí nebo stisku klávesy. */
  private allowed = false
  private readonly level = { crowd: 0, belts: 0, air: 0 }

  constructor() {
    // Založení zvukového výstupu trvá i třetinu vteřiny, proto hned při načítání, a ne až s prvním klepnutím.
    this.start()
    if (!this.ctx) return
    const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<Rendered | null>) => {
      if (e.data === null) { this.ready = true; worker.terminate(); return }
      this.load(e.data)
    }
    worker.onerror = (e) => { console.warn('Zvuk se nepodařilo připravit.', e.message); worker.terminate() }
    const unlock = () => { this.allowed = true; this.wake() }
    // Některé prohlížeče povolí zvuk až po dokončení klepnutí.
    for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, unlock, true)
    document.addEventListener('visibilitychange', () => { this.away = document.hidden; this.wake() })
    setInterval(() => this.schedule(), 250)
  }

  private start(): void {
    let ctx: AudioContext
    try { ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' }) } catch { return }
    // Omezovač, aby souběh zvuků nikdy nezkreslil.
    const guard = ctx.createDynamicsCompressor()
    guard.threshold.value = -10
    guard.ratio.value = 8
    guard.attack.value = 0.004
    guard.release.value = 0.2
    guard.connect(ctx.destination)
    this.master = ctx.createGain()
    this.master.connect(guard)
    for (const k of ['music', 'effects', 'ambience'] as const) {
      this.buses[k] = ctx.createGain()
      this.buses[k].connect(this.master)
    }
    this.startAt = ctx.currentTime + 1.2
  }

  private load({ group, name, midi, data }: Rendered): void {
    const ctx = this.ctx!
    const buffer = ctx.createBuffer(1, data.length, RATE)
    buffer.copyToChannel(data, 0)
    if (group === 'effect') this.effects.set(name, buffer)
    else if (group === 'note') {
      const list = this.notes.get(name) ?? []
      list.push([midi, buffer])
      this.notes.set(name, list)
    } else {
      const source = ctx.createBufferSource()
      const gain = this.loops[name as Loop] = ctx.createGain()
      source.buffer = buffer
      source.loop = true
      gain.gain.value = 0
      source.connect(gain).connect(this.buses.ambience)
      source.start()
      this.ambience(this.level)
    }
  }

  apply(s: Settings): void {
    const now = this.settings === null
    this.settings = s
    if (!this.ctx) return
    const t = this.ctx.currentTime
    // Ucho vnímá hlasitost zhruba s druhou mocninou.
    const set = (g: GainNode, v: number) => { if (now) g.gain.value = v; else g.gain.setTargetAtTime(v, t, 0.05) }
    set(this.master, s.muted ? 0 : 1.5)
    set(this.buses.music, (s.music / 100) ** 2 * 1.1)
    set(this.buses.effects, (s.effects / 100) ** 2 * 1.6)
    set(this.buses.ambience, (s.ambience / 100) ** 2 * 1.4)
    this.wake()
  }

  /** Ztlumená nebo schovaná hra zvukové vlákno úplně uspí. */
  private wake(): void {
    if (!this.ctx || !this.settings || !this.allowed) return
    const quiet = this.away || this.settings.muted
    if (quiet && this.ctx.state === 'running') void this.ctx.suspend()
    else if (!quiet && this.ctx.state !== 'running') void this.ctx.resume()
  }

  /** `pan` je -1 vlevo až 1 vpravo. */
  play(name: Effect, gain = 1, pan = 0): void {
    const ctx = this.ctx
    const buffer = this.effects.get(name)
    if (!ctx || !buffer || ctx.state !== 'running' || this.settings!.effects === 0 || gain < 0.03 || this.voices >= VOICES) return
    const now = performance.now()
    if (now - (this.played.get(name) ?? -1e9) < (GAP[name] ?? 30)) return
    this.played.set(name, now)
    const source = ctx.createBufferSource()
    source.buffer = buffer
    // Malé rozladění, aby se opakovaný zvuk neokoukal. Znělky zůstávají přesné.
    if (['build', 'belt', 'remove', 'thud', 'stamp', 'flap', 'scan'].includes(name)) source.playbackRate.value = 0.94 + Math.random() * 0.12
    const volume = ctx.createGain()
    volume.gain.value = gain
    const side = ctx.createStereoPanner()
    side.pan.value = Math.max(-0.8, Math.min(0.8, pan))
    source.connect(volume).connect(side).connect(this.buses.effects)
    this.voices++
    source.onended = () => { this.voices--; source.disconnect(); volume.disconnect(); side.disconnect() }
    source.start()
  }

  /** Hlasitost smyček 0–1. */
  ambience(level: Partial<Record<Loop, number>>): void {
    Object.assign(this.level, level)
    if (!this.ctx) return
    for (const [k, v] of Object.entries(this.level) as [Loop, number][]) this.loops[k]?.gain.setTargetAtTime(v, this.ctx.currentTime, 0.6)
  }

  /** Naplánuje tóny, které zazní v příští vteřině. */
  private schedule(): void {
    const ctx = this.ctx
    if (!ctx || !this.ready || ctx.state !== 'running' || this.settings!.music === 0) return
    if (!this.track) {
      this.style = (this.style + 1 + Math.floor(Math.random() * (STYLE_COUNT - 1))) % STYLE_COUNT
      this.track = compose(this.style, 1 + Math.floor(Math.random() * 1e6))
      this.next = 0
      this.startAt = Math.max(this.startAt, ctx.currentTime + 0.3)
    }
    const beat = 60 / this.track.bpm
    const { notes } = this.track
    while (this.next < notes.length && this.startAt + notes[this.next].at * beat < ctx.currentTime + AHEAD) {
      const n = notes[this.next++]
      const at = this.startAt + n.at * beat
      // Co se kvůli dlouhému záseku nestihlo, se přeskočí.
      if (at > ctx.currentTime - 0.05) this.note(ctx, n.who, n.midi, n.gain, at, n.length * beat)
    }
    if (this.next === notes.length) {
      this.startAt += this.track.beats * beat + REST
      this.track = null
    }
  }

  private note(ctx: AudioContext, who: Instrument, midi: number, gain: number, at: number, length: number): void {
    const list = this.notes.get(who)
    if (!list) return
    let best = list[0]
    for (const x of list) if (Math.abs(x[0] - midi) < Math.abs(best[0] - midi)) best = x
    const source = ctx.createBufferSource()
    source.buffer = best[1]
    source.playbackRate.value = 2 ** ((midi - best[0]) / 12)
    const volume = ctx.createGain()
    const from = Math.max(at, ctx.currentTime)
    volume.gain.setValueAtTime(gain, from)
    volume.gain.setValueAtTime(gain, from + length)
    volume.gain.linearRampToValueAtTime(0, from + length + 0.3)
    source.connect(volume).connect(this.buses.music)
    source.onended = () => { source.disconnect(); volume.disconnect() }
    source.start(from)
    source.stop(from + length + 0.32)
  }
}
