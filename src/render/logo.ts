import type { Logo } from '../data/airlines.ts'

/** Znak společnosti jako mnohoúhelník: [x, y, x, y, …]. Stejný tvar kreslí mapa, atlas i panely. */
export function logoPoints(logo: Logo, x: number, y: number, r: number): number[] {
  const [count, turn, size] = logo === 'circle' ? [24, 0, 0.92] : logo === 'triangle' ? [3, -0.25, 1.15]
    : logo === 'square' ? [4, 0.125, 1.15] : [4, 0, 1.15]
  const down = logo === 'triangle' ? r * 0.18 : 0
  const out: number[] = []
  for (let i = 0; i < count; i++) {
    const a = (i / count + turn) * Math.PI * 2
    out.push(x + Math.cos(a) * r * size, y + down + Math.sin(a) * r * size)
  }
  return out
}
