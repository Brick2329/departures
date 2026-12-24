import { airlines } from '../data/airlines.ts'
import { contractDefs, type Contract } from '../data/contracts.ts'
import { gameData, type GameData } from '../data/game.ts'
import { makeFields, type PoolDump } from './pool.ts'
import { refreshOffers } from './economy/economy.ts'
import { rebuild } from './world/build.ts'
import { restoreOccupancy } from './people/move.ts'
import { moveToEdge, widenStations } from './world/upgrade.ts'
import { CELL_KEYS, World, type Flight, type GameObject } from './state.ts'

/** Zvyš s každou změnou formátu a přidej převod do `MIGRATIONS`. */
export const SAVE_VERSION = 7

/** Převod z verze (klíč) na následující. */
const MIGRATIONS: Record<number, (world: SavedWorld) => void> = {
  // Verze 2: širší přepážka, rentgen a rám, čekárna v gatu. Objekty přestaví `widenStations`.
  1: (s) => {
    for (const o of s.objects) o.length = s.data.objects[o.kind].length
    for (const f of s.flights) f.open = false
  },
  // Verze 3: každé pole pojme jednoho člověka a fronty nepřehradí průchod. Rozmístí je `rebuild`.
  2: () => {},
  // Verze 4: vstupy, gaty a nakládky stojí pevně na kraji a nic nestojí. Přesune je `moveToEdge`.
  3: (s) => {
    for (const o of s.objects) {
      o.lane = []
      if (o.porter) { o.porter.path = []; o.porter.detour = 0 }
      if (['entrance', 'gate', 'loader'].includes(o.kind)) s.money = Number(s.money) + s.data.objects[o.kind].price
    }
    s.data = { ...gameData, map: s.data.map }
  },
  // Verze 5: vylepšení, obchody, typy cestujících a dodatečná kontrola.
  4: (s) => {
    for (const o of s.objects) { o.level = 0; o.earned = 0 }
    const rules = (kind: Contract['kind']) => {
      const { alarm, unload, shoppers, spend } = contractDefs[kind]
      return { alarm, unload, shoppers, spend }
    }
    s.contracts = s.contracts.map((c) => ({ ...rules(c.kind), ...c }))
    s.offers = s.offers.map((c) => ({ ...rules(c.kind), ...c }))
    for (const f of s.flights) {
      const kind = s.contracts.find((c) => c.id === f.contract)?.kind ?? 'regional'
      Object.assign(f, rules(kind), { happy: f.boarded })
    }
    // Kdo už na letišti je, má volný čas od teď.
    s.people.fields.born = s.people.fields.alive.map(() => Number(s.tick))
    const { shape, kind, last } = s.boxes.fields
    s.boxes.fields.shape = last.map((v, i) => (kind?.[i] ? shape?.[i] ?? 0 : v))
    s.salesToday = 0
    s.mood = -1
  },
  // Verze 6: gate potřebuje vlastní pás kufrů, každá společnost má svůj druh letů, tunely vznikají samy.
  5: (s) => {
    let shops = 0
    for (const o of s.objects) { o.fed = false; o.held = 0; o.look = o.kind === 'shop' ? shops++ % 4 : 0 }
    for (const c of [...s.contracts, ...s.flights.map((f) => ({ ...f, kind: s.contracts.find((x) => x.id === f.contract)?.kind }))]) {
      if (c.kind) c.alarm = contractDefs[c.kind].alarm
    }
    // Nabídky starého druhu nahradí nové, viz `deserialize`.
    s.offers = []
    if (s.data.objects.chute) delete s.data.objects.chute.reputation
  },
  // Verze 7: cíle, statistiky dní a jméno letiště. Rozehraná hra zůstane odemčená.
  6: (s) => {
    s.data.unlockAll ??= 1
    s.name = 'Departures'
    s.goal = 0
    const byAirline = airlines.map(() => 0)
    const sales = s.objects.reduce((n, o) => n + (o.earned ?? 0), 0)
    s.stats = { ...s.stats, sales, looped: 0, byAirline }
    s.today = { boarded: 0, departed: 0, byAirline: [...byAirline] }
    s.history = []
  },
}

/** Čísla a příznaky, které se ukládají beze změny. */
const SCALARS = [
  'tick', 'version', 'originX', 'originY', 'parcels', 'nextContractId', 'money', 'reputation', 'incomeToday', 'salesToday', 'mood', 'sortingUnlocked',
  'nextObjectId', 'strays', 'traysTotal', 'traysLoose', 'wagesPerDay', 'wagesDue', 'wagesPaid',
  'nextFlightId', 'nextEntrance', 'goal',
] as const satisfies readonly (keyof World)[]

interface SavedWorld extends Record<(typeof SCALARS)[number], number | boolean> {
  data: GameData
  sandbox: boolean
  rng: number
  contracts: Contract[]
  offers: Contract[]
  objects: GameObject[]
  people: PoolDump
  boxes: PoolDump
  cells: { count: number; order: number[]; fields: Record<string, number[]> }
  flights: Flight[]
  stats: World['stats']
  today: World['today']
  history: World['history']
  name: string
  log: number[]
}

interface SaveFile {
  format: 'departures'
  version: number
  world: SavedWorld
}

export class SaveError extends Error {}

export function serialize(w: World): string {
  const fields: Record<string, number[]> = {}
  for (const k of CELL_KEYS) fields[k] = Array.from(w.cells[k])
  const world = {
    data: w.data, sandbox: w.sandbox, rng: w.rng.state, contracts: w.contracts, offers: w.offers,
    // Flow fieldy se dopočítají, neukládají se.
    objects: [...w.objects.values()].map((o) => ({ ...o, fields: [] as GameObject['fields'], fieldVersions: [] as number[], staffField: null, staffFieldVersion: 0 })),
    people: w.people.dump(), boxes: w.boxes.dump(),
    cells: { count: w.cellCount, order: w.cellOrder, fields },
    flights: [...w.flights.values()], stats: w.stats, today: w.today, history: w.history, name: w.name, log: w.log,
  } as SavedWorld
  for (const k of SCALARS) world[k] = w[k]
  const file: SaveFile = { format: 'departures', version: SAVE_VERSION, world }
  return JSON.stringify(file)
}

/** Načte uloženou hru. Poškozený nebo cizí soubor odmítne chybou `SaveError`. */
export function deserialize(text: string): World {
  let file: SaveFile
  try {
    file = JSON.parse(text) as SaveFile
  } catch {
    throw new SaveError('Soubor se nedá přečíst.')
  }
  if (file?.format !== 'departures' || typeof file.version !== 'number' || !file.world) {
    throw new SaveError('Tohle není uložená hra Departures.')
  }
  if (file.version > SAVE_VERSION) throw new SaveError('Hra je uložená v novější verzi.')
  try {
    for (let v = file.version; v < SAVE_VERSION; v++) MIGRATIONS[v](file.world)
    const w = restore(file.world)
    if (file.version < 4) moveToEdge(w)
    if (file.version < 2) widenStations(w)
    else if (file.version < SAVE_VERSION) rebuild(w)
    if (file.version < 6) refreshOffers(w)
    return w
  } catch {
    throw new SaveError('Uložená hra je poškozená.')
  }
}

function restore(s: SavedWorld): World {
  // Hodnoty zůstávají, jak s nimi hra začala. Chybějící doplní současná data.
  const objects = { ...gameData.objects }
  for (const k of Object.keys(objects) as (keyof typeof objects)[]) objects[k] = { ...objects[k], ...s.data.objects[k] }
  const data: GameData = { ...structuredCloneJson(gameData), ...s.data, objects }
  const { width, height, wallX } = data.map
  if (![width, height, wallX].every((n) => Number.isInteger(n) && n > 0) || width * height > 4_000_000) throw new Error('map')

  const w = new World(data, [], 0, s.sandbox)
  w.rng.state = s.rng
  w.contracts = s.contracts
  w.offers = s.offers
  for (const k of SCALARS) (w as unknown as Record<string, unknown>)[k] = s[k]
  for (const o of s.objects) {
    if (!data.objects[o.kind] || o.tiles.some((t) => !(t >= 0 && t < width * height))) throw new Error('object')
    o.fields = []
    o.fieldVersions = []
    o.lane ??= []
    w.objects.set(o.id, o)
    const list = w.byKind.get(o.kind)
    if (list) list.push(o)
    else w.byKind.set(o.kind, [o])
  }
  w.people.load(s.people)
  w.boxes.load(s.boxes)
  w.cellCount = s.cells.count
  w.cellOrder = s.cells.order
  w.cells = makeFields(CELL_KEYS, s.cells.count)
  for (const k of CELL_KEYS) w.cells[k].set(s.cells.fields[k] ?? [])
  for (const f of s.flights) w.flights.set(f.id, f)
  w.stats = s.stats
  w.today = s.today
  w.history = s.history
  w.name = String(s.name).slice(0, 24)
  w.log = s.log
  w.resizeMaps()
  restoreOccupancy(w)
  return w
}

function structuredCloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
