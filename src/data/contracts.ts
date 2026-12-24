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
  /** Kolik procent boxů označí rentgen za podezřelé. */
  alarm: number
  /** Násobek doby vykládání u kontroly (v procentech). */
  unload: number
  /** Kolik procent lidí nakupuje, když jim zbude čas, a kolik v obchodě obvykle utratí (Kč). */
  shoppers: number
  spend: number
  /** Čím se liší, pro hráče. */
  note: string
}

export const contractDefs: Record<ContractKind, ContractDef> = {
  regional: { name: 'Regionální', passengers: 12, reward: 540, bagShare: 35, boxesMin: 1, boxesMax: 3, alarm: 6, unload: 100, shoppers: 40, spend: 240, note: 'Klidný provoz' },
  business: { name: 'Byznys', passengers: 20, reward: 760, bagShare: 20, boxesMin: 2, boxesMax: 3, alarm: 8, unload: 70, shoppers: 75, spend: 420, note: 'Rychle vykládají, mají notebook navíc a rádi nakupují' },
  holiday: { name: 'Dovolená', passengers: 40, reward: 600, bagShare: 70, boxesMin: 2, boxesMax: 3, alarm: 12, unload: 170, shoppers: 50, spend: 260, note: 'Rodiny, vykládají pomalu a potřebují víc boxů' },
  longhaul: { name: 'Dálkový', passengers: 80, reward: 820, bagShare: 90, boxesMin: 2, boxesMax: 3, alarm: 25, unload: 110, shoppers: 60, spend: 340, note: 'Velká zavazadla, rentgen často hlásí podezření' },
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
  /** Kolik procent boxů označí rentgen za podezřelé. */
  alarm: number
  /** Násobek doby vykládání u kontroly (v procentech). */
  unload: number
  /** Kolik procent lidí nakupuje, když jim zbude čas, a kolik v obchodě obvykle utratí (Kč). */
  shoppers: number
  spend: number
  /** Kdy z něj naposledy vzešel let (tik). */
  lastFlight: number
}

/** Kontrakt podle druhu, jednotlivé hodnoty jdou přepsat. */
export function makeContract(kind: ContractKind, airline = 0, change: Partial<Contract> = {}): Contract {
  const { passengers, reward, bagShare, boxesMin, boxesMax, alarm, unload, shoppers, spend } = contractDefs[kind]
  return { id: 1, kind, airline, passengers, reward, bagShare, boxesMin, boxesMax, alarm, unload, shoppers, spend, lastFlight: -1, ...change }
}

/** Úvodní kontrakt, se kterým hra začíná. */
export const firstContract = makeContract('regional')
