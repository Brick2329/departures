/** Co se u cíle měří. Hodnoty počítá `measure` v jádru simulace. */
export type Measure = 'departed' | 'boarded' | 'day' | 'airlines' | 'sales' | 'upgrades' | 'parcels' | 'mood' | 'looped' | 'solara' | 'kormoran' | 'hub'

export interface Goal {
  title: string
  /** Co má hráč udělat. */
  text: string
  /** Jak na to. */
  hint: string
  measure: Measure
  target: number
  /** Odměna (Kč). */
  reward: number
}

/** Cíle kariéry jdou po sobě. Nové přidávej na konec, uložené hry si pamatují pořadí. */
export const goals: Goal[] = [
  { title: 'První odlet', text: 'Odbav první let', measure: 'departed', target: 1, reward: 2000,
    hint: 'Letadlo odletí, až nastoupí všichni a naloží se všechny kufry.' },
  { title: 'Zaběhnutá linka', text: 'Odbav celkem 4 lety', measure: 'departed', target: 4, reward: 3000,
    hint: 'Další let přiletí sám, jakmile se gate uvolní. Vrstva Vytížení ukáže, co linku brzdí.' },
  { title: 'Než zavolají k nástupu', text: 'Utrž v obchodech 3 000 Kč', measure: 'sales', target: 3000, reward: 3000,
    hint: 'Obchod postav za kontrolou, cestou ke gatu. Nakupuje jen ten, komu zbyl volný čas.' },
  { title: 'Druhá barva', text: 'Odbav lety dvou různých společností', measure: 'airlines', target: 2, reward: 5000,
    hint: 'Klikni na druhý gate, vyber jinou společnost a dej jí vlastní přepážku i pás kufrů.' },
  { title: 'Lepší nářadí', text: 'Měj 3 vylepšené stanice', measure: 'upgrades', target: 3, reward: 4000,
    hint: 'Vyber stanici a stiskni U. Začni u té, před kterou stojí fronta.' },
  { title: 'Rušný den', text: 'Odbav 60 lidí za jeden den', measure: 'day', target: 60, reward: 6000,
    hint: 'Rentgen bývá první úzké hrdlo. Druhé odkládání přes spojku ho nenechá čekat.' },
  { title: 'Víc místa', text: 'Kup první parcelu', measure: 'parcels', target: 1, reward: 6000,
    hint: 'V panelu Pozemek. Parcela vlevo dole nebo vpravo nahoře přidá i vstup a gate.' },
  { title: 'Spokojení lidé', text: 'Dostaň spokojenost na 60 %', measure: 'mood', target: 60, reward: 8000,
    hint: 'Spokojený je ten, kdo dojde ke gatu, než mu vyprší volný čas. Zkrať fronty i cestu.' },
  { title: 'Boxy jezdí samy', text: 'Vrať 60 boxů po pásu', measure: 'looped', target: 60, reward: 8000,
    hint: 'Táhni pás od konce vyzvednutí přes stěnu zpátky až k vratnému bodu.' },
  { title: 'Hlavní sezona', text: 'Odbav 3 lety společnosti Solara', measure: 'solara', target: 3, reward: 12_000,
    hint: 'Rodiny vykládají pomalu a kufr má skoro každý. Přidej odkládání a boxy.' },
  { title: 'Tisíc lidí', text: 'Odbav celkem 1 000 lidí', measure: 'boarded', target: 1000, reward: 15_000,
    hint: 'Větší letadlo u gatu odveze o polovinu víc lidí.' },
  { title: 'Přes oceán', text: 'Odbav dálkový let Kormoránu', measure: 'kormoran', target: 1, reward: 20_000,
    hint: 'Čtvrtina boxů je podezřelá. Bez dodatečné kontroly by rentgen víc stál než jel.' },
  { title: 'Ve velkém', text: 'Odbav 200 lidí za jeden den', measure: 'day', target: 200, reward: 25_000,
    hint: 'Jedna linka už nestačí. Postav vedle ní druhou, ať se lidé rozdělí.' },
  { title: 'Světový uzel', text: 'Odbav za jeden den lety všech čtyř společností', measure: 'hub', target: 4, reward: 50_000,
    hint: 'Každá společnost potřebuje svůj gate. Další přibudou s parcelami.' },
]

/** Jak se letišti říká podle počtu splněných cílů. */
const RANKS: [number, string][] = [[0, 'Polní letiště'], [3, 'Regionální letiště'], [7, 'Mezinárodní letiště'], [11, 'Velké letiště'], [14, 'Světový uzel']]

export function rankOf(done: number): string {
  let name = RANKS[0][1]
  for (const [from, text] of RANKS) if (done >= from) name = text
  return name
}

/** Kdy přijde další označení, nebo null. */
export function nextRank(done: number): { at: number; name: string } | null {
  const r = RANKS.find(([from]) => from > done)
  return r ? { at: r[0], name: r[1] } : null
}
