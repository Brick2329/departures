import type { GameObject, World } from '../state.ts'
import { slotsOf, upgradeOf } from './level.ts'
import type { Kind } from '../../data/objects.ts'
import { accessDir, accessTiles, inMap, side, step } from './geometry.ts'

/** Gate, ke kterému nakládka patří: stojí hned vedle ní. */
export function gateOf(w: World, loader: GameObject): GameObject | null {
  for (const d of [1, 3]) {
    const n = step(w, loader.tiles[0], d)
    const o = n < 0 ? undefined : w.objects.get(w.objectAt[n])
    if (o?.kind === 'gate') return o
  }
  return null
}

/** Jde frontu téhle stanice vyznačit páskami? */
export function hasLane(w: World, kind: Kind): boolean {
  const def = w.data.objects[kind]
  return def.slots > 0 && def.queue > 0 && kind !== 'reclaim'
}

/** Pole, kudy se do fronty s páskami vchází: rovně za jejím koncem, jinak kde je volno. */
export function mouthOf(w: World, lane: number[]): number {
  const tail = lane[lane.length - 1]
  const before = lane[lane.length - 2]
  const open = [0, 1, 2, 3].map((d) => step(w, tail, d)).filter((t) => t >= 0 && w.walkable[t] === 1)
  return open.find((t) => t - tail === tail - before) ?? open[0] ?? -1
}

/** Jak daleko od stanice smí nejvýš začínat fronta (pole). */
const REACH = 4
/** Sousedé dokola: sudé jsou přes hranu, liché přes roh. */
const RING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]

/**
 * Rozvrhne místa obsluhy a fronty na volná pole před stanicemi.
 * Fronty rostou střídavě po jednom poli, aby si sousední stanice dělily místo spravedlivě.
 * Lidé frontou neprocházejí, proto nesmí nikdy přehradit průchod. Kde na ni není místo, zůstane krátká.
 */
export function rebuildQueues(w: World): void {
  w.chainOwner.fill(0)
  w.reserved.fill(0)
  const growing: GameObject[] = []

  for (const o of w.objects.values()) {
    const def = w.data.objects[o.kind]
    o.chain = []
    o.spots = []
    o.issue = null
    if (o.exit >= 0) w.reserved[o.exit] = 1
    if (o.kind === 'entrance') {
      o.usable = o.exit >= 0 && w.walkable[o.exit] === 1
      o.issue = o.usable ? null : 'space'
      if (!o.usable) continue
      // Čekající u vstupu stojí v řadě od dveří dovnitř.
      o.chain.push(o.exit)
      w.chainOwner[o.exit] = o.id
      w.chainPos[o.exit] = 0
      growing.push(o)
      continue
    }
    if (o.kind === 'returns') {
      // Nosič přijde z kterékoli strany.
      o.spots = [0, 1, 2, 3].map((d) => step(w, o.tiles[0], d)).filter((t) => t >= 0 && w.walkable[t])
      o.usable = o.spots.length > 0
      o.issue = o.usable ? null : 'space'
      w.reserve(o)
      continue
    }
    if (o.kind === 'loader') {
      o.airline = gateOf(w, o)?.airline ?? -1
      o.usable = o.airline >= 0
      continue
    }
    if (def.slots === 0 && o.kind !== 'gate') {
      o.usable = true
      continue
    }
    const both = upgradeOf(w, o)?.bothSides === true
    o.spots = [...accessTiles(w, o.kind, o.tiles, o.rot, o.flip), ...(both ? accessTiles(w, o.kind, o.tiles, o.rot, !o.flip) : [])].filter((t) => w.walkable[t] && w.objectAt[t] === 0)
    // V obchodě se stojí uvnitř, zvenku musí být kudy vejít.
    if (o.kind === 'shop' && o.spots.length > 0) o.spots = o.tiles.slice(o.length)
    while (o.slots.length < slotsOf(w, o)) o.slots.push(-1)
    w.reserve(o)
    o.usable = o.spots.length > 0
    if (o.kind === 'frame') o.usable &&= o.exit >= 0 && w.walkable[o.exit] === 1
    o.issue = o.usable ? null : 'space'
    if (o.lane.length > 0) {
      o.chain = [...o.lane]
      o.lane.forEach((t, k) => { w.chainOwner[t] = o.id; w.chainPos[t] = k })
      const mouth = mouthOf(w, o.lane)
      if (mouth >= 0) w.reserved[mouth] = 1
    } else if (def.queue > 0 && o.usable) growing.push(o)
  }

  // Přes místa obsluhy se chodit nedá, dokud na nich někdo stojí.
  const open = (t: number) => t >= 0 && w.walkable[t] === 1 && w.chainOwner[t] === 0 && !w.reserved[t]
  const main = halls(w, open)

  /** Zůstanou všechna volná pole kolem propojená i bez pole `t`? Stačí se podívat na nejbližší okolí. */
  const passable = (t: number): boolean => {
    const x = t % w.width
    const y = Math.floor(t / w.width)
    const ring = RING.map(([dx, dy]) => inMap(w, x + dx, y + dy) && open((y + dy) * w.width + x + dx))
    let groups = 0
    let sides = 0
    for (let k = 0; k < 8; k += 2) {
      if (!ring[k]) continue
      sides++
      // Skupina končí tam, kde cesta přes roh k dalšímu sousedovi nevede.
      if (!(ring[k + 1] && ring[(k + 2) % 8])) groups++
    }
    return sides > 0 && groups <= 1
  }

  /** Od stanice i zpoza rámu musí jít odejít jinudy než přes pole `t`. */
  const traps = (t: number): boolean => {
    for (let d = 0; d < 4; d++) {
      const n = step(w, t, d)
      if (n < 0 || !w.reserved[n]) continue
      for (const o of growing) {
        const group = o.spots.includes(n) ? o.spots : o.exit === n ? [n] : null
        if (group && !group.some((s) => [0, 1, 2, 3].some((e) => { const m = step(w, s, e); return m !== t && open(m) && main[m] === 1 }))) return true
      }
    }
    return false
  }

  /** Konec cizí fronty musí zůstat přístupný. */
  const blocksTail = (t: number, from: number): boolean => {
    for (let d = 0; d < 4; d++) {
      const n = step(w, t, d)
      if (n < 0 || n === from || w.chainOwner[n] === 0) continue
      const o = w.objects.get(w.chainOwner[n])!
      if (n !== o.chain[o.chain.length - 1]) continue
      if (![0, 1, 2, 3].some((e) => { const m = step(w, n, e); return m !== t && open(m) })) return true
    }
    return false
  }

  // Na podjezdu se nestojí, jinak by ucpal přechod.
  const free = (t: number, s: number, from: number) =>
    open(t) && w.objectAt[t] === 0 && main[t] === 1 && side(w, t) === s && passable(t) && !traps(t) && !blocksTail(t, from)

  const add = (o: GameObject, t: number): true => {
    w.chainOwner[t] = o.id
    w.chainPos[t] = o.chain.length
    o.chain.push(t)
    return true
  }

  /** Čelo fronty: nejlíp přímo u stanice, v těsném místě o pár polí dál, aby zbyl odchod. */
  const start = (o: GameObject, out: number): boolean => {
    const s = side(w, o.spots[0])
    const list = [...o.spots]
    const far = new Map(list.map((t) => [t, 0]))
    for (let h = 0; h < list.length; h++) for (const turn of [0, 1, 3, 2]) {
      const t = step(w, list[h], (out + turn) % 4)
      const d = far.get(list[h])! + 1
      if (t < 0 || far.has(t) || d > REACH) continue
      if (free(t, s, -1)) return add(o, t)
      if (!open(t)) continue
      far.set(t, d)
      list.push(t)
    }
    return false
  }

  /** Prodlouží frontu tam, kde je před ní nejvíc místa. Rovná řada má přednost před zatáčkou. */
  const grow = (o: GameObject): boolean => {
    if (o.chain.length >= w.data.objects[o.kind].queue) return false
    const out = o.kind === 'frame' ? (o.rot + 2) % 4 : o.kind === 'entrance' ? o.rot : accessDir(o.rot, o.flip)
    if (o.chain.length === 0) return start(o, out)
    const tail = o.chain[o.chain.length - 1]
    const before = o.chain[o.chain.length - 2]
    let best = -1
    let bestRun = 0
    for (let dir = 0; dir < 4; dir++) {
      const t = step(w, tail, dir)
      if (t < 0 || !free(t, side(w, tail), tail)) continue
      // Od dveří odchází každý sám, takže potřebuje volno i vedle sebe.
      if (o.kind === 'entrance' && [0, 1, 2, 3].filter((d) => { const n = step(w, t, d); return n >= 0 && open(n) && main[n] === 1 }).length < 2) continue
      let run = 1
      for (let n = step(w, t, dir); run < 6 && n >= 0 && open(n) && main[n]; n = step(w, n, dir)) run++
      if (before === undefined ? dir === out : step(w, before, dir) === tail) run += 2.5
      if (run > bestRun) { best = t; bestRun = run }
    }
    return best >= 0 && add(o, best)
  }

  // Čekárna u dveří si vezme až to, co zbude od front u stanic.
  for (const list of [growing.filter((o) => o.kind !== 'entrance'), growing.filter((o) => o.kind === 'entrance')]) {
    let active = list
    while (active.length > 0) active = active.filter(grow)
  }
}

/**
 * Volné plochy, kam lidé přicházejí: u vstupů a za rámy, jinak ta největší na každé straně stěny.
 * V koutě odříznutém za místy obsluhy by se fronta nedala obejít.
 */
function halls(w: World, open: (t: number) => boolean): Uint8Array {
  const label = new Int32Array(w.walkable.length)
  const sizes = [0]
  const best = new Map<number, { id: number; size: number }>()
  let id = 0
  for (let from = 0; from < label.length; from++) {
    if (label[from] || !open(from)) continue
    label[from] = ++id
    const list = [from]
    for (let h = 0; h < list.length; h++) for (let d = 0; d < 4; d++) {
      const n = step(w, list[h], d)
      if (n >= 0 && !label[n] && open(n)) { label[n] = id; list.push(n) }
    }
    sizes.push(list.length)
    const s = side(w, from)
    if (list.length > (best.get(s)?.size ?? 0)) best.set(s, { id, size: list.length })
  }
  const main = new Uint8Array(label.length)
  const ids = new Set([...best.values()].map((b) => b.id))
  for (const o of w.objects.values()) if (o.exit >= 0) {
    // Ze dveří se vychází do většího prostoru, kout vedle nich se nepočítá.
    let big = 0
    for (let d = 0; d < 4; d++) {
      const n = step(w, o.exit, d)
      if (n >= 0 && sizes[label[n]] > sizes[big]) big = label[n]
    }
    if (big) ids.add(big)
  }
  for (let t = 0; t < label.length; t++) if (ids.has(label[t])) main[t] = 1
  return main
}
