import { airlines } from '../../data/airlines.ts'
import { contractDefs, makeContract, type Contract, type ContractKind } from '../../data/contracts.ts'
import { valueOf } from '../world/level.ts'
import type { Flight, World } from '../state.ts'

const OFFERS = 3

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
  w.offers = []
  refreshOffers(w)
}

/** Doplní nabídku podle reputace. Nenabízí stejný druh letu téže společnosti dvakrát. */
export function refreshOffers(w: World): void {
  const open: [ContractKind, number][] = []
  for (const kind of Object.keys(contractDefs) as ContractKind[]) {
    if (w.reputation < contractDefs[kind].reputation) continue
    airlines.forEach((a, i) => {
      if (w.reputation < a.reputation) return
      const taken = [...w.offers, ...w.contracts].some((c) => c.kind === kind && c.airline === i)
      if (!taken) open.push([kind, i])
    })
  }
  while (w.offers.length < OFFERS && open.length > 0) {
    // Dokud hráč nemá druhou společnost, je mezi nabídkami vždy: otevírá třídění.
    const fresh = open.findIndex(([, i]) => !w.contracts.some((c) => c.airline === i) && !w.offers.some((c) => c.airline === i))
    const pick = !w.sortingUnlocked && fresh >= 0 ? fresh : w.rng.int(0, open.length - 1)
    const [kind, airline] = open.splice(pick, 1)[0]
    const base = contractDefs[kind].reward
    w.offers.push(makeContract(kind, airline, {
      id: w.nextContractId++,
      reward: Math.round((base * w.rng.int(90, 115)) / 1000) * 10,
    }))
  }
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
