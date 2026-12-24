import type { Kind } from './objects.ts'

/** [typ, x, y, otočení, zrcadlit]. Otočení: 0 východ, 1 jih, 2 západ, 3 sever. */
export type Placement = [Kind, number, number, number?, boolean?]

/** Základní linka na výchozí mapě 20×14 se stěnou ve sloupci 10. */
export const basicLine: Placement[] = [
  ['entrance', 0, 9, 0],
  ['counter', 2, 11, 0, true],
  ['returns', 4, 4, 0],
  ['deposit', 5, 4, 0],
  ['belt', 7, 4, 0],
  ['belt', 8, 4, 0],
  ['xray', 9, 4, 0],
  ['belt', 12, 4, 0],
  ['reclaim', 13, 4, 0],
  ['frame', 10, 8, 0],
  ['gate', 15, 10, 0, true],
  // Cesta odbavených kufrů od přepážky k nakládce.
  ['belt', 4, 12, 0],
  ['belt', 5, 12, 0],
  ['belt', 6, 12, 0],
  ['belt', 7, 12, 0],
  ['belt', 8, 12, 0],
  ['tunnel', 9, 12, 0],
  ['belt', 11, 12, 0],
  ['belt', 12, 12, 0],
  ['loader', 13, 12, 0],
]

/** Dvě odkládací zóny přes spojku do jednoho rentgenu a přes rozdělovač do dvou vyzvedávacích. */
export const branchedLine: Placement[] = [
  ['entrance', 0, 9, 0],
  ['counter', 1, 12, 0, true],
  ['counter', 5, 12, 0, true],
  ['returns', 4, 3, 0],
  ['deposit', 5, 4, 0],
  ['deposit', 5, 1, 0],
  ['belt', 7, 1, 0],
  ['belt', 8, 1, 1],
  ['belt', 8, 2, 1],
  ['belt', 8, 3, 1],
  ['belt', 7, 4, 0],
  ['merger', 8, 4, 0],
  ['xray', 9, 4, 0],
  ['splitter', 12, 4, 0],
  ['belt', 13, 4, 0],
  ['reclaim', 14, 4, 0],
  ['belt', 12, 3, 3],
  ['belt', 12, 2, 3],
  ['belt', 12, 1, 0],
  ['belt', 13, 1, 0],
  ['reclaim', 14, 1, 0],
  ['frame', 10, 8, 0],
  ['gate', 15, 10, 0, true],
  ['belt', 3, 13, 0],
  ['belt', 4, 13, 0],
  ['belt', 7, 13, 0],
  ['belt', 8, 13, 0],
  ['tunnel', 9, 13, 0],
  ['belt', 11, 13, 0],
  ['belt', 12, 13, 0],
  ['loader', 13, 13, 0],
]

/** Základní linky pod sebou, každá na 14 řádcích mapy široké 40 polí se stěnou ve sloupci 20. */
export function stressLines(count: number): Placement[] {
  const out: Placement[] = []
  for (let k = 0; k < count; k++) {
    const y = k * 14
    out.push(
      ['entrance', 0, y + 9], ['counter', 2, y + 11, 0, true], ['counter', 6, y + 11, 0, true],
      ['returns', 13, y + 4], ['deposit', 14, y + 4], ['belt', 16, y + 4], ['belt', 17, y + 4], ['belt', 18, y + 4],
      ['xray', 19, y + 4], ['belt', 22, y + 4], ['reclaim', 23, y + 4],
      ['frame', 20, y + 8], ['gate', 28, y + 10, 0, true],
      ['tunnel', 19, y + 12], ['loader', 26, y + 12],
    )
    // Pás kufrů od okraje k okraji odděluje sousední linky, aby se lidé nemíchali.
    for (const x of [0, 1, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25]) out.push(['belt', x, y + 12])
  }
  return out
}

/** Dvě společnosti se společným pásem kufrů, za tunelem je rozdělí rozdělovač. */
export const sharedLine: Placement[] = [
  ['entrance', 0, 7], ['counter', 1, 11, 0, true], ['counter', 5, 11, 0, true],
  ['belt', 3, 12], ['belt', 4, 12], ['belt', 7, 12], ['belt', 8, 12], ['tunnel', 9, 12],
  ['splitter', 11, 12], ['belt', 12, 12], ['loader', 13, 12],
  ['belt', 11, 11, 3], ['belt', 11, 10, 3], ['belt', 11, 9, 3], ['belt', 11, 8, 3], ['belt', 11, 7, 3], ['belt', 11, 6, 3],
  ['belt', 11, 5], ['belt', 12, 5], ['loader', 13, 5],
  ['gate', 15, 1, 0, true], ['gate', 15, 9, 0, true],
  ['returns', 4, 1], ['deposit', 5, 1], ['belt', 7, 1], ['belt', 8, 1], ['xray', 9, 0, 0, true], ['reclaim', 12, 1],
  ['frame', 10, 3],
]
