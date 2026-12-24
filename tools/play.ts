/**
 * Textový běh simulace: npm run sim -- [--branched] [--speed 4] [--seed 1] [--flights 2]
 * Bez terminálu (nebo s --fast) vypíše jen výsledek.
 */
import { basicLine, branchedLine } from '../src/data/layouts.ts'
import { due } from '../src/sim/flights/flights.ts'
import { Sim } from '../src/sim/sim.ts'
import { HEADER, IS_BAG, STRIDE } from '../src/sim/snapshot.ts'
import { TICKS_PER_SECOND } from '../src/sim/state.ts'

const args = process.argv.slice(2)
const num = (name: string, fallback: number) => {
  const i = args.indexOf(`--${name}`)
  const v = i >= 0 ? Number(args[i + 1]) : fallback
  if (!Number.isFinite(v) || v <= 0) throw new Error(`--${name} musí být kladné číslo`)
  return v
}
const speed = num('speed', 4)
const flights = num('flights', 2)
const fast = args.includes('--fast') || !process.stdout.isTTY

const sim = new Sim({ seed: num('seed', 1) })
sim.build(args.includes('--branched') ? branchedLine : basicLine)
const w = sim.world

const LETTER: Record<string, string> = {
  entrance: 'V', counter: 'C', deposit: 'O', xray: 'X', frame: 'R', reclaim: 'Z',
  gate: 'G', merger: 'S', splitter: 'D', crossing: '+', returns: 'B', tunnel: 'T', loader: 'N', underpass: '=',
  shop: '$', check: 'K', search: 'H', chute: 't',
}
const color = (code: string, s: string) => `\x1b[${code}m${s}\x1b[0m`
let buffer: ArrayBuffer | null = null

function draw(): string {
  const cells: string[] = []
  for (let t = 0; t < w.width * w.height; t++) {
    const o = w.objects.get(w.objectAt[t])
    if (o) cells.push(color('90', (o.kind === 'belt' ? '→↓←↑'[o.rot] : LETTER[o.kind]) + ' '))
    else cells.push(t % w.width === w.wallX ? color('90', '█ ') : color('90', '· '))
  }
  buffer = sim.snapshot(buffer)
  const s = new Float32Array(buffer)
  const at = (o: number) => Math.floor(s[o + 2]) * w.width + Math.floor(s[o + 1])
  const people = new Map<number, number>()
  let o = HEADER
  for (let i = 0; i < s[1]; i++, o += STRIDE) people.set(at(o), (people.get(at(o)) ?? 0) + 1)
  for (let i = 0; i < s[2]; i++, o += STRIDE) cells[at(o)] = color(s[o + 3] & 1 ? '32' : '33', s[o + 3] & IS_BAG ? '▲ ' : '■ ')
  for (let i = 0; i < s[3]; i++, o += STRIDE) cells[at(o)] = color('35', `${s[o + 3] || 'n'} `)
  for (const [t, n] of people) cells[t] = color('1;36', String(n).padEnd(2))

  const lines: string[] = []
  for (let y = 0; y < w.height; y++) lines.push(cells.slice(y * w.width, (y + 1) * w.width).join(''))
  const secs = Math.floor(w.tick / TICKS_PER_SECOND)
  lines.push('', `Čas ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}   Odletělo letů: ${w.stats.departed}/${flights}   `)
  for (const f of w.flights.values()) {
    lines.push(`Let ${f.id}: na palubě ${f.boarded}/${f.total}, kufry ${f.loaded}/${f.bags}, čeká venku ${due(w, f) - f.spawned}   `)
  }
  lines.push('V vstup  C přepážka  O odkládání  X rentgen  R rám  Z vyzvednutí  G gate  S spojka  D rozdělovač  B vratný bod  T tunel  N nakládka  = podjezd  $ obchod  K dod. kontrola  H prohlídka  t vratný tunel')
  lines.push(`${color('1;36', '1')} počet lidí   ${color('33', '■')} box před kontrolou   ${color('32', '■')} box po kontrole   ${color('35', 'n')} nosič   Ctrl+C konec`)
  return lines.map((l) => l + '\x1b[K').join('\n') + '\x1b[J'
}

function summary(): void {
  const s = w.tick / TICKS_PER_SECOND
  console.log(`\nOdletělo ${w.stats.departed} letů a ${w.stats.boarded} cestujících za ${s.toFixed(0)} s simulace.`)
  console.log(`Zaplacené mzdy ${w.wagesPaid} Kč, ${w.wagesPerDay} Kč za den.`)
  console.log(`Průtok ${((w.stats.boarded / s) * 60).toFixed(1)} cestujících za minutu.`)
}

if (fast) {
  while (w.stats.departed < flights && w.tick < 2_000_000) sim.step()
  summary()
} else {
  process.stdout.write('\x1b[2J')
  const timer = setInterval(() => {
    for (let i = 0; i < speed * 2 && w.stats.departed < flights; i++) sim.step()
    process.stdout.write('\x1b[H' + draw())
    if (w.stats.departed >= flights) { clearInterval(timer); summary() }
  }, 100)
}
