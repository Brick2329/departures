import { beltTicks, holdTicks } from './belts/move.ts'
import { Item, Loc, Stage, State, toTicks, type GameObject, type World } from './state.ts'
import { serviceTicks } from './world/level.ts'
import { lookOf } from './people/look.ts'
import { gateSpot } from '../data/gate.ts'
import { gatePosition } from './world/gateroom.ts'
import { direction, DX, DY, accessDir } from './world/geometry.ts'

/** Hlavička: tick, počet lidí, věcí na pásech, nosičů a pracujících objektů. */
export const HEADER = 5
/** Příznaky přičtené ke stavu cestujícího: nemá kam jít, má věci u sebe. */
export const STUCK = 32
export const CARRIES = 64
/** Čeká u odkládání na prázdné boxy. */
export const NEEDS_TRAYS = 128
/** Nese kufr k odbavení. */
export const HAS_BAG = 2048
/** Společnost je u lidí i věcí ve třech bitech od tohoto. */
export const AIRLINE_SHIFT = 8
/** Věc na pásu: 1 = po kontrole, 2 = kufr. */
export const IS_BAG = 2
/** Podezřelý box a prázdný box na cestě zpátky. */
export const IS_ALERT = 4
export const IS_EMPTY = 8
/**
 * Na entitu: id, x, y, stav, vzhled. U věcí na pásu jsou místo stavu příznaky, u nosiče počet boxů.
 * U pracujícího objektu je místo x příznak, jestli zrovna někoho kontroluje. Místo y je 1, když váha váží,
 * a 2 + tvar, když na ní leží kufr právě odbavovaného.
 */
export const STRIDE = 5
/** Vzhled člověka: 0–3 = kam se dívá, když stojí, a příznaky. Nad `LOOK_SHIFT` je číslo podoby. */
export const FACES = 4
export const SITS = 8
/** Kufr k odbavení leží na váze, ne u nohou. */
export const WEIGHS = 16
/** Stojí v rámu s rozpaženýma rukama. */
export const SPREADS = 32
export const LOOK_SHIFT = 6
/** Vzhled věci: 0–3 = směr pásu, dál jestli nese zavazadlo a čí podoba k ní patří. */
export const HAS_LUGGAGE = 4
/** O kolik se vyhne ten, kdo se protahuje kolem jiného (pole). */
const ASIDE = 0.24

/**
 * Zapíše pozice do jednoho bufferu, který jde z workeru předat bez kopírování.
 * Vrácený buffer jde příště předat znovu, nový vznikne, jen když je starý malý.
 * Souřadnice jsou v polích, střed pole má ,5.
 */
export function writeSnapshot(w: World, reuse: ArrayBuffer | null): ArrayBuffer {
  const need = (HEADER + STRIDE * (w.people.count + w.boxes.count + w.ofKind('returns').length + w.objects.size)) * 4
  const buffer = reuse && reuse.byteLength >= need ? reuse : new ArrayBuffer(Math.max(4096, need * 2))
  const out = new Float32Array(buffer)
  const p = w.people.f
  const width = w.width
  const step = toTicks(1 / w.data.walkSpeed)
  let o = HEADER

  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i]) continue
    const a = p.tile[i]
    const b = p.to[i]
    const inFrame = a !== b && p.state[i] === State.SERVE
    const t = a === b ? 0 : inFrame ? pausing(p.prog[i], p.dur[i], step) : p.prog[i] / p.dur[i]
    const ax = a % width
    const ay = Math.floor(a / width)
    out[o] = i
    out[o + 1] = ax + ((b % width) - ax) * t + 0.5
    out[o + 2] = ay + (Math.floor(b / width) - ay) * t + 0.5
    if (p.state[i] === State.GATE_WAIT || p.state[i] === State.BOARD) {
      const [x, y] = gatePosition(w, i)
      out[o + 1] = x
      out[o + 2] = y
    }
    else if (p.side[i] && a !== b) aside(out, o, (b % width) - ax, Math.floor(b / width) - ay, t)
    const stuck = p.state[i] === State.CHOOSE && p.problem[i] > 0
    const carries = p.boxes[i] === 0 || w.boxes.f.loc[p.box0[i]] === Loc.CARRIED
    out[o + 3] = p.state[i] + (stuck ? STUCK : 0) + (carries ? CARRIES : 0) +
      (p.state[i] === State.WAIT_TRAYS ? NEEDS_TRAYS : 0) +
      (p.bag[i] >= 0 ? HAS_BAG : 0) + (p.airline[i] << AIRLINE_SHIFT)
    out[o + 4] = poseOf(w, i) + (inFrame && t === 0.5 ? FACES + SPREADS : 0) + (p.state[i] === State.SERVE && p.stage[i] === Stage.SEARCH ? SPREADS : 0)
    o += STRIDE
  }

  const c = w.cells
  const belt = beltTicks(w)
  const b = w.boxes.f
  let boxes = 0
  for (let i = 0; i < w.cellCount; i++) {
    if (c.item[i] < 0) continue
    // Do středu pole jede box směrem, odkud přijel, ze středu směrem pásu.
    const item = c.item[i]
    const hold = c.slow[i] ? holdTicks(w, i, item) : c.dur[i]
    const t = c.slow[i] ? scanned(c.prog[i], hold, belt) : Math.min(1, c.prog[i] / hold) - 0.5
    const dir = t < 0 ? c.from[i] : c.dir[i]
    out[o] = c.item[i]
    let x = DX[dir] * t
    let y = DY[dir] * t
    if (c.from[i] % 2 !== c.dir[i] % 2 && c.bend[i]) {
      // Obloukem kolem vnitřního rohu pole.
      const angle = ((t + 0.5) * Math.PI) / 2
      const [f, d] = [c.from[i], c.dir[i]]
      x = (DX[d] - DX[f]) * 0.5 + DX[f] * Math.sin(angle) * 0.5 - DX[d] * Math.cos(angle) * 0.5
      y = (DY[d] - DY[f]) * 0.5 + DY[f] * Math.sin(angle) * 0.5 - DY[d] * Math.cos(angle) * 0.5
    }
    out[o + 1] = (c.tile[i] % width) + 0.5 + x
    out[o + 2] = Math.floor(c.tile[i] / width) + 0.5 + y
    out[o + 3] = b.screened[item] + (b.kind[item] === Item.BAG ? IS_BAG : 0) + (b.kind[item] === Item.EMPTY ? IS_EMPTY : 0) + (b.alert[item] ? IS_ALERT : 0) + (b.airline[item] << AIRLINE_SHIFT)
    const bag = b.kind[item] === Item.BAG
    out[o + 4] = (c.bend[i] ? dir : c.dir[i]) + (!bag && b.shape[item] ? HAS_LUGGAGE : 0) + ((bag ? b.shape[item] : lookOf(w, b.owner[item])) << LOOK_SHIFT)
    o += STRIDE
    boxes++
  }
  let porters = 0
  for (const r of w.ofKind('returns')) {
    const h = r.porter
    if (!h) continue
    const t = h.tile === h.to ? 0 : h.prog / h.dur
    const ax = h.tile % width
    const ay = Math.floor(h.tile / width)
    out[o] = r.id
    out[o + 1] = ax + ((h.to % width) - ax) * t + 0.5
    out[o + 2] = ay + (Math.floor(h.to / width) - ay) * t + 0.5
    if (h.tile !== h.to && (w.occupant[h.to] || w.occupant[h.tile])) aside(out, o, (h.to % width) - ax, Math.floor(h.to / width) - ay, t)
    out[o + 3] = h.load
    out[o + 4] = 0
    o += STRIDE
    porters++
  }
  let active = 0
  for (const x of w.objects.values()) {
    const [busy, load] = activity(w, x)
    if (!busy && !load) continue
    out[o] = x.id
    out[o + 1] = busy ? 1 : 0
    out[o + 2] = load
    out[o + 3] = out[o + 4] = 0
    o += STRIDE
    active++
  }
  out[0] = w.tick
  out[1] = w.people.count
  out[2] = boxes
  out[3] = porters
  out[4] = active
  return buffer
}

/** Průchod rámem: dojde doprostřed, chvíli stojí a odejde. */
function pausing(prog: number, dur: number, step: number): number {
  const walk = Math.min(step, dur / 2)
  return prog < walk ? prog / walk / 2 : prog > dur - walk ? 1 - (dur - prog) / walk / 2 : 0.5
}

/** Úkrok ke své pravé straně, uprostřed kroku největší. */
function aside(out: Float32Array, o: number, dx: number, dy: number, t: number): void {
  const k = (Math.sin(t * Math.PI) * ASIDE) / Math.hypot(dx, dy)
  out[o + 1] -= dy * k
  out[o + 2] += dx * k
}

/** Kam se dívá stojící člověk, jestli sedí a kde má kufr. */
function poseOf(w: World, i: number): number {
  const p = w.people.f
  const o = w.objects.get(p.station[i])
  const state = p.state[i]
  let pose = lookOf(w, i) << LOOK_SHIFT
  if (!o || p.to[i] !== p.tile[i]) return pose
  if (state === State.GATE_WAIT) {
    const spot = gateSpot(p.slot[i])
    return pose + FACES + (spot.look === 0 ? 0 : spot.look > 0 ? 1 : 3) + (spot.sit ? SITS : 0)
  }
  if (state === State.QUEUE && w.chainPos[p.tile[i]] > 0) {
    // Ve frontě se kouká na toho před sebou.
    return pose + FACES + direction(w, p.tile[i], o.chain[w.chainPos[p.tile[i]] - 1])
  }
  if (o.kind === 'counter' && state === State.SERVE && p.bag[i] >= 0) pose += WEIGHS
  // V obchodě se kouká na regály.
  if (o.kind === 'shop' && w.objectAt[p.tile[i]] === o.id) return pose + FACES + ((accessDir(o.rot, o.flip) + 2) % 4)
  for (let d = 0; d < 4; d++) {
    const x = (p.tile[i] % w.width) + DX[d]
    const y = Math.floor(p.tile[i] / w.width) + DY[d]
    if (o.kind !== 'entrance' && x >= 0 && x < w.width && w.objectAt[y * w.width + x] === o.id) return pose + FACES + d
  }
  return pose
}

/** Pracuje na objektu někdo a co na něm leží? Podle toho se rozsvítí rentgen, váha a rám. */
export function activity(w: World, o: GameObject): [boolean, number] {
  const c = w.cells
  const p = w.people.f
  if (o.kind === 'gate') return [w.flights.get(o.flight)?.open === true, 0]
  if (o.kind === 'xray') {
    for (let i = o.cell; i < o.cell + o.length; i++) if (c.slow[i] && c.item[i] >= 0 && c.prog[i] < holdTicks(w, i, c.item[i])) return [true, w.boxes.f.alert[c.item[i]] ? 1 : 0]
  } else if (o.kind === 'check') {
    const i = o.cell + o.length - 1
    return [c.item[i] >= 0 && w.boxes.f.alert[c.item[i]] === 1, 0]
  } else if (o.kind === 'frame' || o.kind === 'counter' || o.kind === 'search' || o.kind === 'shop') {
    const i = o.slots.find((k) => k >= 0 && p.state[k] === State.SERVE) ?? -1
    // Rám při pípnutí svítí červeně: buď pošle na prohlídku, nebo zdrží sám.
    if (o.kind === 'frame') return [i >= 0, i >= 0 && (p.beep[i] === 1 || p.dur[i] > serviceTicks(w, o)) ? 1 : 0]
    if (o.kind !== 'counter') return [i >= 0, 0]
    if (i >= 0 && p.bag[i] >= 0) return [true, 2 + w.boxes.f.shape[p.bag[i]]]
    return [i >= 0, c.item[o.cell + o.length] >= 0 ? 1 : 0]
  }
  return [false, 0]
}

/** V rentgenu, tunelu a nakládce věc dojede doprostřed, počká na sken a rychlostí pásu odjede. */
function scanned(prog: number, scanTicks: number, beltTicks: number): number {
  const half = Math.min(beltTicks, scanTicks) / 2
  const left = scanTicks - prog
  if (prog < half) return prog / half / 2 - 0.5
  return left < half ? 0.5 - Math.max(0, left) / half / 2 : 0
}
