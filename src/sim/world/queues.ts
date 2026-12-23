import type { GameObject, World } from '../state.ts'
import { accessDir, accessTiles, distance, side, step } from './geometry.ts'

/** Gate, ke kterému nakládka patří: nejbližší v dosahu. */
function gateOf(w: World, loader: GameObject): GameObject | null {
  let best: GameObject | null = null
  let bestGap = w.data.loaderRange + 1
  for (const g of w.ofKind('gate')) {
    for (const a of g.tiles) for (const b of loader.tiles) {
      const d = distance(w, a, b)
      if (d < bestGap) { best = g; bestGap = d }
    }
  }
  return best
}

/**
 * Rozvrhne místa obsluhy a fronty na volná pole před stanicemi.
 * Fronty rostou střídavě po jednom poli, aby si sousední stanice dělily místo spravedlivě.
 */
export function rebuildQueues(w: World): void {
  w.chainOwner.fill(0)
  const reserved = new Set<number>()
  const growing: GameObject[] = []

  for (const o of w.objects.values()) {
    const def = w.data.objects[o.kind]
    o.chain = []
    o.spots = []
    o.issue = null
    while (o.slots.length < def.slots) o.slots.push(-1)
    if (o.exit >= 0) reserved.add(o.exit)
    if (o.kind === 'entrance') {
      o.usable = o.exit >= 0 && w.walkable[o.exit] === 1
      o.issue = o.usable ? null : 'space'
      continue
    }
    if (o.kind === 'returns') {
      // Nosič přijde z kterékoli strany.
      o.spots = [0, 1, 2, 3].map((d) => step(w, o.tiles[0], d)).filter((t) => t >= 0 && w.walkable[t])
      o.usable = o.spots.length > 0
      o.issue = o.usable ? null : 'space'
      continue
    }
    if (o.kind === 'loader') {
      const gate = gateOf(w, o)
      o.airline = gate ? gate.airline : -1
      o.usable = gate !== null
      o.issue = gate ? null : 'gate'
      continue
    }
    if (def.slots === 0 && o.kind !== 'gate') {
      o.usable = true
      continue
    }
    o.spots = accessTiles(w, o.kind, o.tiles, o.rot, o.flip).filter((t) => w.walkable[t])
    for (const t of o.spots) reserved.add(t)
    o.usable = o.spots.length > 0
    if (o.kind === 'frame') o.usable &&= o.exit >= 0 && w.walkable[o.exit] === 1
    o.issue = o.usable ? null : 'space'
    if (def.queue > 0 && o.usable) growing.push(o)
  }

  const free = (t: number, s: number) =>
    t >= 0 && w.walkable[t] === 1 && side(w, t) === s && w.chainOwner[t] === 0 && !reserved.has(t)

  let active = growing
  while (active.length > 0) {
    active = active.filter((o) => {
      if (o.chain.length >= w.data.objects[o.kind].queue) return false
      const out = o.kind === 'frame' ? (o.rot + 2) % 4 : accessDir(o.rot, o.flip)
      const tails = o.chain.length > 0 ? [o.chain[o.chain.length - 1]] : o.spots
      for (const turn of [0, 1, 3, 2]) {
        for (const tail of tails) {
          const t = step(w, tail, (out + turn) % 4)
          if (!free(t, side(w, o.spots[0]))) continue
          w.chainOwner[t] = o.id
          w.chainPos[t] = o.chain.length
          o.chain.push(t)
          return true
        }
      }
      return false
    })
  }
}
