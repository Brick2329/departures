import { State, toTicks, type World } from '../state.ts'
import { side, step } from '../world/geometry.ts'
import { nextTile } from '../world/flow.ts'

/** Po jaké době čekání si člověk hledá obchůzku a kdy už se výjimečně protáhne kolem (v ticích). */
const LOOK_AROUND = 12
const SQUEEZE = 200
/** Na toho, kdo se zrovna odbavuje, se čeká déle. */
const SQUEEZE_SERVED = 600
/** Po jaké době má čekající přednost před ostatními. */
const PATIENCE = 20
/** Nejdelší kruh lidí, kteří si navzájem uvolňují místo. */
const MAX_CYCLE = 24

const SERVED: number[] = [State.SERVE, State.UNLOAD, State.WAIT_TRAYS, State.PACK]

/** V čekárně u gatu má každý své místo a mřížka tam neplatí. */
function inGate(state: number): boolean {
  return state === State.GATE_WAIT || state === State.BOARD
}

export function idle(w: World, i: number): boolean {
  return w.people.f.to[i] === w.people.f.tile[i]
}

/** Uvolní pole, na kterém člověk stojí. */
export function vacate(w: World, i: number): void {
  const p = w.people.f
  if (w.occupant[p.to[i]] === i + 1) w.occupant[p.to[i]] = 0
  p.ghost[i] = 0
}

export function unclaim(w: World, i: number): void {
  const p = w.people.f
  if (p.goal[i] > 0 && w.claims[p.goal[i] - 1] === i + 1) w.claims[p.goal[i] - 1] = 0
  p.goal[i] = 0
}

/** Zahájí plynulý přesun na jiné pole. Původní se uvolní hned, aby se řada hýbala najednou. */
export function glide(w: World, i: number, to: number, ticks = 0, aside = 0): void {
  const p = w.people.f
  const from = p.tile[i]
  vacate(w, i)
  p.to[i] = to
  if (w.occupant[to] === 0) w.occupant[to] = i + 1
  else p.ghost[i] = 1
  p.side[i] = aside
  p.wait[i] = 0
  p.wantAt[i] = 0
  if (from === to) return
  const dx = Math.abs((from % w.width) - (to % w.width))
  const dy = Math.abs(Math.floor(from / w.width) - Math.floor(to / w.width))
  p.prog[i] = 0
  p.dur[i] = ticks || Math.max(1, Math.round(Math.hypot(dx, dy) * toTicks(1 / w.data.walkSpeed)))
}

/** Jde někdo zrovna přes tentýž roh napříč? */
function crossing(w: World, from: number, to: number): boolean {
  const width = w.width
  if (from % width === to % width || Math.floor(from / width) === Math.floor(to / width)) return false
  const a = Math.floor(from / width) * width + (to % width)
  const b = Math.floor(to / width) * width + (from % width)
  const p = w.people.f
  const goes = (x: number, y: number) => {
    const j = w.occupant[x] - 1
    return j >= 0 && p.to[j] === x && p.tile[j] === y
  }
  return goes(a, b) || goes(b, a)
}

/** Čeká na tohle pole někdo déle? Pak má přednost, jinak by z těsného místa nikdy neodešel. */
function yields(w: World, i: number, to: number): boolean {
  const p = w.people.f
  for (let d = 0; d < 4; d++) {
    const n = step(w, to, d)
    const j = n < 0 ? -1 : w.occupant[n] - 1
    if (j >= 0 && j !== i && p.want[j] === to && p.wantAt[j] >= w.tick - 1 && p.wantAt[j] > 0 && p.wait[j] > PATIENCE && p.wait[j] > p.wait[i] && idle(w, j)) return true
  }
  return false
}

function clear(w: World, i: number, to: number): boolean {
  return w.occupant[to] === 0 && !crossing(w, w.people.f.tile[i], to) && !yields(w, i, to)
}

/** Stojí na poli někdo, kdo do fronty téhle stanice patří? Toho se nepředbíhá. */
export function queued(w: World, tile: number): boolean {
  const j = w.occupant[tile] - 1
  if (j < 0) return false
  const p = w.people.f
  return p.state[j] === State.QUEUE && p.station[j] === w.chainOwner[tile]
}

/**
 * Vykročí na sousední pole, když je volné. Když tam někdo stojí a chce právě sem, vyhnou se
 * každý ke své pravé straně. Stejně se posune i celý kruh lidí, kteří čekají jeden na druhého.
 */
export function tryStep(w: World, i: number, to: number, squeeze = true): boolean {
  const p = w.people.f
  if (clear(w, i, to)) { glide(w, i, to); return true }
  p.want[i] = to
  p.wantAt[i] = w.tick
  p.wait[i]++
  if (w.occupant[to] === 0) return false

  const ring = [i]
  for (let j = w.occupant[to] - 1; ring.length <= MAX_CYCLE; j = w.occupant[p.want[j]] - 1) {
    if (j < 0) break
    if (j === i) {
      if (p.ghost[i]) break
      const goals = ring.map((k) => p.want[k])
      for (const k of ring) vacate(w, k)
      ring.forEach((k, n) => glide(w, k, goals[n], 0, ring.length === 2 ? 1 : 0))
      return true
    }
    if (!idle(w, j) || p.wantAt[j] < w.tick - 1 || p.wantAt[j] === 0 || ring.includes(j)) break
    ring.push(j)
  }
  const other = w.occupant[to] - 1
  if (squeeze && idle(w, other) && p.wait[i] > (SERVED.includes(p.state[other]) ? SQUEEZE_SERVED : SQUEEZE)) {
    // Pojistka proti úplnému zaseknutí: protáhne se bokem kolem stojícího.
    glide(w, i, to, 0, 1)
    return true
  }
  return false
}

const R = 7
const SIZE = 2 * R + 1
const cost = new Int32Array(SIZE * SIZE)
const queue = new Int32Array(SIZE * SIZE * 32)

/**
 * První krok nejkratší cesty v blízkém okolí, která obejde stojící lidi. `end` vrací u cíle 0,
 * jinde -1. Když se všem vyhnout nejde, vede cesta přes ně a člověk na ně počká. Bez cesty -1.
 */
function route(w: World, i: number, end: (tile: number) => boolean, through: boolean): { next: number; goal: number } | null {
  const start = w.people.f.tile[i]
  const width = w.width
  const ox = (start % width) - R
  const oy = Math.floor(start / width) - R
  cost.fill(-1)
  const at = (t: number) => (Math.floor(t / width) - oy) * SIZE + (t % width) - ox
  let head = 0
  let tail = 0
  cost[at(start)] = 0
  queue[tail++] = start
  let goal = -1
  let best = Infinity
  while (head < tail) {
    const t = queue[head++]
    const c = cost[at(t)]
    if (c >= best) continue
    if (t !== start && end(t)) { goal = t; best = c; continue }
    for (let d = 0; d < 4; d++) {
      const n = step(w, t, d)
      if (n < 0 || !w.walkable[n]) continue
      const x = (n % width) - ox
      const y = Math.floor(n / width) - oy
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue
      const busy = w.occupant[n] !== 0 && w.occupant[n] !== i + 1
      if (busy && !through) continue
      const v = c + 1 + (busy ? 8 : 0) + (w.chainOwner[n] ? 3 : 0)
      const k = y * SIZE + x
      if (cost[k] >= 0 && cost[k] <= v) continue
      if (tail >= queue.length) continue
      cost[k] = v
      queue[tail++] = n
    }
  }
  if (goal < 0) return null
  // Zpátky od cíle k prvnímu kroku.
  let t = goal
  let before = -1
  while (t !== start) {
    let prev = -1
    for (let d = 0; d < 4; d++) {
      const n = step(w, t, d)
      if (n < 0) continue
      const x = (n % width) - ox
      const y = Math.floor(n / width) - oy
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || cost[y * SIZE + x] < 0) continue
      if (cost[y * SIZE + x] < cost[at(t)] && (prev < 0 || cost[y * SIZE + x] < cost[at(prev)])) prev = n
    }
    if (prev < 0) return null
    if (prev === start) return { next: diagonal(w, i, start, t, before), goal }
    before = t
    t = prev
  }
  return null
}

/** Dva kroky do pravého úhlu zkrátí na úhlopříčku, když jsou obě pole po stranách volná. */
function diagonal(w: World, i: number, a: number, b: number, c: number): number {
  if (c < 0) return b
  const width = w.width
  if (a % width === c % width || Math.floor(a / width) === Math.floor(c / width)) return b
  const other = a + c - b
  const free = (t: number) => w.walkable[t] === 1 && (w.occupant[t] === 0 || w.occupant[t] === i + 1)
  return free(b) && free(other) && free(c) ? c : b
}

/** Krok k blízkému poli. Vrátí true, když už na něm stojí. */
export function approach(w: World, i: number, target: number): boolean {
  const p = w.people.f
  if (p.tile[i] === target) return true
  // Čekající nehledá cestu každý tik znovu.
  if (p.wait[i] > 0 && p.wantAt[i] >= w.tick - 1 && p.wait[i] % 5 !== 0) { tryStep(w, i, p.want[i]); return false }
  const r = route(w, i, (t) => t === target, false) ?? route(w, i, (t) => t === target, true)
  if (r) tryStep(w, i, r.next)
  else if (++p.wait[i] > SQUEEZE) glide(w, i, target)
  return false
}

/** Krok podle vzdáleností `field`. Kolem stojících lidí si najde obchůzku. Vrátí false, když cesta nevede. */
export function follow(w: World, i: number, field: Int32Array): boolean {
  const p = w.people.f
  const tile = p.tile[i]
  if (p.via[i] > 0) {
    if (p.via[i] - 1 === tile || p.wait[i] > LOOK_AROUND) p.via[i] = 0
    else { approach(w, i, p.via[i] - 1); return true }
  }
  const next = nextTile(w, field, tile)
  if (next < 0) return false
  if (clear(w, i, next)) { glide(w, i, next); return true }
  // Jiný stejně dobrý krok.
  for (let d = 0; d < 4; d++) {
    const n = step(w, tile, d)
    if (n >= 0 && field[n] >= 0 && field[n] < field[tile] && clear(w, i, n)) { glide(w, i, n); return true }
  }
  if (p.wait[i] >= LOOK_AROUND && p.wait[i] % LOOK_AROUND === 0) {
    const r = route(w, i, (t) => field[t] >= 0 && field[t] < field[tile], false)
    if (r && clear(w, i, r.next)) {
      p.via[i] = r.goal + 1
      glide(w, i, r.next)
      return true
    }
  }
  // Do fronty, ke které jde, se nikdo nevtlačí.
  tryStep(w, i, next, w.chainOwner[next] !== p.station[i] || !queued(w, next))
  return true
}

/** Najde volné místo na čekání: nejdřív v řadě u stanice, jinak nejblíž, kde nepřekáží. */
export function claimPlace(w: World, i: number, chain: number[], spots: number[]): number {
  const p = w.people.f
  unclaim(w, i)
  const free = (t: number) => w.claims[t] === 0 && (w.occupant[t] === 0 || w.occupant[t] === i + 1)
  let place = chain.find(free) ?? -1
  if (place < 0) {
    const seen = new Set(spots)
    const list = [...spots]
    for (let h = 0; h < list.length && place < 0 && h < 600; h++) {
      for (let d = 0; d < 4; d++) {
        const n = step(w, list[h], d)
        if (n < 0 || !w.walkable[n] || seen.has(n)) continue
        seen.add(n)
        list.push(n)
        if (place < 0 && free(n) && !w.chainOwner[n] && !w.reserved[n] && !w.objectAt[n]) place = n
      }
    }
  }
  if (place < 0) return -1
  p.goal[i] = place + 1
  w.claims[place] = i + 1
  return place
}

/**
 * Po změně mapy rozdělí pole znovu. Kdo stojí ve zdi nebo na někom, přesune se na nejbližší volné.
 */
export function settle(w: World): void {
  const p = w.people.f
  w.occupant.fill(0)
  w.claims.fill(0)
  const lost: number[] = []
  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i]) continue
    p.goal[i] = p.via[i] = p.wait[i] = p.wantAt[i] = p.ghost[i] = 0
    if (inGate(p.state[i])) continue
    // Mezi páskami smí zůstat jen ten, kdo v té frontě stojí.
    const stays = w.walkable[p.to[i]] || (w.laneAt[p.to[i]] > 0 && w.laneAt[p.to[i]] === p.station[i])
    if (stays && w.occupant[p.to[i]] === 0) w.occupant[p.to[i]] = i + 1
    else lost.push(i)
  }
  for (const i of lost) {
    const from = p.to[i]
    const spot = nearest(w, from, (t) => w.occupant[t] === 0) ?? nearest(w, from, () => true)
    if (spot === null) continue
    p.tile[i] = p.to[i] = spot
    if (w.occupant[spot] === 0) w.occupant[spot] = i + 1
    else p.ghost[i] = 1
  }
}

function nearest(w: World, from: number, ok: (t: number) => boolean): number | null {
  const x0 = from % w.width
  const y0 = Math.floor(from / w.width)
  const s = side(w, from)
  for (let r = 0; r < w.width + w.height; r++) {
    for (let y = Math.max(0, y0 - r); y <= Math.min(w.height - 1, y0 + r); y++) {
      const rest = r - Math.abs(y - y0)
      for (const x of rest === 0 ? [x0] : [x0 - rest, x0 + rest]) {
        if (x < 0 || x >= w.width) continue
        const t = y * w.width + x
        if (w.walkable[t] && side(w, t) === s && ok(t)) return t
      }
    }
  }
  return null
}

/** Po načtení hry dopočítá obsazená pole. */
export function restoreOccupancy(w: World): void {
  const p = w.people.f
  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i]) continue
    if (p.goal[i] > 0) w.claims[p.goal[i] - 1] = i + 1
    if (!p.ghost[i] && !inGate(p.state[i])) w.occupant[p.to[i]] = i + 1
  }
}
