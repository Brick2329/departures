import type { Kind } from '../data/objects.ts'
import { paint } from '../render/iso/iso.ts'
import { objectModel } from '../render/iso/objects.ts'
import { areaOf } from '../render/sprites.ts'

const SVG = 'http://www.w3.org/2000/svg'

/** Tahové ikony na mřížce 20×20. */
const PATHS = {
  pause: 'M7 4v12M13 4v12',
  play: 'M7 4l9 6-9 6z',
  fast: 'M4 5l6 5-6 5zM10 5l6 5-6 5z',
  faster: 'M2 6l5 4-5 4zM7.5 6l5 4-5 4zM13 6l5 4-5 4z',
  menu: 'M3 5h14M3 10h14M3 15h14',
  sound: 'M3 8v4h3l4 3V5L6 8zM13 7.5a4 4 0 010 5M15.5 5a7.5 7.5 0 010 10',
  mute: 'M3 8v4h3l4 3V5L6 8zM13.5 8l4 4M17.5 8l-4 4',
  contracts: 'M5 2.5h7l3.5 3.5v11.5H5zM7.5 9h5M7.5 12h5M7.5 15h3',
  land: 'M10 3l8 4.5-8 4.5-8-4.5zM2 12l8 4.5 8-4.5',
  stats: 'M3 17V10M8 17V4M13 17V8M18 17H2',
  load: 'M3 14a7 7 0 1114 0M10 14l3.5-5',
  select: 'M5 3l10 7-4.5 1L8 16z',
  remove: 'M4 6h12M8 6V3.5h4V6M5.5 6l1 11h7l1-11M8.5 9v5M11.5 9v5',
  lane: 'M4 5v12M16 5v12M4 7c4 4 8 4 12 0M4 5h.01M16 5h.01',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  center: 'M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4M10 8v4M8 10h4',
  goal: 'M5 18V3M5 3.5h10l-2.5 3.5L15 10.5H5',
  close: 'M5 5l10 10M15 5L5 15',
  back: 'M9 4l-6 6 6 6M3 10h14',
} as const
export type Icon = keyof typeof PATHS

const FILLED: Icon[] = ['play', 'fast', 'faster']

export function icon(name: Icon, size = 18): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  const fill = FILLED.includes(name) ? 'currentColor' : 'none'
  for (const [k, v] of Object.entries({ viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true', class: 'icon', fill, stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(k, String(v))
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', PATHS[name])
  svg.append(path)
  return svg
}

/** Obrázek stavby do lišty a nápovědy, stejnou kresbou jako na mapě. */
export function thumbnail(kind: Kind, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const density = Math.max(2, Math.ceil(window.devicePixelRatio))
  canvas.width = width * density
  canvas.height = height * density
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  const g = canvas.getContext('2d')!
  const model = objectModel(kind, 0, 0, 0, kind === 'counter', { bare: true })
  // Kresba se nejdřív změří podle skutečných bodů, odhad plochy má kolem velkou rezervu.
  const [x0, y0, x1, y1] = areaOf(model.prims)
  const probe = document.createElement('canvas')
  probe.width = Math.ceil(x1 - x0)
  probe.height = Math.ceil(y1 - y0)
  const p = probe.getContext('2d', { willReadFrequently: true })!
  p.translate(-x0, -y0)
  paint(p, model.prims)
  const data = p.getImageData(0, 0, probe.width, probe.height).data
  let [l, t, r, b] = [probe.width, probe.height, 0, 0]
  for (let y = 0; y < probe.height; y++) for (let x = 0; x < probe.width; x++) {
    if (data[(y * probe.width + x) * 4 + 3] === 0) continue
    l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1)
  }
  const scale = Math.min(width / (r - l), height / (b - t), 1)
  g.scale(density, density)
  g.translate(width / 2, height / 2)
  g.scale(scale, scale)
  g.translate(-x0 - (l + r) / 2, -y0 - (t + b) / 2)
  paint(g, model.prims)
  return canvas
}
