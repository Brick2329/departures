import { airlines } from '../../data/airlines.ts'
import { contractDefs, makeContract, type Contract } from '../../data/contracts.ts'
import { valueOf } from '../world/level.ts'
import type { Flight, World } from '../state.ts'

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
