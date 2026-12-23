import { PorterState, State, TICKS_PER_SECOND, toTicks, type GameObject, type Porter, type World } from '../state.ts'
import { nextTile, staffFieldOf } from '../world/flow.ts'
import { distance } from '../world/geometry.ts'

/** Vratné body, ze kterých odkládací zóna bere boxy. Nejbližší první. */
function returnsNear(w: World, deposit: GameObject): GameObject[] {
  return w.ofKind('returns')
    .filter((r) => r.usable && gap(w, r, deposit) <= w.data.returnRange)
    .sort((a, b) => gap(w, a, deposit) - gap(w, b, deposit) || a.id - b.id)
}

function gap(w: World, r: GameObject, deposit: GameObject): number {
  return Math.min(...deposit.tiles.map((t) => distance(w, r.tiles[0], t)))
}

/** Cestující si vezme všechny boxy najednou, nebo počká. */
export function takeTrays(w: World, person: number, deposit: GameObject): boolean {
  const p = w.people.f
  const need = p.boxes[person]
  for (const r of returnsNear(w, deposit)) {
    if (r.trays < need) continue
    r.trays -= need
    p.trays[person] = need
    return true
  }
  return false
}

/** Boxy z bouraného objektu putují do skladu. */
export function emptyTrays(w: World, o: GameObject): void {
  w.traysLoose += o.trays + (o.porter?.load ?? 0)
  o.trays = 0
  o.porter = null
}

/** Po změně mapy ověří dosah vratných bodů a postaví nosiče na platná pole. */
export function rebuildTrays(w: World): void {
  const deposits = w.ofKind('deposit')
  for (const r of w.ofKind('returns')) {
    if (r.usable && !deposits.some((d) => gap(w, r, d) <= w.data.returnRange)) {
      r.usable = false
      r.issue = 'deposit'
    }
    if (!r.usable) { emptyTrays(w, r); continue }
    const home = r.spots[0]
    r.porter ??= { tile: home, to: home, prog: 0, dur: 1, state: PorterState.IDLE, target: 0, load: 0, timer: 0 }
    const h = r.porter
    if (!w.staffWalkable[h.to]) { h.tile = home; h.to = home }
  }
  for (const d of deposits) {
    if (d.usable && returnsNear(w, d).length === 0) { d.usable = false; d.issue = 'returns' }
  }
  // Z nefunkčního vyzvednutí by boxy nikdo neodvezl.
  for (const o of w.ofKind('reclaim')) if (!o.usable) emptyTrays(w, o)
  restock(w)
}

/** Boxy ze skladu doplní k vratným bodům, kterým jich chybí nejvíc. */
function restock(w: World): void {
  while (w.traysLoose > 0) {
    let best: GameObject | null = null
    for (const r of w.ofKind('returns')) {
      if (r.usable && r.trays < w.data.returnCapacity && (!best || r.trays < best.trays)) best = r
    }
    if (!best) return
    best.trays++
    w.traysLoose--
  }
}

export function updateTrays(w: World): void {
  if (w.traysLoose > 0 && w.tick % TICKS_PER_SECOND === 0) restock(w)
  for (const r of w.ofKind('returns')) {
    const h = r.porter
    if (!h) continue
    if (h.to !== h.tile) {
      if (++h.prog < h.dur) continue
      h.tile = h.to
    }
    if (h.timer > 0) {
      if (--h.timer === 0) handle(w, r, h)
    } else if (h.state === PorterState.IDLE) {
      if ((w.tick + r.id) % 5 === 0) findWork(w, r, h)
    } else {
      go(w, r, h)
    }
  }
}

function go(w: World, r: GameObject, h: Porter): void {
  const goal = h.state === PorterState.BACK ? r : w.objects.get(h.target)
  const field = goal?.usable ? staffFieldOf(w, goal) : null
  if (!field || field[h.tile] < 0) {
    // Cíl zmizel. S nákladem se vrací domů, bez něj hledá jinou práci. Bez cesty domů čeká.
    if (h.state === PorterState.FETCH) h.state = h.load > 0 ? PorterState.BACK : PorterState.IDLE
    return
  }
  if (field[h.tile] === 0) {
    h.timer = toTicks(w.data.porterSeconds)
    return
  }
  const next = nextTile(w, field, h.tile)
  if (next < 0) return
  const diagonal = distance(w, h.tile, next) === 2
  h.to = next
  h.prog = 0
  h.dur = Math.max(1, Math.round((diagonal ? Math.SQRT2 : 1) * toTicks(1 / w.data.walkSpeed)))
}

/** Naloží u vyzvednutí nebo složí doma. */
function handle(w: World, r: GameObject, h: Porter): void {
  if (h.state === PorterState.BACK) {
    r.trays += h.load
    h.load = 0
    h.state = PorterState.IDLE
    return
  }
  const from = w.objects.get(h.target)
  if (from) {
    const n = Math.min(w.data.porterCarry - h.load, from.trays)
    from.trays -= n
    h.load += n
  }
  h.state = h.load > 0 ? PorterState.BACK : PorterState.IDLE
}

function findWork(w: World, r: GameObject, h: Porter): void {
  const carry = w.data.porterCarry
  const short = isShort(w, r)
  let best: GameObject | null = null
  let bestScore = 0
  for (const o of w.ofKind('reclaim')) {
    if (!o.usable || o.trays === 0) continue
    const field = staffFieldOf(w, o)
    if (field[h.tile] < 0) continue
    let left = o.trays
    for (const other of w.ofKind('returns')) {
      if (other !== r && other.porter?.state === PorterState.FETCH && other.porter.target === o.id) left -= carry
    }
    if (left <= 0) continue
    // Plná zóna stojí, tam se jede vždy. Jinak se kvůli pár boxům nevyplatí jít, dokud je zásoba.
    const full = o.trays >= w.data.reclaimLimit
    if (!full && r.trays >= w.data.returnCapacity) continue
    if (!full && !short && left < carry && r.trays >= w.data.returnCapacity / 2) continue
    const score = (full ? 1000 : 0) + Math.min(left, carry) * 10 / (field[h.tile] + 5) + 1
    if (score > bestScore) { best = o; bestScore = score }
  }
  if (!best && short) {
    // Nouze: vzít od jiného vratného bodu. Když boxy chybí i tam, bere jen bod s nižším číslem,
    // jinak by si je dva body držely po troškách a nikdo by se nedočkal.
    for (const o of w.ofKind('returns')) {
      if (o === r || !o.usable || o.trays === 0 || (isShort(w, o) && o.id < r.id) || staffFieldOf(w, o)[h.tile] < 0) continue
      if (!best || o.trays > best.trays) best = o
    }
  }
  if (!best) return
  h.target = best.id
  h.state = PorterState.FETCH
}

/** Čeká v dosahu někdo na boxy? */
function isShort(w: World, r: GameObject): boolean {
  for (const d of w.ofKind('deposit')) {
    if (d.usable && d.slots.some((i) => i >= 0 && w.people.f.state[i] === State.WAIT_TRAYS) &&
      gap(w, r, d) <= w.data.returnRange) return true
  }
  return false
}
