import { gateSpot, pathIn, pathOut, pathPoint } from '../../data/gate.ts'
import { State, type GameObject, type World } from '../state.ts'

/** Místo v čekárně na souřadnice mapy. Vnější stěna je vždy vpravo dole. */
export function gateToMap(o: Pick<GameObject, 'x' | 'y' | 'length'>, s: number, v: number): [number, number] {
  return [o.x + o.length - s, o.y + v]
}

/** Střed pole mapy v souřadnicích čekárny. */
export function gateLocal(w: World, o: Pick<GameObject, 'x' | 'y' | 'length'>, tile: number): [number, number] {
  return [o.x + o.length - (tile % w.width) - 0.5, Math.floor(tile / w.width) + 0.5 - o.y]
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
    const [s, v] = pathPoint(pathIn(gateLocal(w, o, p.tile[i])[1], p.slot[i]), p.prog[i] / p.dur[i])
    return gateToMap(o, s, v)
  }
  const spot = gateSpot(p.slot[i])
  return gateToMap(o, spot.s, spot.v)
}
