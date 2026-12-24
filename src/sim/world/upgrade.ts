import { gameData } from '../../data/game.ts'
import type { Kind } from '../../data/objects.ts'
import { makeStray } from '../belts/cells.ts'
import { detachAll } from '../people/people.ts'
import type { World } from '../state.ts'
import { releaseGate } from '../flights/flights.ts'
import { checkPlacement, empty, occupy, rebuild } from './build.ts'
import { addFixtures } from './fixtures.ts'
import { accessDir } from './geometry.ts'

const WIDER: Kind[] = ['counter', 'xray', 'frame']

/**
 * Převod hry z verze 1: přepážka, rentgen a rám dostanou druhou řadu na straně lidí, pás zůstane na místě.
 * Co se nevejde, to se zbourá za plnou cenu. Věci z pásů se vrátí do nejbližší stanice.
 */
export function widenStations(w: World): void {
  for (let i = 0; i < w.cellCount; i++) {
    const item = w.cells.item[i]
    if (item < 0) continue
    w.cells.item[i] = -1
    makeStray(w, item, w.cells.tile[i])
  }
  w.cellCount = 0
  for (const o of w.objects.values()) o.cell = -1
  for (const g of w.ofKind('gate')) detachAll(w, g)

  const changed = WIDER.flatMap((kind) => w.ofKind(kind))
  for (const o of changed) detachAll(w, o)
  for (const kind of WIDER) w.data.objects[kind].width = gameData.objects[kind].width
  for (const o of changed) {
    for (const t of o.tiles) w.objectAt[t] = 0
    const { x, y } = o
    // Přepážka musí zůstat otočená k lidem, u průchodů na straně nezáleží.
    const fits = (o.kind === 'counter' ? [o.flip] : [o.flip, !o.flip]).some((flip) => {
      const dir = accessDir(o.rot, flip)
      o.x = x - (dir === 2 ? 1 : 0)
      o.y = y - (dir === 3 ? 1 : 0)
      o.flip = flip
      return checkPlacement(w, o.kind, o.x, o.y, o.rot) === null
    })
    if (fits) { occupy(w, o); continue }
    for (const box of o.pending) makeStray(w, box, o.tiles[0])
    w.money += w.data.objects[o.kind].price
    w.objects.delete(o.id)
  }
  rebuild(w)
}

/**
 * Převod her z verze 3: vstupy, gaty a nakládky si hráč stavěl sám, teď stojí pevně na kraji.
 * Staré zmizí (peníze za ně vrátil převod dat) a jejich společnosti dostanou nové gaty.
 */
export function moveToEdge(w: World): void {
  const owners = w.ofKind('gate').map((g) => g.airline)
  for (const kind of ['entrance', 'gate', 'loader'] as const) for (const o of w.ofKind(kind)) {
    empty(w, o)
    releaseGate(w, o)
    w.objects.delete(o.id)
  }
  for (const kind of ['entrance', 'gate', 'loader'] as const) w.byKind.delete(kind)
  addFixtures(w)
  for (const o of w.objects.values()) if (o.kind === 'gate') o.airline = owners.shift() ?? -1
}
