import { airlines } from '../../data/airlines.ts'
import { contractDefs, makeContract, type Contract } from '../../data/contracts.ts'
import { valueOf } from '../world/level.ts'
import { HISTORY, toTicks, type Flight, type World } from '../state.ts'

/** Zůstatek a cena všech staveb dohromady. */
export function netWorth(w: World): number {
  let sum = w.money
  for (const o of w.objects.values()) sum += valueOf(w, o)
  return sum
}

export function payFlight(w: World, f: Flight): void {
  const reward = f.reward * f.total
  w.money += reward
  w.incomeToday += reward
  // Za odlet polovina, za spokojené cestující druhá.
  w.reputation += Math.round((f.total + f.happy) / 2)
  w.stats.byAirline[f.airline]++
  w.today.byAirline[f.airline]++
  w.today.departed++
  const happy = Math.round((f.happy / f.total) * 100)
  w.mood = w.mood < 0 ? happy : Math.round(w.mood * 0.6 + happy * 0.4)
  w.departures.push({ airline: f.airline, flight: f.id, reward, happy })
  if (w.departures.length > 20) w.departures.shift()
  refreshOffers(w)
}

/** Konec herního dne: výplata a nové nabídky. */
export function newDay(w: World, wages: number): void {
  // Ochrana před slepou uličkou: po zbourání všeho musí vždy zbýt na základní linku.
  const paid = w.sandbox ? wages : Math.min(wages, Math.max(0, netWorth(w) - w.data.worthFloor))
  w.money -= paid
  w.wagesPaid += paid
  w.history.push({
    day: Math.round(w.tick / toTicks(w.data.dayLength)), boarded: w.today.boarded, departed: w.today.departed,
    income: w.incomeToday, sales: w.salesToday, wages: paid, mood: w.mood,
  })
  if (w.history.length > HISTORY) w.history.shift()
  w.news.push({ type: 'day', record: w.history[w.history.length - 1] })
  if (w.news.length > 20) w.news.shift()
  w.today = { boarded: 0, departed: 0, byAirline: airlines.map(() => 0) }
  w.incomeToday = 0
  w.salesToday = 0
  for (const o of w.objects.values()) o.held = 0
  w.offers = []
  refreshOffers(w)
}

/** Každá společnost, se kterou hráč ještě nemá smlouvu, nabízí lety svého druhu. */
export function refreshOffers(w: World): void {
  airlines.forEach((a, i) => {
    if (!w.data.unlockAll && w.reputation < a.reputation) return
    if ([...w.offers, ...w.contracts].some((c) => c.airline === i)) return
    w.offers.push(makeContract(a.kind, i, {
      id: w.nextContractId++,
      reward: Math.round((contractDefs[a.kind].reward * w.rng.int(90, 115)) / 1000) * 10,
    }))
  })
}

export function acceptContract(w: World, id: number): boolean {
  const i = w.offers.findIndex((c) => c.id === id)
  if (i < 0) return false
  const [c] = w.offers.splice(i, 1)
  w.contracts.push(c)
  if (new Set(w.contracts.map((x: Contract) => x.airline)).size > 1) w.sortingUnlocked = true
  refreshOffers(w)
  return true
}

/** Ohlášené lety ještě odletí, nové už nepřijdou. */
export function endContract(w: World, id: number): boolean {
  const i = w.contracts.findIndex((c) => c.id === id)
  if (i < 0) return false
  w.contracts.splice(i, 1)
  refreshOffers(w)
  return true
}
