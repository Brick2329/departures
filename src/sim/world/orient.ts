import type { GameObject, World } from '../state.ts'
import { empty, occupy } from './build.ts'
import { accessDir, step } from './geometry.ts'

/** Vzal by si pásový objekt na tomhle poli kufr, který přijíždí směrem `dir`? */
function accepts(w: World, tile: number, dir: number, straight: boolean): boolean {
  const o = tile < 0 ? undefined : w.objects.get(w.objectAt[tile])
  if (!o) return false
  if (o.kind === 'merger') return o.rot !== (dir + 2) % 4
  if (o.kind === 'belt' && !straight) return o.rot !== (dir + 2) % 4
  if (o.kind === 'tunnel' && !straight) return o.rot !== (dir + 2) % 4 && o.tiles[0] === tile
  if (o.kind === 'crossing') return !straight
  return ['belt', 'tunnel', 'underpass', 'splitter', 'counter'].includes(o.kind) && o.rot === dir && o.tiles[0] === tile
}

/** Kam z přepážky odjíždí kufr: rovně dál, nebo dozadu, když je pás napojený tam. */
export function counterExit(w: World, o: GameObject): number {
  const last = o.tiles[o.length - 1]
  const back = (accessDir(o.rot, o.flip) + 2) % 4
  return !accepts(w, step(w, last, o.rot), o.rot, false) && accepts(w, step(w, last, back), back, true) ? back : o.rot
}

/** Otočí pás v přepážce na tu stranu, kde na něj hráč napojil další. Lidé přistupují pořád stejně. */
export function orientCounters(w: World): void {
  for (const o of w.ofKind('counter')) {
    const first = o.tiles[0]
    const last = o.tiles[o.length - 1]
    const other = (o.rot + 2) % 4
    const back = (accessDir(o.rot, o.flip) + 2) % 4
    if (accepts(w, step(w, last, o.rot), o.rot, false)) continue
    if (!accepts(w, step(w, first, other), other, false) &&
      (accepts(w, step(w, last, back), back, true) || !accepts(w, step(w, first, back), back, true))) continue
    empty(w, o)
    o.rot = other
    o.flip = !o.flip
    occupy(w, o)
  }
}
