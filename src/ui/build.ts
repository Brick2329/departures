import type { Kind } from '../data/objects.ts'
import type { Ghost, LaneGhost, View } from '../render/view.ts'
import { World, type GameObject } from '../sim/state.ts'
import { hasLane } from '../sim/world/queues.ts'
import { checkLane, checkPlacement, nextLook, type BuildError, type Command } from '../sim/world/build.ts'
import { accessTiles, distance, footprint, side } from '../sim/world/geometry.ts'
import type { GameData } from '../data/game.ts'
import type { MapObject } from '../worker/protocol.ts'
import { button, byId, el } from './dom.ts'
import { dialogOpen } from './dialog.ts'
import { icon, thumbnail } from './icons.ts'
import { czk, NAMES } from './names.ts'

type Tool = { type: 'select' } | { type: 'remove' } | { type: 'build'; kind: Kind } | { type: 'move'; id: number } | { type: 'lane' }

/** Stavby v liště po skupinách a jejich klávesy. */
const GROUPS: [string, [Kind, string][]][] = [
  ['Odbavení', [['counter', '1'], ['deposit', '2'], ['returns', '7']]],
  ['Pásy', [['belt', '3'], ['underpass', '8'], ['merger', '9'], ['splitter', '0'], ['crossing', '-']]],
  ['Kontrola', [['xray', '4'], ['frame', '5'], ['reclaim', '6'], ['check', 'C'], ['search', 'H']]],
  ['Obchod', [['shop', 'O']]],
]
const KINDS = GROUPS.flatMap(([, list]) => list)
/** Klávesy, kterými se drží posun mapy, a kam se mapa hýbe. */
const PANS: Record<string, [number, number]> = {
  ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], KeyA: [1, 0], KeyD: [-1, 0], KeyW: [0, 1], KeyS: [0, -1],
}

interface Hooks {
  send: (list: Command[]) => void
  select: (id: number) => void
  reject: (e: BuildError) => void
  togglePause: () => void
  toggleOverlay: () => void
  /** Klávesa, která nepatří stavění. Vrátí true, když ji hra zná. */
  key: (code: string) => boolean
  /** Esc, když už není co rušit. */
  menu: () => void
  /** Zvuk k tomu, co hráč udělal. */
  sound: (name: 'pick' | 'build' | 'belt' | 'remove' | 'turn') => void
  /** Klepnutí na zamčenou stavbu. */
  locked: (e: BuildError) => void
  /** Další vylepšení vybraného objektu. */
  upgrade: () => void
}

/** Stavění myší a klávesami. Platnost ověřuje stejným pravidlem jako simulace. */
export class Builder {
  selected = 0
  objects = new Map<number, MapObject>()
  /** Kopie rozložení mapy, bez lidí a boxů. */
  private mirror!: World
  private tool: Tool = { type: 'select' }
  private rot = 0
  private flip = false
  private hover = { x: -1, y: -1 }
  /** V hlavním menu se nestaví. */
  enabled = false
  private readonly held = new Set<string>()
  private pointer: { x: number; y: number } | null = null
  /** Pole tažené trasy pásu. */
  private path: { x: number; y: number }[] | null = null
  private drag: { x: number; y: number; moved: boolean; button: number } | null = null
  /** Peníze a odemčení, podle kterých se lišta zašedí. */
  private money = 0
  private free = false
  private sorting = false
  private reputation = 0
  private hint = ''
  private readonly buttons = new Map<string, HTMLButtonElement>()
  private readonly view: View
  private readonly hooks: Hooks

  constructor(view: View, hooks: Hooks) {
    this.view = view
    this.hooks = hooks
    const add = (key: string, label: string, hint: string, tool: Tool, picture: Element) => {
      const b = button(null, () => { this.hooks.sound('pick'); this.use(tool) })
      b.append(el('span', { className: 'picture' }, picture as HTMLElement), el('span', { className: 'name' }, label), el('small', {}), el('kbd', {}, hint))
      this.buttons.set(key, b)
      return b
    }
    const group = (name: string, ...list: HTMLElement[]) => el('div', { className: 'group', role: 'group', ariaLabel: name }, ...list)
    byId('tools').append(
      group('Nástroje', add('select', 'Vybrat', 'Esc', { type: 'select' }, icon('select', 24)), add('remove', 'Bourat', 'X', { type: 'remove' }, icon('remove', 24)),
        add('lane', 'Pásky', 'P', { type: 'lane' }, icon('lane', 24))),
      ...GROUPS.map(([name, list]) => group(name, ...list.map(([kind, key]) => add(kind, NAMES[kind], key, { type: 'build', kind }, thumbnail(kind, 46, 34))))))
    this.listen()
    this.use({ type: 'select' })
  }

  setMap(data: GameData, list: MapObject[]): void {
    this.objects = new Map(list.map((o) => [o.id, o]))
    this.mirror = new World({ ...data, map: { ...data.map } }, [], 0)
    // Na ověření stavby stačí to, co o objektu ví mapa.
    for (const o of list) this.mirror.objects.set(o.id, o as unknown as GameObject)
    this.mirror.resizeMaps()
    for (const o of list) if (o.mouth >= 0) this.mirror.reserved[o.mouth] = 1
    if (!this.objects.has(this.selected)) this.pick(0)
    this.showFunds(this.money, this.free, this.sorting, this.reputation)
    if (this.tool.type === 'move' && !this.objects.has(this.tool.id)) this.use({ type: 'select' })
    this.draw()
  }

  /** Ceny a zámky v liště. */
  setFunds(money: number, free: boolean, sorting: boolean, reputation: number): void {
    if (this.money !== money || this.free !== free || this.sorting !== sorting || this.reputation !== reputation) this.showFunds(money, free, sorting, reputation)
  }

  private showFunds(money: number, free: boolean, sorting: boolean, reputation: number): void {
    this.reputation = reputation
    this.money = money
    this.free = free
    this.sorting = sorting
    for (const [kind] of KINDS) {
      const b = this.buttons.get(kind)!
      const def = this.mirror.data.objects[kind]
      const locked = this.lockOf(kind)
      b.classList.toggle('locked', locked !== null)
      b.classList.toggle('poor', !locked && !free && money < def.price)
      b.title = locked === 'locked' ? 'Odemkne se s kontraktem druhé společnosti' : locked ? `Odemkne se při reputaci ${def.reputation}` : def.wage ? `Mzda ${czk(def.wage * def.staff)} za den` : ''
      b.querySelector('small')!.textContent = locked === 'reputation' ? `reputace ${def.reputation}` : locked ? 'zamčeno' : free ? 'zdarma' : czk(def.price)
    }
    const lane = this.buttons.get('lane')!
    lane.title = 'Vyznač páskami, kudy se má fronta vinout'
    lane.querySelector('small')!.textContent = free ? 'zdarma' : `${this.mirror.data.lanePrice} Kč/pole`
    this.draw()
  }

  private lockOf(kind: Kind): BuildError | null {
    const def = this.mirror.data.objects[kind]
    return this.free || this.mirror.data.unlockAll ? null : def.locked && !this.sorting ? 'locked' : this.reputation < (def.reputation ?? 0) ? 'reputation' : null
  }

  use(tool: Tool): void {
    const lock = tool.type === 'build' && this.mirror ? this.lockOf(tool.kind) : null
    if (lock) return this.hooks.locked(lock)
    this.tool = tool
    this.path = null
    if (tool.type === 'build' || tool.type === 'remove') this.pick(0)
    if (tool.type === 'lane') this.flip = false
    const active = tool.type === 'build' ? tool.kind : tool.type
    for (const [key, b] of this.buttons) b.setAttribute('aria-pressed', String(key === active))
    const wall = tool.type === 'build' && this.mirror?.data.objects[tool.kind].zone === 'wall'
    this.hint = tool.type === 'remove' ? 'Klikni nebo táhni přes objekty · Esc konec'
      : tool.type === 'lane' ? `Táhni od stanice tam, kudy se má fronta vinout, nejvýš ${this.mirror?.data.laneMax ?? 40} polí · Esc konec`
      : tool.type === 'select' ? ''
      : tool.type === 'build' && tool.kind === 'belt' ? 'Táhni ve směru jízdy, přes stěnu vznikne tunel sám · R otočit jeden pás · Esc konec'
      : tool.type === 'build' && tool.kind === 'returns' ? `Odkládání musí být do ${this.mirror?.data.returnRange ?? 6} polí · Esc konec`
      : tool.type === 'build' && tool.kind === 'underpass' ? 'Pás pod podlahou, lidé přes něj přejdou · R otočit · Esc konec'
      : tool.type === 'build' && tool.kind === 'check' ? 'Veď do ní jednu větev rozdělovače za rentgenem a odtud zpátky na pás · R otočit · F obsluha z druhé strany · Esc konec'
      : wall ? 'Přilne ke stěně · Esc konec' : 'R otočit · F přístup z druhé strany · Esc konec'
    byId('stage').dataset.tool = tool.type === 'move' ? 'build' : tool.type
    this.draw()
  }

  pick(id: number): void {
    if (this.selected === id) return
    this.selected = id
    this.hooks.select(id)
    this.draw()
  }

  rotate(): void {
    if (this.tool.type === 'select') {
      const o = this.objects.get(this.selected)
      if (o && this.mirror.data.objects[o.kind].fixed) this.hooks.reject('fixed')
      else if (o) this.hooks.send([{ type: 'rotate', id: o.id }])
      return
    }
    this.rot = (this.rot + 1) % 4
    this.hooks.sound('turn')
    this.draw()
  }

  startMove(): void {
    const o = this.objects.get(this.selected)
    if (!o) return
    if (this.mirror.data.objects[o.kind].fixed) return this.hooks.reject('fixed')
    this.rot = o.rot
    this.flip = o.flip
    this.use({ type: 'move', id: o.id })
  }

  removeSelected(): void {
    const o = this.objects.get(this.selected)
    if (o && this.mirror.data.objects[o.kind].fixed) this.hooks.reject('fixed')
    else if (o) { this.hooks.sound('remove'); this.hooks.send([{ type: 'remove', id: this.selected }]) }
  }

  private objectAt(x: number, y: number): MapObject | null {
    const w = this.mirror
    if (!w || x < 0 || y < 0 || x >= w.width || y >= w.height) return null
    return this.objects.get(w.objectAt[y * w.width + x]) ?? null
  }

  /** Umístění pod kurzorem. Průchody přilnou ke stěně a nedají se otočit. */
  private spot(kind: Kind): { x: number; y: number; rot: number } {
    const def = this.mirror.data.objects[kind]
    // Vratný tunel vede opačně, druhé pole ve směru jízdy má taky ve stěně.
    if (kind === 'chute') return { x: this.mirror.wallX, y: this.hover.y, rot: 2 }
    if (def.zone === 'wall') return { x: this.mirror.wallX - Math.floor(def.length / 2), y: this.hover.y, rot: 0 }
    const across = this.rot % 2 === 1
    const w = across ? def.width : def.length
    const h = across ? def.length : def.width
    return { x: this.hover.x - Math.floor((w - 1) / 2), y: this.hover.y - Math.floor((h - 1) / 2), rot: this.rot }
  }

  private ghost(kind: Kind, x: number, y: number, rot: number, ignore = 0): Ghost | null {
    const w = this.mirror
    const fp = footprint(w, w.data.objects[kind], x, y, rot, this.flip)
    if (!fp) return null
    const def = w.data.objects[kind]
    const people = def.slots > 0 || kind === 'gate' // nosič přijde k vratnému bodu odkudkoli
    return {
      kind, x, y, look: kind === 'shop' ? nextLook(this.objects.values()) : 0, flip: this.flip, tiles: fp.tiles, rot, ok: checkPlacement(w, kind, x, y, rot, ignore) === null,
      access: people ? accessTiles(w, kind, fp.tiles, rot, this.flip).filter((t) => side(w, t) !== 0) : [],
    }
  }

  /** Stanice, od které se táhne fronta, a její pole. Tah smí začít na stanici, u ní i na jejím místě obsluhy. */
  private lanePlan(path: { x: number; y: number }[]): { station: GameObject; tiles: number[]; error: BuildError | null } | null {
    const w = this.mirror
    const inside = path.filter((p) => p.x >= 0 && p.y >= 0 && p.x < w.width && p.y < w.height).map((p) => p.y * w.width + p.x)
    if (inside.length === 0) return null
    const near = (o: GameObject) => (o.tiles.includes(inside[0]) || o.spots.includes(inside[0]) ? 0 : Math.min(9, ...o.spots.map((s) => distance(w, s, inside[0]))))
    let station: GameObject | null = null
    for (const o of w.objects.values()) if (hasLane(w, o.kind) && near(o) <= 1 && (!station || near(o) < near(station))) station = o
    if (!station) return null
    const own = station
    // Na místech obsluhy fronta nestojí, začíná až za nimi.
    let from = 0
    while (from < inside.length && (own.tiles.includes(inside[from]) || own.spots.includes(inside[from]))) from++
    const tiles = inside.slice(from)
    const cost = (tiles.length - own.lane.length) * w.data.lanePrice
    return { station, tiles, error: checkLane(w, own, tiles) ?? (!this.free && cost > this.money ? 'noMoney' : null) }
  }

  /** Stanice, jejíž pásky jsou na poli. */
  private laneOwner(x: number, y: number): MapObject | null {
    const w = this.mirror
    if (!w || x < 0 || y < 0 || x >= w.width || y >= w.height) return null
    return this.objects.get(w.laneAt[y * w.width + x]) ?? null
  }

  /**
   * Trasa pásu jako příkazy: nové pásy položí, stávající na trase jen otočí. Kde trasa přejede stěnu,
   * vznikne tunel: ven z haly pro kufry, zpátky do haly pro prázdné boxy.
   */
  private beltPlan(path: { x: number; y: number }[]): { command: Command; ghost: Ghost }[] {
    const out: { command: Command; ghost: Ghost }[] = []
    const wall = this.mirror.wallX
    path.forEach((p, i) => {
      const next = path[i + 1]
      const prev = path[i - 1]
      const from = next ? p : prev
      const to = next ?? p
      const rot = from ? (to.x > from.x ? 0 : to.x < from.x ? 2 : to.y > from.y ? 1 : 3) : this.rot
      const here = this.objectAt(p.x, p.y)
      // Tah smí začít i skončit na stanici, její pole se jen přeskočí.
      if (here && here.kind !== 'belt') return
      if (p.x === wall && rot % 2 === 0) {
        // Tunel zabírá i pole před stěnou, pás tam nahradí.
        const before = rot === 0 ? wall - 1 : wall + 1
        const kind = rot === 0 ? 'tunnel' : 'chute'
        const x = Math.min(wall, rot === 0 ? before : wall)
        const ghost = this.ghost(kind, x, p.y, rot)
        while (out.length > 0 && out[out.length - 1].ghost.x === before && out[out.length - 1].ghost.y === p.y) out.pop()
        if (ghost) out.push({ ghost, command: { type: 'place', kind, x, y: p.y, rot } })
        return
      }
      if (here && (here.rot === rot || (!next && path.length > 1))) return
      const ghost = this.ghost('belt', p.x, p.y, rot, here?.id)
      if (!ghost) return
      if (prev && next) {
        const feed = p.x > prev.x ? 0 : p.x < prev.x ? 2 : p.y > prev.y ? 1 : 3
        ghost.bend = feed === (rot + 3) % 4 ? 1 : feed === (rot + 1) % 4 ? -1 : 0
      }
      out.push({
        ghost,
        command: here ? { type: 'move', id: here.id, x: p.x, y: p.y, rot } : { type: 'place', kind: 'belt', x: p.x, y: p.y, rot },
      })
    })
    return out
  }

  draw(): void {
    if (!this.mirror) return
    const ghosts: Ghost[] = []
    let price = 0
    let marked = this.objects.get(this.selected) ?? null
    const t = this.tool
    let lane: LaneGhost | null = null
    if (t.type === 'lane') {
      const plan = this.lanePlan(this.path ?? [this.hover])
      marked = plan ? this.objects.get(plan.station.id) ?? null : null
      if (plan && this.path) {
        lane = { tiles: plan.tiles, ok: plan.error === null }
        price = Math.max(0, plan.tiles.length * this.mirror.data.lanePrice)
      }
    } else if (t.type === 'build' && t.kind === 'belt') {
      for (const p of this.beltPlan(this.path ?? [this.hover])) {
        if (p.command.type === 'place') price += this.mirror.data.objects[p.command.kind].price
        if (!this.free && price > this.money) p.ghost.ok = false
        ghosts.push(p.ghost)
      }
    } else if (t.type === 'build' || t.type === 'move') {
      const kind = t.type === 'build' ? t.kind : this.objects.get(t.id)!.kind
      const s = this.spot(kind)
      const g = this.ghost(kind, s.x, s.y, s.rot, t.type === 'move' ? t.id : 0)
      if (t.type === 'build') price = this.mirror.data.objects[kind].price
      if (g && !this.free && price > this.money) g.ok = false
      if (g) ghosts.push(g)
    } else if (t.type === 'remove') marked = this.objectAt(this.hover.x, this.hover.y) ?? this.laneOwner(this.hover.x, this.hover.y)
    byId('hint').textContent = (price > 0 && !this.free ? `${czk(price)} · ` : '') + this.hint
    if (marked && t.type === 'remove' && this.mirror.data.objects[marked.kind].fixed) marked = null
    this.view.mark(ghosts, marked, t.type === 'remove', lane ?? (t.type === 'remove' && marked && !this.objectAt(this.hover.x, this.hover.y) ? { tiles: marked.lane, ok: false } : null))
  }

  private press(): void {
    const t = this.tool
    const { x, y } = this.hover
    if (t.type === 'remove') return this.removeHere()
    if (t.type === 'lane' || (t.type === 'build' && t.kind === 'belt')) { this.path = [{ x, y }]; return }
    if (t.type !== 'build' && t.type !== 'move') return
    const kind = t.type === 'build' ? t.kind : this.objects.get(t.id)!.kind
    const s = this.spot(kind)
    const error = checkPlacement(this.mirror, kind, s.x, s.y, s.rot, t.type === 'move' ? t.id : 0)
    if (error) return this.hooks.reject(error)
    this.hooks.sound('build')
    if (t.type === 'build') this.hooks.send([{ type: 'place', kind, ...s, flip: this.flip }])
    else {
      this.hooks.send([{ type: 'move', id: t.id, ...s, flip: this.flip }])
      this.use({ type: 'select' })
    }
  }

  private removeHere(): void {
    const o = this.objectAt(this.hover.x, this.hover.y)
    if (!o) {
      const owner = this.laneOwner(this.hover.x, this.hover.y)
      if (!owner) return
      for (const t of owner.lane) this.mirror.laneAt[t] = 0
      return this.hooks.send([{ type: 'lane', id: owner.id, tiles: [] }])
    }
    if (this.mirror.data.objects[o.kind].fixed) return this.drag?.moved ? undefined : this.hooks.reject('fixed')
    // Odebrat hned i z kopie, aby tažení neposlalo stejný objekt dvakrát.
    for (const t of o.tiles) this.mirror.objectAt[t] = 0
    this.hooks.sound('remove')
    this.hooks.send([{ type: 'remove', id: o.id }])
  }

  /** Prodlouží trasu do nového pole. Návrat o krok zpět ji zkrátí. */
  private extend(): void {
    const path = this.path!
    for (;;) {
      const last = path[path.length - 1]
      const dx = this.hover.x - last.x
      const dy = this.hover.y - last.y
      if (dx === 0 && dy === 0) return
      const next = Math.abs(dx) >= Math.abs(dy) ? { x: last.x + Math.sign(dx), y: last.y } : { x: last.x, y: last.y + Math.sign(dy) }
      const known = path.findIndex((p) => p.x === next.x && p.y === next.y)
      if (known >= 0) path.length = known + 1
      else path.push(next)
    }
  }

  private finishPath(): void {
    if (this.tool.type === 'lane') {
      const plan = this.lanePlan(this.path!)
      this.path = null
      if (!plan || plan.error) this.hooks.reject(plan?.error ?? 'laneStart')
      else { this.hooks.sound('build'); this.hooks.send([{ type: 'lane', id: plan.station.id, tiles: plan.tiles }]) }
      return
    }
    const plan = this.beltPlan(this.path!)
    this.path = null
    const good = plan.filter((p) => p.ghost.ok)
    if (good.length > 0) { this.hooks.sound('belt'); this.hooks.send(good.map((p) => p.command)) }
    if (good.length < plan.length) {
      const cost = plan.reduce((n, { command: c }) => n + (c.type === 'place' ? this.mirror.data.objects[c.kind].price : 0), 0)
      this.hooks.reject(!this.free && cost > this.money ? 'noMoney' : 'wrongZone')
    }
  }

  /** Plynulý posun mapy drženou klávesou nebo kurzorem u kraje. Volá se každý snímek. */
  drift(seconds: number, edge: boolean): void {
    if (!this.enabled || dialogOpen()) { this.held.clear(); return }
    let x = 0
    let y = 0
    for (const code of this.held) { x += PANS[code][0]; y += PANS[code][1] }
    if (edge && this.pointer && !this.drag) {
      const { x: px, y: py } = this.pointer
      if (px < 6) x++
      if (px > innerWidth - 6) x--
      if (py < 6) y++
      if (py > innerHeight - 6) y--
    }
    if (x === 0 && y === 0) return
    const step = 900 * seconds / Math.max(1, Math.hypot(x, y))
    this.view.pan(x * step, y * step)
  }

  /** Zvýrazní v liště stavbu, kterou má hráč postavit jako další. */
  suggest(kind: Kind | null): void {
    for (const [key, b] of this.buttons) b.classList.toggle('suggested', key === kind)
  }

  private listen(): void {
    const stage = byId('stage')
    stage.addEventListener('contextmenu', (e) => e.preventDefault())
    stage.addEventListener('pointerdown', (e) => {
      if (!this.mirror || !this.enabled) return
      ;(document.activeElement as HTMLElement | null)?.blur()
      stage.setPointerCapture(e.pointerId)
      this.hover = this.view.tileAt(e.clientX, e.clientY)
      this.drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button }
      if (e.button === 0) this.press()
      this.draw()
    })
    stage.addEventListener('pointermove', (e) => {
      if (!this.mirror || !this.enabled) return
      const d = this.drag
      if (d && (d.button !== 0 || this.tool.type === 'select')) {
        if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return
        d.moved = true
        stage.dataset.pan = ''
        this.view.pan(e.clientX - d.x, e.clientY - d.y)
        d.x = e.clientX
        d.y = e.clientY
        return
      }
      const at = this.view.tileAt(e.clientX, e.clientY)
      if (at.x === this.hover.x && at.y === this.hover.y) return
      this.hover = at
      if (this.path) this.extend()
      else if (d && this.tool.type === 'remove') { d.moved = true; this.removeHere() }
      this.draw()
    })
    const release = (e: PointerEvent) => {
      const d = this.drag
      this.drag = null
      delete stage.dataset.pan
      if (!d) return
      if (this.path) this.finishPath()
      else if (!d.moved && d.button === 0 && this.tool.type === 'select') {
        this.pick((this.objectAt(this.hover.x, this.hover.y) ?? this.laneOwner(this.hover.x, this.hover.y))?.id ?? 0)
      } else if (!d.moved && d.button === 2) this.use({ type: 'select' })
      this.hover = this.view.tileAt(e.clientX, e.clientY)
      this.draw()
    }
    stage.addEventListener('pointerup', release)
    stage.addEventListener('pointercancel', () => { this.drag = null; this.path = null; delete stage.dataset.pan; this.draw() })
    stage.addEventListener('wheel', (e) => {
      e.preventDefault()
      if (!this.enabled) return
      const unit = e.deltaMode === 1 ? 16 : 1
      this.view.zoom(Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY)
    }, { passive: false })

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey || !this.mirror || !this.enabled || dialogOpen()) return
      const kind = KINDS.find(([, key]) => key === digit(e))?.[0]
      if (kind) this.use({ type: 'build', kind })
      else if (e.code === 'Space') { if (!e.repeat) this.hooks.togglePause() }
      else if (e.key === 'Escape') {
        if (this.tool.type === 'select' && this.selected === 0) this.hooks.menu()
        else { this.use({ type: 'select' }); this.pick(0) }
      } else if (PANS[e.code]) this.held.add(e.code)
      else if (e.code === 'KeyQ') this.hooks.toggleOverlay()
      else if (e.code === 'KeyR') this.rotate()
      else if (e.code === 'KeyF') { this.flip = !this.flip; this.draw() }
      else if (e.code === 'KeyM') this.startMove()
      else if (e.code === 'KeyU') { if (this.selected) this.hooks.upgrade() }
      else if (e.code === 'KeyP') this.use({ type: 'lane' })
      else if (e.code === 'KeyX') this.use({ type: 'remove' })
      else if (e.key === 'Delete' || e.key === 'Backspace') this.removeSelected()
      else if (!this.hooks.key(e.code)) return
      e.preventDefault()
    })
    window.addEventListener('keyup', (e) => this.held.delete(e.code))
    window.addEventListener('blur', () => { this.held.clear(); this.pointer = null })
    window.addEventListener('pointermove', (e) => { this.pointer = { x: e.clientX, y: e.clientY } })
    document.addEventListener('pointerleave', () => { this.pointer = null })
  }
}

/** Klávesa stavby podle polohy, na české klávesnici jsou bez Shiftu písmena. */
function digit(e: KeyboardEvent): string {
  if (/^(Digit|Numpad)\d$/.test(e.code)) return e.code.slice(-1)
  if (['KeyO', 'KeyC', 'KeyH'].includes(e.code)) return e.code.slice(-1)
  return e.code === 'Minus' || e.code === 'NumpadSubtract' ? '-' : ''
}
