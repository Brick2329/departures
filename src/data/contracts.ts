export type ContractKind = 'regional' | 'business' | 'holiday' | 'longhaul'

export interface ContractDef {
  name: string
  /** Cestujících na jeden let. */
  passengers: number
  /** Odměna za cestujícího po odletu (Kč). */
  reward: number
  /** Kolik procent cestujících má kufr k odbavení. */
  bagShare: number
  /** Kolik boxů potřebuje jeden cestující u kontroly. */
  boxesMin: number
  boxesMax: number
  /** Od jaké reputace se nabízí. */
  reputation: number
}

export const contractDefs: Record<ContractKind, ContractDef> = {
  regional: { name: 'Regionální', passengers: 12, reward: 540, bagShare: 35, boxesMin: 1, boxesMax: 3, reputation: 0 },
  business: { name: 'Byznys', passengers: 20, reward: 760, bagShare: 20, boxesMin: 2, boxesMax: 3, reputation: 48 },
  holiday: { name: 'Dovolená', passengers: 40, reward: 600, bagShare: 70, boxesMin: 2, boxesMax: 3, reputation: 150 },
  longhaul: { name: 'Dálkový', passengers: 80, reward: 820, bagShare: 90, boxesMin: 1, boxesMax: 3, reputation: 400 },
}

/** Přijatý nebo nabízený kontrakt. */
export interface Contract {
  id: number
  kind: ContractKind
  /** Pořadí společnosti v seznamu `airlines`. */
  airline: number
  passengers: number
  reward: number
  bagShare: number
  boxesMin: number
  boxesMax: number
  /** Kdy z něj naposledy vzešel let (tik). */
  lastFlight: number
}

/** Kontrakt podle druhu, jednotlivé hodnoty jdou přepsat. */
export function makeContract(kind: ContractKind, airline = 0, change: Partial<Contract> = {}): Contract {
  const { passengers, reward, bagShare, boxesMin, boxesMax } = contractDefs[kind]
  return { id: 1, kind, airline, passengers, reward, bagShare, boxesMin, boxesMax, lastFlight: -1, ...change }
}

/** Úvodní kontrakt, se kterým hra začíná. */
export const firstContract = makeContract('regional')
