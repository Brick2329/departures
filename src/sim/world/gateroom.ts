import { gateSpot, pathIn, pathOut, pathPoint } from '../../data/gate.ts'
import { State, type GameObject, type World } from '../state.ts'
import { toMap } from './geometry.ts'

/** Dveře jsou vždy na té krátké stěně, která je dál od hráče. Bližší stěnu by zakryli lidé. */
export function doorAtStart(rot: number): boolean {
  return rot < 2
}

/** Místo v čekárně na souřadnice mapy. */
export function gateToMap(o: Pick<GameObject, 'x' | 'y' | 'rot' | 'flip' | 'length' | 'tiles'>, s: number, v: number): [number, number] {
  const width = o.tiles.length / o.length
  const [x, y] = toMap(o.length, width, o.rot, o.flip, doorAtStart(o.rot) ? s : o.length - s, v)
  return [o.x + x, o.y + y]
}

/** Střed pole mapy v souřadnicích čekárny. */
export function gateLocal(w: World, o: GameObject, tile: number): [number, number] {
  const width = o.tiles.length / o.length
  const x = (tile % w.width) + 0.5 - o.x
  const y = Math.floor(tile / w.width) + 0.5 - o.y
  const u = o.rot === 0 ? x : o.rot === 1 ? y : o.rot === 2 ? o.length - x : o.length - y
  let v = o.rot === 0 ? y : o.rot === 1 ? width - x : o.rot === 2 ? width - y : x
  if (o.flip) v = width - v
  return [doorAtStart(o.rot) ? u : o.length - u, v]
}

/** Kde přesně je cestující v čekárně: cestou na místo, na místě, nebo cestou do dveří. */
export function gatePosition(w: World, i: number): [number, number] {
  const p = w.people.f
  const o = w.objects.get(p.station[i])!
  if (p.state[i] === State.BOARD) {
    const [s, v] = pathPoint(pathOut(p.slot[i]), p.prog[i] / p.dur[i])
    return gateToMap(o, s, v)
  }
  if (p.to[i] !== p.tile[i]) {
    const [s, v] = pathPoint(pathIn(gateLocal(w, o, p.tile[i])[0], p.slot[i]), p.prog[i] / p.dur[i])
    return gateToMap(o, s, v)
  }
  const spot = gateSpot(p.slot[i])
  return gateToMap(o, spot.s, spot.v)
}
