import type { Kind } from './objects.ts'

/** [typ, x, y, otočení, zrcadlit]. Otočení: 0 východ, 1 jih, 2 západ, 3 sever. */
export type Placement = [Kind, number, number, number?, boolean?]

/** Základní linka na výchozí mapě 20×14 se stěnou ve sloupci 10. */
export const basicLine: Placement[] = [
  ['entrance', 0, 9, 0],
  ['counter', 2, 12, 0, true],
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
