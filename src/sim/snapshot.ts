import { cellTicks } from './belts/move.ts'
import { Loc, State, type World } from './state.ts'
import { DX, DY } from './world/geometry.ts'

/** Hlavička: tick, počet lidí, počet boxů na pásech, počet nosičů. */
export const HEADER = 4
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
/** Na entitu: id, x, y, stav. U věcí na pásu jsou místo stavu příznaky, u nosiče počet boxů. */
export const STRIDE = 4

/**
 * Zapíše pozice do jednoho bufferu, který jde z workeru předat bez kopírování.
 * Vrácený buffer jde příště předat znovu, nový vznikne, jen když je starý malý.
 * Souřadnice jsou v polích, střed pole má ,5.
 */
export function writeSnapshot(w: World, reuse: ArrayBuffer | null): ArrayBuffer {
  const need = (HEADER + STRIDE * (w.people.count + w.boxes.count + w.ofKind('returns').length)) * 4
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
    const stuck = p.state[i] === State.CHOOSE && p.problem[i] > 0
    const carries = p.boxes[i] === 0 || w.boxes.f.loc[p.box0[i]] === Loc.CARRIED
    out[o + 3] = p.state[i] + (stuck ? STUCK : 0) + (carries ? CARRIES : 0) +
      (p.state[i] === State.WAIT_TRAYS ? NEEDS_TRAYS : 0) +
      (p.bag[i] >= 0 ? HAS_BAG : 0) + (p.airline[i] << AIRLINE_SHIFT)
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
    out[o + 3] = h.load
    o += STRIDE
    porters++
  }
  out[0] = w.tick
  out[1] = w.people.count
  out[2] = boxes
  out[3] = porters
  return buffer
}

/** V rentgenu, tunelu a nakládce věc dojede doprostřed, počká na sken a rychlostí pásu odjede. */
function scanned(prog: number, scanTicks: number, beltTicks: number): number {
  const half = Math.min(beltTicks, scanTicks) / 2
  const left = scanTicks - prog
  if (prog < half) return prog / half / 2 - 0.5
  return left < half ? 0.5 - Math.max(0, left) / half / 2 : 0
}
