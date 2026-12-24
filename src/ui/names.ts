import type { Kind } from '../data/objects.ts'

export const NAMES: Record<Kind, string> = {
  entrance: 'Vstup', counter: 'Přepážka', deposit: 'Odkládání', belt: 'Pás', xray: 'Rentgen',
  frame: 'Rám', reclaim: 'Vyzvednutí', gate: 'Gate', merger: 'Spojka', splitter: 'Rozdělovač', crossing: 'Křížení',
  returns: 'Vratný bod', tunnel: 'Tunel', loader: 'Nakládka', underpass: 'Podjezd',
  shop: 'Obchod', check: 'Dod. kontrola', search: 'Prohlídka', chute: 'Vratný tunel',
}

export const czk = (n: number): string => `${Math.round(n).toLocaleString('cs-CZ')} Kč`
