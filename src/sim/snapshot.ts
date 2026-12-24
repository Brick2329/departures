import { cellTicks } from './belts/move.ts'
import { Item, Loc, State, type GameObject, type World } from './state.ts'
import { gateSpot } from '../data/gate.ts'
import { gatePosition } from './world/gateroom.ts'
import { accessDir, DX, DY } from './world/geometry.ts'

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
/**
 * Na entitu: id, x, y, stav, vzhled. U věcí na pásu jsou místo stavu příznaky, u nosiče počet boxů.
 * U pracujícího objektu je místo x příznak, jestli zrovna někoho kontroluje, a místo y, jestli na něm leží věc.
 */
export const STRIDE = 5
/** Vzhled člověka: 0–3 = kam se dívá, když stojí, a příznaky. Nad `LOOK_SHIFT` je číslo podoby a tvar kufru. */
export const FACES = 4
export const SITS = 8
/** Kufr k odbavení leží na váze, ne u nohou. */
export const WEIGHS = 16
export const LOOK_SHIFT = 5
export const LOOK_COUNT = 12
export const SHAPE_SHIFT = 9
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
  let o = HEADER

  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i]) continue
    const a = p.tile[i]
    const b = p.to[i]
    const t = a === b ? 0 : p.prog[i] / p.dur[i]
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
    out[o + 4] = poseOf(w, i)
    o += STRIDE
  }

  const c = w.cells
  const ticks = cellTicks(w)
  const b = w.boxes.f
  let boxes = 0
  for (let i = 0; i < w.cellCount; i++) {
    if (c.item[i] < 0) continue
    // Do středu pole jede box směrem, odkud přijel, ze středu směrem pásu.
    const t = c.slow[i] ? scanned(c.prog[i], ticks[c.slow[i]], ticks[0]) : Math.min(1, c.prog[i] / ticks[0]) - 0.5
    const dir = t < 0 ? c.from[i] : c.dir[i]
    out[o] = c.item[i]
    out[o + 1] = (c.tile[i] % width) + 0.5 + DX[dir] * t
    out[o + 2] = Math.floor(c.tile[i] / width) + 0.5 + DY[dir] * t
    const item = c.item[i]
    out[o + 3] = b.screened[item] + b.kind[item] * IS_BAG + (b.airline[item] << AIRLINE_SHIFT)
    const bag = b.kind[item] === Item.BAG
    out[o + 4] = c.dir[i] + (!bag && b.last[item] ? HAS_LUGGAGE : 0) + ((bag ? item % 3 : lookOf(w, b.owner[item])) << LOOK_SHIFT)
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
    const [busy, loaded] = activity(w, x, ticks)
    if (!busy && !loaded) continue
    out[o] = x.id
    out[o + 1] = busy ? 1 : 0
    out[o + 2] = loaded ? 1 : 0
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

/** Úkrok ke své pravé straně, uprostřed kroku největší. */
function aside(out: Float32Array, o: number, dx: number, dy: number, t: number): void {
  const k = (Math.sin(t * Math.PI) * ASIDE) / Math.hypot(dx, dy)
  out[o + 1] -= dy * k
  out[o + 2] += dx * k
}

export function lookOf(w: World, i: number): number {
  return (w.people.f.look[i] >>> 0) % LOOK_COUNT
}

/** Kam se dívá stojící člověk, jestli sedí a kde má kufr. */
function poseOf(w: World, i: number): number {
  const p = w.people.f
  const o = w.objects.get(p.station[i])
  const state = p.state[i]
  let pose = (lookOf(w, i) << LOOK_SHIFT) + ((Math.max(0, p.bag[i]) % 3) << SHAPE_SHIFT)
  if (!o || p.to[i] !== p.tile[i]) return pose
  if (state === State.GATE_WAIT) {
    const spot = gateSpot(p.slot[i])
    return pose + FACES + ((accessDir(o.rot, o.flip) + (spot.look > 0 ? 0 : 2)) % 4) + (spot.sit ? SITS : 0)
  }
  if (state === State.QUEUE && w.chainPos[p.tile[i]] > 0) {
    // Ve frontě se kouká na toho před sebou.
    return pose + FACES + toward(w, p.tile[i], o.chain[w.chainPos[p.tile[i]] - 1])
  }
  if (o.kind === 'counter' && state === State.SERVE && p.bag[i] >= 0) pose += WEIGHS
  for (let d = 0; d < 4; d++) {
    const x = (p.tile[i] % w.width) + DX[d]
    const y = Math.floor(p.tile[i] / w.width) + DY[d]
    if (o.kind !== 'entrance' && x >= 0 && x < w.width && w.objectAt[y * w.width + x] === o.id) return pose + FACES + d
  }
  return pose
}

function toward(w: World, from: number, to: number): number {
  const dx = (to % w.width) - (from % w.width)
  return dx > 0 ? 0 : dx < 0 ? 2 : to > from ? 1 : 3
}

/** Pracuje na objektu někdo a leží na něm věc? Podle toho se rozsvítí rentgen, váha a rám. */
function activity(w: World, o: GameObject, ticks: number[]): [boolean, boolean] {
  const c = w.cells
  const served = () => o.slots.some((i) => i >= 0 && w.people.f.state[i] === State.SERVE)
  if (o.kind === 'frame') return [served(), false]
  if (o.kind === 'gate') return [w.flights.get(o.flight)?.open === true, false]
  if (o.kind === 'counter') {
    return [served(), c.item[o.cell + o.length] >= 0 || o.slots.some((i) => i >= 0 && w.people.f.state[i] === State.SERVE && w.people.f.bag[i] >= 0)]
  }
  if (o.kind === 'xray') for (let i = o.cell; i < o.cell + o.length; i++) if (c.slow[i] && c.item[i] >= 0 && c.prog[i] < ticks[c.slow[i]]) return [true, true]
  return [false, false]
}

/** V rentgenu, tunelu a nakládce věc dojede doprostřed, počká na sken a rychlostí pásu odjede. */
function scanned(prog: number, scanTicks: number, beltTicks: number): number {
  const half = Math.min(beltTicks, scanTicks) / 2
  const left = scanTicks - prog
  if (prog < half) return prog / half / 2 - 0.5
  return left < half ? 0.5 - Math.max(0, left) / half / 2 : 0
}
