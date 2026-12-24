import { Loc, type World } from '../state.ts'

/** Kolik polí přidá parcela na dané straně: 0 vpravo, 1 dole, 2 vlevo, 3 nahoře. */
export function landSize(w: World, dir: number): number {
  const { rows, cols } = w.data.land
  return dir % 2 === 0 ? cols * w.height : rows * w.width
}

export function landPrice(w: World, dir: number): number {
  const { tilePrice, growth } = w.data.land
  return Math.round((landSize(w, dir) * tilePrice * (1 + w.parcels * growth)) / 100) * 100
}

/** Zvětší mapu a přečísluje všechna pole. Bezpečnostní stěna se prodlouží sama. */
export function expandMap(w: World, dir: number): void {
  const { rows, cols } = w.data.land
  const left = dir === 2 ? cols : 0
  const top = dir === 3 ? rows : 0
  const old = w.width
  w.width += dir % 2 === 0 ? cols : 0
  w.height += dir % 2 === 1 ? rows : 0
  w.wallX += left
  w.originX += left
  w.originY += top
  w.parcels++
  w.data.map = { width: w.width, height: w.height, wallX: w.wallX }

  const move = (t: number) => (t < 0 ? t : (Math.floor(t / old) + top) * w.width + (t % old) + left)

  const p = w.people.f
  for (let i = 0; i < w.people.hi; i++) { p.tile[i] = move(p.tile[i]); p.to[i] = move(p.to[i]) }
  const b = w.boxes.f
  for (let i = 0; i < w.boxes.hi; i++) if (b.loc[i] === Loc.STRAY) b.ref[i] = move(b.ref[i])
  for (const o of w.objects.values()) {
    o.x += left
    o.y += top
    o.tiles = o.tiles.map(move)
    o.exit = move(o.exit)
    o.lane = o.lane.map(move)
    if (o.porter) { o.porter.tile = move(o.porter.tile); o.porter.to = move(o.porter.to); o.porter.path = [] }
    o.fields = []
    o.fieldVersions = []
    o.staffField = null
  }
  w.resizeMaps()
}
