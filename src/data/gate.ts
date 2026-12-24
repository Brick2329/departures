/**
 * Vybavení čekárny u gatu. `s` je vzdálenost od stěny s nástupními dveřmi,
 * `v` roste od zadní stěny k otevřené straně, kudy lidé přicházejí. Jednotka je pole.
 */
export interface GateSpot {
  s: number
  v: number
  /** Kam se člověk dívá: 1 = k otevřené straně, -1 = k zadní stěně. */
  look: 1 | -1
  sit: boolean
}

const SEAT_S = [1.5, 1.92, 2.34, 2.76, 3.18, 3.6]
const SEAT_ROWS = [{ v: 0.4, look: 1 }, { v: 1.36, look: -1 }, { v: 1.78, look: 1 }] as const

export const GATE_SEATS: GateSpot[] = []
// Lidé si sedají ob místo, teprve pak zaplní mezery.
for (const start of [0, 1]) for (const row of [2, 0, 1]) for (let k = start; k < SEAT_S.length; k += 2) {
  GATE_SEATS.push({ s: SEAT_S[k], v: SEAT_ROWS[row].v, look: SEAT_ROWS[row].look, sit: true })
}

const STANDING: GateSpot[] = []
for (const v of [2.72, 2.36]) for (let k = 0; k < 7; k++) STANDING.push({ s: 1.35 + k * 0.4, v, look: 1, sit: false })
for (let k = 0; k < 6; k++) STANDING.push({ s: SEAT_S[k], v: 0.88, look: 1, sit: false })

/** Na koho nezbyla sedačka, stojí. Při velkém návalu se lidé namačkají mezi sebe. */
export function gateSpot(n: number): GateSpot {
  if (n < GATE_SEATS.length) return GATE_SEATS[n]
  const k = n - GATE_SEATS.length
  const spot = STANDING[k % STANDING.length]
  const squeeze = Math.floor(k / STANDING.length) % 3
  return squeeze === 0 ? spot : { ...spot, s: spot.s + squeeze * 0.13, v: spot.v + 0.1 }
}

/** Nástupní dveře ve stěně a pult vedle nich. */
export const GATE_DOOR = { s: 0, v: 0.95 }
export const GATE_DESK = { s: 0.78, v0: 1.65, v1: 2.45 }
/** Volný průchod mezi pultem a sedačkami. Dovnitř a ven se chodí každý po své straně. */
const AISLE = 1.12
const LANE = 0.13
const ROW = 0.88

export type Path = [s: number, v: number][]

/** Cesta od otevřené strany na místo, sedačky obchází. */
export function pathIn(fromS: number, n: number): Path {
  const spot = gateSpot(n)
  const path: Path = [[fromS, 3.5]]
  if (spot.v > 2) path.push([spot.s, spot.v])
  else if (spot.v > 1.6) path.push([spot.s, 2.3], [spot.s, spot.v])
  else {
    path.push([AISLE + LANE, 2.5], [AISLE + LANE, ROW + LANE])
    // Na krajní sedačku rovnou, zatáčka na pár kroků by postavou škubla.
    if (spot.s - AISLE > 0.5) path.push([spot.s, ROW + LANE])
    path.push([spot.s, spot.v])
  }
  return path
}

/** Cesta z místa do nástupních dveří. */
export function pathOut(n: number): Path {
  const spot = gateSpot(n)
  const path: Path = [[spot.s, spot.v]]
  if (spot.v > 1.6) path.push([spot.s, Math.max(spot.v, 2.3)], [AISLE - LANE, 2.3])
  else if (spot.s - AISLE > 0.5) path.push([spot.s, ROW - LANE])
  path.push([AISLE - LANE, GATE_DOOR.v], [GATE_DOOR.s + 0.1, GATE_DOOR.v])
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
