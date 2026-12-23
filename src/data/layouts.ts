import type { Kind } from './objects.ts'

/** [typ, x, y, otočení, zrcadlit]. Otočení: 0 východ, 1 jih, 2 západ, 3 sever. */
export type Placement = [Kind, number, number, number?, boolean?]

/** Základní linka na výchozí mapě 20×14 se stěnou ve sloupci 10. */
export const basicLine: Placement[] = [
  ['entrance', 0, 9, 0],
  ['counter', 2, 12, 0, true],
  ['returns', 4, 4, 0],
  ['deposit', 5, 4, 0],
  ['belt', 7, 4, 0],
  ['belt', 8, 4, 0],
  ['xray', 9, 4, 0],
  ['belt', 12, 4, 0],
  ['reclaim', 13, 4, 0],
  ['frame', 10, 8, 0],
  ['gate', 15, 10, 0, true],
]

/** Dvě odkládací zóny přes spojku do jednoho rentgenu a přes rozdělovač do dvou vyzvedávacích. */
export const branchedLine: Placement[] = [
  ['entrance', 0, 9, 0],
  ['counter', 1, 13, 0, true],
  ['counter', 5, 13, 0, true],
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
]

/** Základní linky pod sebou, každá na 14 řádcích mapy široké 40 polí se stěnou ve sloupci 20. */
export function stressLines(count: number): Placement[] {
  const out: Placement[] = []
  for (let k = 0; k < count; k++) {
    const y = k * 14
    out.push(
      ['entrance', 0, y + 9], ['counter', 2, y + 12, 0, true], ['counter', 6, y + 12, 0, true],
      ['returns', 13, y + 4], ['deposit', 14, y + 4], ['belt', 16, y + 4], ['belt', 17, y + 4], ['belt', 18, y + 4],
      ['xray', 19, y + 4], ['belt', 22, y + 4], ['reclaim', 23, y + 4],
      ['frame', 20, y + 8], ['gate', 28, y + 10, 0, true],
    )
  }
  return out
}
