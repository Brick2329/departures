import type { Kind } from '../../data/objects.ts'
import type { GameObject, World } from '../state.ts'
import { addObject, clearTiles, empty, occupy } from './build.ts'
import { step } from './geometry.ts'

/** Na každých sedm řádků letiště připadá jeden gate a na každou hranici mezi nimi jeden vstup. */
export const BAND = 7

interface Slot { kind: Kind; x: number; y: number }

/**
 * Kde mají stát vstupy (vlevo nahoře) a gaty s nakládkou (vpravo dole). Nakládky sousedních gatů
 * jsou střídavě nahoře a dole, takže mezi dvěma pásy kufrů zůstává jeden velký prostor pro lidi.
 */
export function fixtureSlots(w: World): Slot[] {
  const { gate, loader } = w.data.objects
  const out: Slot[] = []
  // Pásma se počítají od původního horního okraje, aby parcela nahoře nepohnula s tím, co už stojí.
  for (let k = Math.ceil(-w.originY / BAND); w.originY + k * BAND < w.height; k++) {
    const y = w.originY + k * BAND
    if (y > 0) out.push({ kind: 'entrance', x: 0, y })
    if (y + BAND > w.height) continue
    const even = k % 2 === 0
    out.push({ kind: 'gate', x: w.width - gate.length, y: y + (even ? 2 : 1) })
    out.push({ kind: 'loader', x: w.width - loader.length, y: y + (even ? 1 : 5) })
  }
  if (!out.some((s) => s.kind === 'entrance')) out.push({ kind: 'entrance', x: 0, y: Math.floor(w.height / 2) })
  return out
}

/** Doplní chybějící vstupy, gaty a nakládky. Co jim stojí v cestě, zmizí a hráč dostane zpátky peníze. */
export function addFixtures(w: World): void {
  for (const s of fixtureSlots(w)) {
    const t = s.y * w.width + s.x
    if (w.objects.get(w.objectAt[t])?.kind === s.kind) continue
    const def = w.data.objects[s.kind]
    for (let y = s.y; y < s.y + def.width; y++) for (let x = s.x; x < s.x + def.length; x++) {
      const o = w.objects.get(w.objectAt[y * w.width + x])
      if (o) scrap(w, o)
    }
    addObject(w, s.kind, s.x, s.y)
  }
}

/** Zbourá objekt a vrátí peníze. */
export function scrap(w: World, o: GameObject): void {
  w.money += w.data.objects[o.kind].price + o.lane.length * w.data.lanePrice
  empty(w, o)
  w.objects.delete(o.id)
}

/** Co se s parcelou na dané straně posune na nový okraj. */
function edge(w: World, dir: number): GameObject[] {
  if (dir === 0) return [...w.ofKind('gate'), ...w.ofKind('loader')]
  return dir === 2 ? w.ofKind('entrance') : []
}

/** Vyprázdní objekty, které se s parcelou posunou. Vrátí nakládky, ke kterým vede pás. */
export function liftEdge(w: World, dir: number): { moved: GameObject[]; fed: GameObject[] } {
  const c = w.cells
  const moved = [...edge(w, dir)]
  const fed = moved.filter((o) => o.kind === 'loader' && [c.in0[o.cell], c.in1[o.cell]].some((i) => i >= 0))
  for (const o of moved) empty(w, o)
  return { moved, fed }
}

/** Po rozšíření postaví krajní objekty na nový okraj a protáhne k nakládkám pásy. */
export function dropEdge(w: World, dir: number, { moved, fed }: ReturnType<typeof liftEdge>): void {
  const from = new Map(fed.map((o) => [o, o.x]))
  for (const o of moved) clearTiles(w, o)
  for (const o of moved) {
    o.x = dir === 0 ? w.width - o.length : 0
    occupy(w, o)
  }
  for (const [o, x] of from) for (let t = o.y * w.width + x; t !== o.tiles[0]; t = step(w, t, 0)) addObject(w, 'belt', t % w.width, o.y)
}
