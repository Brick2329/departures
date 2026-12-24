import { airlines } from '../data/airlines.ts'
import { goals, type Measure } from '../data/goals.ts'
import { TICKS_PER_SECOND, type World } from './state.ts'

const count = (list: number[]): number => list.reduce((n, v) => n + (v > 0 ? 1 : 0), 0)
const flightsOf = (w: World, id: string): number => w.stats.byAirline[airlines.findIndex((a) => a.id === id)] ?? 0

/** Kolik z cíle je splněno, v jeho jednotkách. */
export function measure(w: World, m: Measure): number {
  switch (m) {
    case 'departed': return w.stats.departed
    case 'boarded': return w.stats.boarded
    case 'day': return Math.max(w.today.boarded, ...w.history.map((d) => d.boarded))
    case 'airlines': return count(w.stats.byAirline)
    case 'sales': return w.stats.sales
    case 'upgrades': {
      let n = 0
      // Pásy se vylepšují po celých úsecích, počítají se jen stanice.
      for (const o of w.objects.values()) if (o.level > 0 && w.data.objects[o.kind].seconds > 0) n++
      return n
    }
    case 'parcels': return w.parcels
    case 'mood': return Math.max(0, w.mood)
    case 'looped': return w.stats.looped
    case 'solara': return flightsOf(w, 'solara')
    case 'kormoran': return flightsOf(w, 'kormoran')
    case 'hub': return count(w.today.byAirline)
  }
}

/** Splněný cíl vyplatí odměnu a ukáže další. Ve volném stavění cíle nejsou. */
export function updateGoals(w: World): void {
  if (w.sandbox || w.goal >= goals.length || w.tick % TICKS_PER_SECOND !== 0) return
  const g = goals[w.goal]
  if (measure(w, g.measure) < g.target) return
  w.money += g.reward
  w.news.push({ type: 'goal', index: w.goal })
  w.goal++
}
