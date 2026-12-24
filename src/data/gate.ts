/**
 * Vybavení čekárny u gatu. `s` je vzdálenost od vnější stěny s dveřmi do tubusu, `v` roste podél ní.
 * Lidé přicházejí z letiště od strany `s` = 3. Jednotka je pole.
 */
export interface GateSpot {
  s: number
  v: number
  /** Kam se člověk dívá: 1 = k vyšším `v`, -1 = k nižším, 0 = ke dveřím. */
  look: 1 | -1 | 0
  sit: boolean
}

const SEAT_S = [1.28, 1.7, 2.12, 2.54, 2.96]
/** Dvě dvojice řad, v každé sedí lidé proti sobě. */
const SEAT_ROWS = [{ v: 0.36, look: 1 }, { v: 1.4, look: -1 }, { v: 2.6, look: 1 }, { v: 3.64, look: -1 }] as const
/** Uličky mezi řadami a hlavní průchod uprostřed. */
const LANES = [0.88, 3.12]
const MIDDLE = 2

export const GATE_SEATS: GateSpot[] = []
// Lidé si sedají ob místo, teprve pak zaplní mezery.
for (const start of [0, 1]) for (const row of [2, 0, 3, 1]) for (let k = start; k < SEAT_S.length; k += 2) {
  GATE_SEATS.push({ s: SEAT_S[k], v: SEAT_ROWS[row].v, look: SEAT_ROWS[row].look, sit: true })
}

const STANDING: GateSpot[] = []
for (let k = 0; k < 5; k++) for (const v of [1.82, 2.18]) STANDING.push({ s: 1.2 + k * 0.42, v, look: 0, sit: false })
for (let k = 0; k < 5; k++) for (const v of LANES) STANDING.push({ s: SEAT_S[k], v, look: 0, sit: false })

/** Na koho nezbyla sedačka, stojí. Při velkém návalu se lidé namačkají mezi sebe. */
export function gateSpot(n: number): GateSpot {
  if (n < GATE_SEATS.length) return GATE_SEATS[n]
  const k = n - GATE_SEATS.length
  const spot = STANDING[k % STANDING.length]
  const squeeze = Math.floor(k / STANDING.length) % 3
  return squeeze === 0 ? spot : { ...spot, s: spot.s + squeeze * 0.13, v: spot.v + 0.1 }
}

/** Dveře do tubusu ve vnější stěně a pult vedle nich. */
export const GATE_DOOR = { s: 0, v: 2 }
export const GATE_DESK = { s: 0.5, v0: 2.7, v1: 3.55 }
/** Příčka před pultem, kterou se jde ke dveřím. */
const CROSS = 0.86

export type Path = [s: number, v: number][]

/** Ulička, kterou se k místu dojde. */
function laneOf(spot: GateSpot): number {
  if (!spot.sit) return spot.v
  return spot.v < MIDDLE ? LANES[0] : LANES[1]
}

/** Cesta z letiště na místo. Dovnitř se chodí zezadu, ven dopředu, takže se lidé nepotkávají. */
export function pathIn(fromV: number, n: number): Path {
  const spot = gateSpot(n)
  const lane = laneOf(spot)
  const path: Path = [[3.5, fromV]]
  // Na krajní sedačku se sedá rovnou od konce řady.
  if (spot.sit && spot.s > 2.9) return [...path, [3.3, spot.v], [spot.s, spot.v]]
  if (Math.abs(fromV - lane) > 0.05) path.push([3.2, lane])
  if (spot.sit) path.push([spot.s, lane])
  path.push([spot.s, spot.v])
  return path
}

/** Cesta z místa do dveří. */
export function pathOut(n: number): Path {
  const spot = gateSpot(n)
  const lane = laneOf(spot)
  const path: Path = [[spot.s, spot.v]]
  if (spot.sit) path.push([spot.s, lane])
  if (Math.abs(lane - MIDDLE) > 0.3) path.push([CROSS, lane], [CROSS, MIDDLE])
  path.push([GATE_DOOR.s, GATE_DOOR.v])
  return path
}

export function pathLength(path: Path): number {
  let sum = 0
  for (let i = 1; i < path.length; i++) sum += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])
  return sum
}

/** Bod v podílu `t` (0–1) délky cesty. */
export function pathPoint(path: Path, t: number): [number, number] {
  let left = pathLength(path) * t
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1]
    const [bx, by] = path[i]
    const d = Math.hypot(bx - ax, by - ay)
    if (left <= d && d > 0) return [ax + ((bx - ax) * left) / d, ay + ((by - ay) * left) / d]
    left -= d
  }
  return path[path.length - 1]
}
