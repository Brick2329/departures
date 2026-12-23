import type { Airline } from '../data/airlines.ts'
import { logoPoints } from '../render/logo.ts'

type Child = Node | string | null

/** Vytvoří prvek. Texty se vkládají jako text, ne jako HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props)
  for (const c of children) if (c !== null) e.append(c)
  return e
}

export function byId(id: string): HTMLElement {
  return document.getElementById(id)!
}

/** Tlačítko, které si po kliknutí nenechá zaměření, aby mezerník dál pauzoval. */
export function button(label: Child, onClick: () => void, title = ''): HTMLButtonElement {
  const b = el('button', { type: 'button', title }, label)
  b.onclick = () => { onClick(); b.blur() }
  return b
}

const SVG = 'http://www.w3.org/2000/svg'

/** Znak společnosti v jejím barevném poli. */
export function logo(a: Airline, size = 18): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true', class: 'logo' })) svg.setAttribute(k, String(v))
  const field = document.createElementNS(SVG, 'rect')
  for (const [k, v] of Object.entries({ width: 20, height: 20, rx: 4, fill: a.color })) field.setAttribute(k, String(v))
  const mark = document.createElementNS(SVG, 'polygon')
  mark.setAttribute('points', logoPoints(a.logo, 10, 10, 6).join(' '))
  mark.setAttribute('fill', '#fff')
  svg.append(field, mark)
  return svg
}
