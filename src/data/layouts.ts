import type { Kind } from './objects.ts'

/** [typ, x, y, otočení, zrcadlit, filtr a větev rozdělovače]. Otočení: 0 východ, 1 jih, 2 západ, 3 sever. Gate se jen přidělí společnosti. */
export type Placement = [Kind, number, number, number?, boolean?, [number, number]?]

/** Rovný pás z pole `x0` do `x1` včetně. */
const run = (x0: number, x1: number, y: number): Placement[] => Array.from({ length: x1 - x0 + 1 }, (_, k) => ['belt', x0 + k, y, 0])

/** Základní linka na mapě široké `width` polí. Posun `dx`, `dy` je na mapě rozšířené doleva nebo nahoru. */
export function basicLineAt(width: number, dx = 0, dy = 0): Placement[] {
  const line: Placement[] = [
    ['counter', 2, 11, 0, true],
    ['returns', 4, 4, 0],
    ['deposit', 5, 4, 0],
    ...run(7, 8, 4),
    ['xray', 9, 4, 0],
    ['belt', 12, 4, 0],
    ['reclaim', 13, 4, 0],
    ['frame', 10, 8, 0],
    // Cesta odbavených kufrů od přepážky k nakládce.
    ...run(4, 8, 12),
    ['tunnel', 9, 12, 0],
  ]
  return [
    ...line.map(([k, x, y, r, f]): Placement => [k, x + dx, y + dy, r, f]),
    ...run(11 + dx, width - 2, 12 + dy),
    ['gate', width - 3, 8 + dy],
  ]
}

/** Základní linka na výchozí mapě 20×14 se stěnou ve sloupci 10. */
export const basicLine = basicLineAt(20)

/** Dvě odkládací zóny přes spojku do jednoho rentgenu a přes rozdělovač do dvou vyzvedávacích. */
export const branchedLine: Placement[] = [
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
  ['gate', 17, 8],
  ...run(3, 4, 13),
  ...run(7, 8, 13),
  ['tunnel', 9, 13, 0],
  ...run(11, 17, 13),
  ['belt', 18, 13, 3],
  ['belt', 18, 12, 0],
]

/** Základní linky pod sebou, každá na 14 řádcích mapy široké 40 polí se stěnou ve sloupci 20. */
export function stressLines(count: number): Placement[] {
  const out: Placement[] = []
  for (let k = 0; k < count; k++) {
    const y = k * 14
    out.push(
      ['counter', 2, y + 11, 0, true], ['counter', 6, y + 11, 0, true],
      ['returns', 13, y + 4], ['deposit', 14, y + 4], ...run(16, 18, y + 4),
      ['xray', 19, y + 4], ['belt', 22, y + 4], ['reclaim', 23, y + 4],
      ['frame', 20, y + 8], ['gate', 37, y + 8],
      // Pás kufrů od okraje k okraji odděluje sousední linky, aby se lidé nemíchali.
      ...run(0, 1, y + 12), ...run(4, 5, y + 12), ...run(8, 18, y + 12), ['tunnel', 19, y + 12], ...run(21, 27, y + 12), ...run(35, 38, y + 12),
    )
    // Ke gatům jiných linek se chodí přes podjezdy.
    for (let x = 28; x < 35; x++) out.push(['underpass', x, y + 12])
  }
  return out
}

/** Dvě společnosti se společným pásem kufrů, za tunelem je rozdělí rozdělovač. Lidé pás přejdou podjezdem. */
export const sharedLine: Placement[] = [
  ['counter', 1, 11, 0, true], ['counter', 5, 11, 0, true],
  ...run(3, 4, 12), ...run(7, 8, 12), ['tunnel', 9, 12], ...run(11, 14, 12),
  ['splitter', 15, 12], ...run(16, 18, 12),
  ...[11, 10, 9, 8].map((y): Placement => ['belt', 15, y, 3]),
  ...[7, 6, 5].map((y): Placement => ['underpass', 15, y, 3]),
  ...[4, 3, 2].map((y): Placement => ['belt', 15, y, 3]),
  ...run(15, 18, 1),
  ['gate', 17, 2], ['gate', 17, 8],
  ['returns', 4, 1], ['deposit', 5, 1], ...run(7, 8, 1), ['xray', 9, 0, 0, true], ['reclaim', 12, 1],
  ['frame', 10, 3],
]

/** Základní linka s dodatečnou kontrolou na odbočce, ruční prohlídkou a obchodem. Rozdělovač posílá podezřelé boxy doleva. */
export const securedLine: Placement[] = [
  ...basicLine.filter(([k, x, y]) => k !== 'reclaim' && !(k === 'belt' && x === 12 && y === 4)),
  ['splitter', 12, 4, 0, false, [8, 2]],
  ['belt', 13, 4], ['belt', 14, 4],
  ['belt', 12, 3, 3], ['belt', 12, 2, 0],
  ['check', 13, 1, 0, true],
  ['belt', 15, 2, 1], ['belt', 15, 3, 1],
  ['merger', 15, 4, 1],
  ['reclaim', 15, 5, 1],
  ['search', 12, 6, 0],
  ['shop', 13, 9],
]

/** Pás, po kterém se prázdné boxy ze základní linky vracejí samy. */
export const trayLoop: Placement[] = [
  ['belt', 15, 4, 3], ['belt', 15, 3, 3],
  ...[15, 14, 13, 12].map((x): Placement => ['belt', x, 2, 2]),
  ['chute', 10, 2, 2],
  ...[9, 8, 7, 6, 5].map((x): Placement => ['belt', x, 2, 2]),
  ['belt', 4, 2, 1], ['belt', 4, 3, 1],
]

/** Provoz na pozadí hlavního menu. */
export const demoLine: Placement[] = [...sharedLine, ['shop', 12, 7], ['shop', 12, 10]]
