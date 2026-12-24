import type { Airline, Logo } from '../../data/airlines.ts'
import { logoPoints } from '../logo.ts'
import { C, type G } from './iso.ts'

export function rr(g: G, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fillStyle = fill
  g.fill()
}

export function mark(g: G, logo: Logo, x: number, y: number, r: number, fill = '#fff'): void {
  const p = logoPoints(logo, x, y, r)
  g.beginPath()
  for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
  g.closePath()
  g.fillStyle = fill
  g.fill()
}

/** Cedule na tyči, počátek u paty. */
export function companySign(g: G, a: Airline, height: number, size: number): void {
  rr(g, -1.2, -height, 2.4, height, 1, C.dark)
  rr(g, -size / 2, -height - size / 2, size, size, size * 0.22, a.color)
  mark(g, a.logo, 0, -height, size * 0.31)
}

/** Plná šipka ve směru `dir` (0 vpravo, 1 dolů, 2 vlevo, 3 nahoru). */
export function arrow(g: G, x: number, y: number, dir: number, size: number, fill: string): void {
  g.save()
  g.translate(x, y)
  g.rotate((dir * Math.PI) / 2)
  g.beginPath()
  g.moveTo(size * 0.6, 0); g.lineTo(-size * 0.5, size * 0.62); g.lineTo(-size * 0.22, 0); g.lineTo(-size * 0.5, -size * 0.62)
  g.closePath()
  g.fillStyle = fill
  g.fill()
  g.restore()
}

export type Icon = 'drop' | 'pick' | 'suitcase' | 'in' | 'trays' | 'shop' | 'lens' | 'hand' | 'news' | 'cup' | 'gift' | 'hanger' | 'bus' | 'taxi'

/** Šedý piktogram na tyči pro stanice bez společnosti. */
export function iconSign(g: G, icon: Icon, height: number, size = 13): void {
  rr(g, -1, -height, 2, height, 1, C.dark)
  g.save()
  g.translate(0, -height)
  g.scale(size / 13, size / 13)
  rr(g, -6.5, -6.5, 13, 13, 2.5, C.ink)
  g.strokeStyle = g.fillStyle = '#fff'
  g.lineWidth = 1.5
  g.lineCap = g.lineJoin = 'round'
  g.beginPath()
  if (icon === 'drop' || icon === 'pick') {
    const d = icon === 'drop' ? 1 : -1
    g.moveTo(-4, 1.5); g.lineTo(-4, 4); g.lineTo(4, 4); g.lineTo(4, 1.5)
    g.moveTo(0, -1.2 - 3 * d); g.lineTo(0, -1.2 + 3 * d)
    g.moveTo(-2.2, -1.2 + 0.8 * d); g.lineTo(0, -1.2 + 3 * d); g.lineTo(2.2, -1.2 + 0.8 * d)
    g.stroke()
  } else if (icon === 'suitcase') {
    g.strokeRect(-1.8, -4.6, 3.6, 2.5)
    g.fillRect(-4.2, -2.2, 8.4, 6)
  } else if (icon === 'in') {
    g.moveTo(-4, 0); g.lineTo(3.6, 0); g.moveTo(0.8, -3); g.lineTo(3.8, 0); g.lineTo(0.8, 3)
    g.stroke()
  } else if (icon === 'shop') {
    g.fillRect(-4, -1.8, 8, 6)
    g.moveTo(-2, -1.8); g.lineTo(-2, -3.2); g.arc(0, -3.2, 2, Math.PI, 0); g.lineTo(2, -1.8)
    g.stroke()
  } else if (icon === 'news') {
    g.strokeRect(-4, -4, 8, 8)
    g.fillRect(-2.4, -2.4, 4.8, 1.8)
    g.fillRect(-2.4, 0.4, 4.8, 0.9)
    g.fillRect(-2.4, 2, 3.2, 0.9)
  } else if (icon === 'cup') {
    g.fillRect(-4, -2, 6, 5.6)
    g.arc(2.2, 0.4, 1.8, -1.5, 1.5)
    g.moveTo(-2.4, -3.6); g.lineTo(-2.4, -4.6); g.moveTo(0.2, -3.6); g.lineTo(0.2, -4.6)
    g.stroke()
  } else if (icon === 'gift') {
    g.fillRect(-4, -0.8, 8, 4.8)
    g.fillRect(-4.6, -2.6, 9.2, 1.4)
    g.moveTo(0, -2.6); g.lineTo(-2.2, -4.6); g.moveTo(0, -2.6); g.lineTo(2.2, -4.6)
    g.stroke()
  } else if (icon === 'hanger') {
    g.moveTo(0, -1.4); g.lineTo(-4.6, 2.6); g.lineTo(4.6, 2.6); g.closePath()
    g.moveTo(0, -1.4); g.lineTo(0, -2.4); g.arc(0.9, -3.2, 1.1, 2.4, 6)
    g.stroke()
  } else if (icon === 'bus') {
    g.fillRect(-3.8, -4.4, 7.6, 7.6)
    g.fillRect(-3, 3.2, 1.7, 1.4)
    g.fillRect(1.3, 3.2, 1.7, 1.4)
    rr(g, -2.8, -3.2, 5.6, 3.2, 0.5, C.ink)
  } else if (icon === 'taxi') {
    g.moveTo(-2.6, -0.8); g.lineTo(-1.6, -3.2); g.lineTo(1.6, -3.2); g.lineTo(2.6, -0.8)
    g.stroke()
    g.fillRect(-4.4, -0.8, 8.8, 3.4)
    g.fillRect(-3.4, 2.6, 1.8, 1.4)
    g.fillRect(1.6, 2.6, 1.8, 1.4)
    g.fillRect(-1.2, -5.2, 2.4, 1.2)
  } else if (icon === 'lens') {
    g.arc(-0.8, -0.8, 2.9, 0, 7)
    g.moveTo(1.4, 1.4); g.lineTo(4.2, 4.2)
    g.stroke()
  } else if (icon === 'hand') {
    // Postava s rozpaženýma rukama.
    g.moveTo(-4.4, -1.4); g.lineTo(4.4, -1.4); g.moveTo(0, -1.4); g.lineTo(0, 1.4); g.lineTo(-1.8, 4.6); g.moveTo(0, 1.4); g.lineTo(1.8, 4.6)
    g.stroke()
    g.beginPath(); g.arc(0, -4, 1.3, 0, 7); g.fill()
  } else {
    for (const y of [-3.4, -0.8, 1.8]) g.fillRect(-4, y, 8, 1.6)
  }
  g.restore()
}

/** Bublina: problém, čekání na boxy, nebo poplach u kontroly. */
export function bubble(g: G, kind: 'stuck' | 'trays' | 'alert', y: number): void {
  const color = kind === 'stuck' ? C.jam : C.queue
  rr(g, -7, y - 13, 14, 13, 4, color)
  g.beginPath()
  g.moveTo(-3, y - 1); g.lineTo(0, y + 3.5); g.lineTo(3, y - 1)
  g.fill()
  if (kind !== 'trays') {
    const ink = kind === 'stuck' ? '#fff' : C.ink
    rr(g, -1.2, y - 11, 2.4, 5.6, 1, ink)
    rr(g, -1.2, y - 4.3, 2.4, 2.4, 1, ink)
  } else {
    g.strokeStyle = C.ink
    g.lineWidth = 1.7
    g.beginPath()
    g.moveTo(-4, y - 8.5); g.lineTo(-3.4, y - 4); g.lineTo(3.4, y - 4); g.lineTo(4, y - 8.5)
    g.stroke()
  }
}
