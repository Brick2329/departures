/**
 * Kam se postava natočí při pohybu o (`dx`, `dy`). Při chůzi úhlopříčně přes pole, tedy na obrazovce
 * svisle nebo vodorovně, sedí dva směry stejně dobře. Postava si pak nechá ten dosavadní,
 * jinak by se překlápěla podle zaokrouhlovací chyby.
 */
export function heading(before: number, dx: number, dy: number): number {
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (ax + ay < 0.001) return before
  const alongX = dx > 0 ? 0 : 2
  const alongY = dy > 0 ? 1 : 3
  if (before === alongX && ax >= ay * 0.5) return before
  if (before === alongY && ay >= ax * 0.5) return before
  return ax >= ay ? alongX : alongY
}
