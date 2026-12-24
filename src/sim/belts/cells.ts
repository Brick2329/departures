import { makeFields } from '../pool.ts'
import { onLine, serviceTicks, upgradeOf } from '../world/level.ts'
import { ALERT_MASK, BAG_MASK, CELL_KEYS, EMPTY_BIT, FILTER_ALERT, Item, itemBit, Loc, toTicks, TRAY_MASK, type GameObject, type World } from '../state.ts'
import { accessDir, direction, distance, step } from '../world/geometry.ts'
import { counterExit } from '../world/orient.ts'
import { gateOf } from '../world/queues.ts'

/** Místo vstupní buňky: věci vyložené přímo ve stanici. */
export const LOCAL = -2

export function cellsOf(o: GameObject): number {
  switch (o.kind) {
    case 'belt': case 'merger': case 'splitter': case 'underpass': case 'returns': return 1
    case 'crossing': return 2 // vodorovný a svislý pruh
    case 'xray': case 'deposit': case 'tunnel': case 'loader': case 'check': case 'chute': return o.length
    case 'counter': return o.length + 1 // poslední je váha vedle pásu
    case 'reclaim': return o.length + 1 // z poslední odjíždějí prázdné boxy
    default: return 0
  }
}

/** Buňka, ze které věci objekt opouštějí. */
function exitCell(o: GameObject): number {
  return o.cell + (o.kind === 'counter' ? o.length : cellsOf(o)) - 1
}

/** Buňka, na které věci končí nebo se tu berou z pásu. */
export function endCell(o: GameObject): number {
  return o.cell + (o.kind === 'returns' ? 1 : o.length) - 1
}

/** Které věci objekt vůbec přijme. Nakládka bere jen kufry společnosti svého gatu. */
function takes(o: GameObject): number {
  switch (o.kind) {
    case 'xray': case 'reclaim': return TRAY_MASK
    case 'check': return TRAY_MASK | ALERT_MASK
    case 'returns': case 'chute': return EMPTY_BIT
    case 'tunnel': return BAG_MASK
    case 'loader': return o.airline >= 0 ? itemBit(Item.BAG, o.airline) : 0
    default: return TRAY_MASK | BAG_MASK | ALERT_MASK | EMPTY_BIT
  }
}

export function bitOf(w: World, box: number): number {
  const b = w.boxes.f
  if (b.kind[box] === Item.EMPTY) return EMPTY_BIT
  return itemBit(b.alert[box] === 1 ? Item.ALERT : b.kind[box], b.airline[box])
}

/** Odkud do pásu vjíždějí věci (směr jízdy), -1 = nic do něj nevede. */
export function feedOf(w: World, o: GameObject): number {
  const src = o.kind === 'belt' && o.cell >= 0 ? w.cells.in0[o.cell] : -1
  return src < 0 ? -1 : direction(w, w.cells.tile[src], o.tiles[0])
}

/** Vede z poslední buňky stanice cesta, kterou tahle věc dojede k cíli? */
export function leads(w: World, o: GameObject, bit: number): boolean {
  return o.cell >= 0 && (w.cells.reach[o.cell + cellsOf(o) - 1] & bit) !== 0
}

/**
 * Postaví síť buněk ze všech pásových objektů a propojí ji.
 * Boxy na nedotčených objektech zůstanou na svých místech.
 */
export function rebuildCells(w: World): void {
  const old = w.cells
  const oldCount = w.cellCount
  const remap = new Int32Array(oldCount).fill(-1)

  let count = 0
  for (const o of w.objects.values()) count += cellsOf(o)
  const c = makeFields(CELL_KEYS, count)
  for (const k of ['item', 'next', 'in0', 'in1', 'in2', 'out0', 'out1', 'out2', 'out', 'group', 'lockOwner', 'lockSrc'] as const) {
    c[k].fill(-1)
  }

  const beltTicks = toTicks(1 / w.data.beltSpeed)
  let base = 0
  for (const o of w.objects.values()) {
    const n = cellsOf(o)
    if (n === 0) continue
    for (let k = 0; k < n; k++) {
      const i = base + k
      c.obj[i] = o.id
      const scale = o.kind === 'counter' && k === o.length
      const spare = o.kind === 'reclaim' && k === o.length
      c.tile[i] = o.kind === 'crossing' ? o.tiles[0] : scale ? o.tiles[o.tiles.length - 1] : o.tiles[spare ? k - 1 : k]
      c.dir[i] = o.kind === 'crossing' ? -1 : scale ? (accessDir(o.rot, o.flip) + 2) % 4 : o.rot
      c.slow[i] = o.kind === 'xray' && k === 1 ? 1 : o.kind === 'tunnel' && k === n - 1 ? 2 : o.kind === 'loader' && k === n - 1 ? 3 : o.kind === 'check' && k === n - 1 ? 4 : 0
      // Pás jede podle svého vylepšení, u stanic zrychlí jen práce, ne příjezd.
      c.dur[i] = c.slow[i] ? serviceTicks(w, o) : !onLine(o) ? beltTicks : Math.max(1, Math.round(beltTicks * (upgradeOf(w, o)?.time ?? 1)))
      // Podezřelý box vzniká uvnitř rentgenu a smí z něj jen ven.
      c.takes[i] = spare ? EMPTY_BIT : o.kind === 'xray' && k > 1 ? TRAY_MASK | ALERT_MASK : takes(o)
      c.split[i] = o.kind === 'splitter' ? 1 : 0
      const j = o.cell + k
      // Počet buněk objektu se mohl s novou verzí hry změnit.
      if (o.cell < 0 || j >= oldCount || old.obj[j] !== o.id) continue
      remap[j] = i
      for (const key of ['item', 'prog', 'from', 'out', 'group', 'lockOwner', 'lockSrc', 'rr'] as const) c[key][i] = old[key][j]
      if (o.kind === 'crossing' && old.item[j] >= 0) c.dir[i] = old.dir[j]
      if (c.item[i] >= 0) w.boxes.f.ref[c.item[i]] = i
    }
    o.cell = base
    base += n
  }
  w.cells = c
  w.cellCount = count

  link(w)

  // Zámky a zvolené větve platí, jen když spojení po přestavbě stále existuje.
  for (let i = 0; i < count; i++) {
    if (c.lockSrc[i] >= 0) c.lockSrc[i] = remap[c.lockSrc[i]]
    const src = c.lockSrc[i]
    if (src === -1 || (src !== c.in0[i] && src !== c.in1[i] && src !== c.in2[i])) {
      c.lockSrc[i] = -1
      c.lockOwner[i] = -1
    }
    if (c.out[i] >= 0) c.out[i] = remap[c.out[i]]
    const out = c.out[i]
    if (out === -1 || (out !== c.out0[i] && out !== c.out1[i] && out !== c.out2[i])) {
      c.out[i] = -1
      c.group[i] = -1
    }
  }
  order(w)
}

function addInput(w: World, cell: number, src: number): void {
  const c = w.cells
  if (c.in0[cell] === -1) c.in0[cell] = src
  else if (c.in1[cell] === -1) c.in1[cell] = src
  else c.in2[cell] = src
}

function link(w: World): void {
  const c = w.cells
  const connect = (src: number, dst: number, slot: number) => {
    if (c.split[src]) (slot === 0 ? c.out0 : slot === 1 ? c.out1 : c.out2)[src] = dst
    else c.next[src] = dst
    addInput(w, dst, src)
  }

  // Zájemci o vstup do obyčejného pásu. Přijme jen jednoho, přednost má rovný směr.
  const wanting = new Map<number, { src: number; dir: number; slot: number }[]>()

  const propose = (src: number, dir: number, slot: number): void => {
    const tile = step(w, c.tile[src], dir)
    if (tile < 0) return
    const o = w.objects.get(w.objectAt[tile])
    if (!o || o.cell < 0) return
    const against = dir === (o.rot + 2) % 4
    if (o.kind === 'belt') {
      if (against || (c.takes[src] === EMPTY_BIT && wanting.has(o.cell))) return
      const list = wanting.get(o.cell) ?? []
      list.push({ src, dir, slot })
      wanting.set(o.cell, list)
    } else if (o.kind === 'merger') {
      if (!against) connect(src, o.cell, slot)
    } else if (o.kind === 'crossing') {
      const lane = o.cell + (dir % 2)
      if (c.in0[lane] !== -1) return
      const fresh = c.dir[lane] === -1
      if (!fresh && c.dir[lane] !== dir) return
      c.dir[lane] = dir
      connect(src, lane, slot)
      if (fresh) propose(lane, dir, 0)
    } else if (o.kind === 'returns') {
      // Prázdné boxy přijme z kterékoli strany, ale jen z jedné.
      if (c.in0[o.cell] !== -1) return
      c.dir[o.cell] = dir
      connect(src, o.cell, slot)
    } else if ((o.kind === 'tunnel' || o.kind === 'chute') && tile === o.tiles[0] && !against) {
      // Do tunelu smí pás zatočit až těsně před stěnou.
      if (c.in0[o.cell] === -1) connect(src, o.cell, slot)
    } else if (dir === o.rot && tile === o.tiles[0]) {
      connect(src, o.cell, slot)
    }
  }

  for (const o of w.objects.values()) {
    if (o.cell < 0) continue
    if (o.kind === 'crossing') {
      // Pruh s boxem drží svůj směr, i když se jeho přívod zboural.
      for (let k = 0; k < 2; k++) if (c.item[o.cell + k] >= 0) propose(o.cell + k, c.dir[o.cell + k], 0)
      continue
    }
    const last = o.kind === 'reclaim' ? endCell(o) : exitCell(o)
    for (let i = o.cell; i < last; i++) connect(i, i + 1, 0)
    if (o.kind === 'deposit' || o.kind === 'loader') addInput(w, last, LOCAL)
    if (o.kind === 'counter') { connect(last + 1, last, 0); addInput(w, last + 1, LOCAL) }
    if (o.kind === 'reclaim' || o.kind === 'loader' || o.kind === 'returns') continue
    const out = o.kind === 'counter' ? counterExit(w, o) : o.rot
    if (out !== o.rot) { c.dir[last] = out; c.bend[last] = 1 }
    propose(last, out, 0)
    if (o.kind === 'splitter') {
      propose(last, (o.rot + 1) % 4, 1)
      propose(last, (o.rot + 3) % 4, 2)
    }
  }
  // Prázdné boxy až nakonec, aby cizímu pásu nevzaly jeho přívod.
  for (const o of w.ofKind('reclaim')) if (o.cell >= 0) propose(endCell(o) + 1, o.rot, 0)
  for (const [cell, list] of wanting) {
    const best = list.find((p) => p.dir === c.dir[cell]) ?? list[0]
    connect(best.src, cell, best.slot)
    // Pás, do kterého se vjíždí jen ze strany, je roh.
    c.bend[cell] = best.dir === c.dir[cell] ? 0 : 1
  }
}

/** Seřadí buňky od konce k začátku a zjistí, co odkud dojede. */
function order(w: World): void {
  const c = w.cells
  const seen = new Uint8Array(w.cellCount)
  const out: number[] = []
  const spread = (from: number) => {
    for (let h = from; h < out.length; h++) {
      for (const src of [c.in0[out[h]], c.in1[out[h]], c.in2[out[h]]]) {
        if (src >= 0 && !seen[src]) { seen[src] = 1; out.push(src) }
      }
    }
  }
  const push = (i: number) => { if (!seen[i]) { seen[i] = 1; out.push(i) } }

  for (const o of w.ofKind('reclaim')) if (o.usable) push(endCell(o))
  for (const o of w.ofKind('loader')) push(endCell(o))
  for (const o of w.ofKind('returns')) push(o.cell)
  spread(0)
  // Zbytek: slepé konce, pak případné kruhy.
  let mark = out.length
  for (let i = 0; i < w.cellCount; i++) {
    if (c.next[i] < 0 && c.out0[i] < 0 && c.out1[i] < 0 && c.out2[i] < 0) push(i)
  }
  spread(mark)
  for (let i = 0; i < w.cellCount; i++) {
    mark = out.length
    push(i)
    spread(mark)
  }
  w.cellOrder = out

  markScreens(w)
  markReach(w)
  markFed(w)
  for (const o of w.ofKind('deposit')) {
    if (o.usable && !leads(w, o, TRAY_MASK)) { o.usable = false; o.issue = 'belt' }
  }
}

/** Rozdělovač bez filtru, za kterým je v jedné větvi dodatečná kontrola, do ní sám posílá jen podezřelé boxy. */
function markScreens(w: World): void {
  const c = w.cells
  for (const o of w.ofKind('splitter')) {
    c.screen[o.cell] = 0
    if (o.filter >= 0) continue
    const outs = [c.out0[o.cell], c.out1[o.cell], c.out2[o.cell]].filter((i) => i >= 0)
    const checked = outs.filter((out) => {
      for (let i = out, n = 0; i >= 0 && n < w.cellCount; i = c.next[i], n++) {
        const kind = w.objects.get(c.obj[i])!.kind
        if (kind === 'check') return true
        if (kind === 'merger' || kind === 'splitter') return false
      }
      return false
    })
    if (checked.length > 0 && checked.length < outs.length) c.screen[o.cell] = checked[0] + 1
  }
}

/** Dojede do buňky věc z objektu, který hledáme? Jde proti směru pásů. */
function comesFrom(w: World, cell: number, bit: number, wanted: (o: GameObject) => boolean): boolean {
  const c = w.cells
  const seen = new Set([cell])
  for (const i of seen) {
    if (wanted(w.objects.get(c.obj[i])!)) return true
    for (const src of [c.in0[i], c.in1[i], c.in2[i]]) {
      if (src >= 0 && c.takes[src] & bit && (!c.split[src] || branchMask(w, src, i) & bit)) seen.add(src)
    }
  }
  return false
}

/** Ke kterým gatům vede pás kufrů a ke kterým kontrolám pás z rentgenu. */
function markFed(w: World): void {
  for (const g of w.ofKind('gate')) g.fed = false
  for (const o of w.ofKind('loader')) {
    o.fed = o.usable && comesFrom(w, o.cell, itemBit(Item.BAG, o.airline), (x) => x.kind === 'counter' && x.airline === o.airline)
    const gate = gateOf(w, o)
    if (gate) gate.fed = o.fed
  }
  for (const o of w.ofKind('check')) {
    o.usable = leads(w, o, TRAY_MASK) && comesFrom(w, o.cell, ALERT_MASK, (x) => x.kind === 'xray')
    o.issue = o.usable ? null : 'feed'
  }
}

/**
 * Pro každou buňku spočítá masku věcí, které z ní dojedou k cíli: boxy k vyzvednutí,
 * kufry k nakládce své společnosti. Bere v úvahu průchody i filtry rozdělovačů.
 */
function markReach(w: World): void {
  const c = w.cells
  c.reach.fill(0)
  const stack: number[] = []
  const add = (cell: number, bits: number) => {
    // Za dodatečnou kontrolou je z podezřelého boxu zase obyčejný.
    if (c.slow[cell] === 4) bits |= (bits & TRAY_MASK) << 16
    const fresh = bits & ~c.reach[cell]
    if (fresh === 0) return
    c.reach[cell] |= fresh
    stack.push(cell)
  }
  for (const o of w.ofKind('reclaim')) if (o.usable) add(endCell(o), TRAY_MASK)
  for (const o of w.ofKind('returns')) if (o.usable) add(o.cell, EMPTY_BIT)
  for (const o of w.ofKind('loader')) if (o.usable) add(endCell(o), c.takes[o.cell])
  while (stack.length > 0) {
    const cell = stack.pop()!
    const bits = c.reach[cell] & c.takes[cell]
    for (const src of [c.in0[cell], c.in1[cell], c.in2[cell]]) {
      if (src >= 0) add(src, bits & c.takes[src] & (c.split[src] ? branchMask(w, src, cell) : -1))
    }
  }
}

/** Co smí filtr rozdělovače pustit do dané větve. */
export function branchMask(w: World, splitter: number, out: number): number {
  const c = w.cells
  const o = w.objects.get(c.obj[splitter])!
  if (o.filter < 0) return c.screen[splitter] === 0 ? -1 : c.screen[splitter] - 1 === out ? ALERT_MASK : ~ALERT_MASK
  const own = o.filter === FILTER_ALERT ? ALERT_MASK : itemBit(Item.TRAY, o.filter) | itemBit(Item.BAG, o.filter) | itemBit(Item.ALERT, o.filter)
  const chosen = o.filterOut === 0 ? c.out0[splitter] : o.filterOut === 1 ? c.out1[splitter] : c.out2[splitter]
  return out === chosen ? own : ~own
}

/** Box ztratí místo na mapě a počká, až ho `rehomeStrays` vrátí do nejbližší zóny. */
export function makeStray(w: World, box: number, tile: number): void {
  const b = w.boxes.f
  if (b.kind[box] === Item.EMPTY) {
    w.boxes.remove(box)
    w.traysLoose++
    return
  }
  b.loc[box] = Loc.STRAY
  // Obsluha ho po přestavbě prohlédne stranou.
  b.alert[box] = 0
  b.ref[box] = tile
  w.strays++
  ungroup(w, b.owner[box])
}

/** Skupina se roztrhla. Každý kus teď jede sám, aby na zbytek nikdo nečekal. */
export function ungroup(w: World, owner: number): void {
  const b = w.boxes.f
  for (let i = 0; i < w.boxes.hi; i++) if (b.alive[i] && b.owner[i] === owner) b.last[i] = 1
  const c = w.cells
  for (let i = 0; i < w.cellCount; i++) {
    if (c.lockOwner[i] === owner) { c.lockOwner[i] = -1; c.lockSrc[i] = -1 }
    if (c.group[i] === owner) { c.group[i] = -1; c.out[i] = -1 }
  }
}

function inZone(w: World, box: number, o: GameObject): boolean {
  const b = w.boxes.f
  return b.alive[box] === 1 && b.loc[box] === Loc.ZONE && b.ref[box] === o.id
}

/** Sebere všechny boxy z objektu před jeho zbouráním nebo přesunem. */
export function extractBoxes(w: World, o: GameObject): void {
  const c = w.cells
  if (o.cell >= 0) {
    for (let i = o.cell; i < o.cell + cellsOf(o); i++) {
      if (c.item[i] < 0) continue
      const box = c.item[i]
      c.item[i] = -1
      makeStray(w, box, c.tile[i])
    }
  }
  for (const box of o.pending) makeStray(w, box, o.tiles[0])
  o.pending = []
  if (o.kind === 'reclaim') {
    for (let i = 0; i < w.boxes.hi; i++) if (inZone(w, i, o)) makeStray(w, i, o.tiles[0])
  }
}

/** Kam se věc vrací: box k odkládání nebo vyzvednutí, kufr k přepážce nebo nakládce. */
function homeKind(w: World, box: number): 'deposit' | 'reclaim' | 'counter' | 'loader' {
  const b = w.boxes.f
  if (b.kind[box] === Item.BAG) return b.screened[box] ? 'loader' : 'counter'
  return b.screened[box] ? 'reclaim' : 'deposit'
}

/** Vrátí věci po bourání do nejbližší stanice, ze které dojedou k cíli. */
export function rehomeStrays(w: World): void {
  const c = w.cells
  // Kontrola zmizela nebo k ní nevede pás: podezřelé věci pokračují jako ostatní.
  for (let i = 0; i < w.cellCount; i++) {
    const box = c.item[i]
    if (box >= 0 && w.boxes.f.alert[box] === 1 && !(c.reach[i] & bitOf(w, box))) w.boxes.f.alert[box] = 0
  }
  for (const kind of ['deposit', 'counter', 'loader'] as const) {
    for (const o of w.ofKind(kind)) {
      const lost = o.pending.filter((box) => !(o.usable && leads(w, o, bitOf(w, box))))
      if (lost.length > 0) o.pending = o.pending.filter((box) => !lost.includes(box))
      for (const box of lost) makeStray(w, box, o.tiles[0])
      if (kind !== 'loader') continue
      // Gate mohl změnit společnost, její kufry tu už nemají co dělat.
      for (let i = o.cell; i < o.cell + cellsOf(o); i++) {
        const box = c.item[i]
        if (box < 0 || (c.reach[i] & bitOf(w, box))) continue
        c.item[i] = -1
        makeStray(w, box, c.tile[i])
      }
    }
  }
  for (const o of w.ofKind('reclaim')) {
    if (o.usable) continue
    for (let i = 0; i < w.boxes.hi; i++) if (inZone(w, i, o)) makeStray(w, i, o.tiles[0])
  }
  if (w.strays === 0) return
  const b = w.boxes.f
  for (let i = 0; i < w.boxes.hi; i++) {
    if (!b.alive[i] || b.loc[i] !== Loc.STRAY) continue
    const kind = homeKind(w, i)
    let best: GameObject | null = null
    let bestDist = Infinity
    for (const o of w.ofKind(kind)) {
      if (!o.usable || (kind !== 'reclaim' && !leads(w, o, bitOf(w, i)))) continue
      const d = distance(w, b.ref[i], o.tiles[0])
      if (d < bestDist) { best = o; bestDist = d }
    }
    if (!best) continue
    b.ref[i] = best.id
    if (kind === 'reclaim') b.loc[i] = Loc.ZONE
    else { b.loc[i] = Loc.PENDING; best.pending.push(i) }
    w.strays--
  }
}

/** Věci, které uvázly na místě, odkud nedojedou k cíli. */
export function strandedBoxes(w: World): number {
  const c = w.cells
  let n = w.strays
  for (let i = 0; i < w.cellCount; i++) if (c.item[i] >= 0 && !(c.reach[i] & bitOf(w, c.item[i]))) n++
  for (const o of w.objects.values()) for (const box of o.pending) if (!leads(w, o, bitOf(w, box))) n++
  return n
}
