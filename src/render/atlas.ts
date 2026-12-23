import { Rectangle, Texture } from 'pixi.js'
import { airlines, type Airline, type Logo } from '../data/airlines.ts'
import { logoPoints } from './logo.ts'

/** Strana jednoho obrázku v atlasu v pixelech. */
const SIZE = 96
/** Kresby počítají se čtvercem 64×64, v herním světě měří 44 jednotek. */
const UNIT = 64
export const SPRITE_SCALE = 44 / SIZE

/** Obrázky jedné společnosti. */
interface AirlineSet {
  /** Index = stav (0 v pořádku, 1 bez cesty, 2 čeká na boxy) × 4 + příruční věci (1) + kufr (2). */
  people: Texture[]
  tray: Texture
  suitcase: Texture
}

export interface Atlas {
  airlines: AirlineSet[]
  porter: Texture
  porterLoaded: Texture
}

const INK = '#1C2430'
const LIGHT = '#F3F5F1'
const COLUMNS = 14

/** Nakreslí všechny pohyblivé obrázky do jedné textury, aby se kreslily jedním voláním. */
export function makeAtlas(): Atlas {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE * COLUMNS
  canvas.height = SIZE * (airlines.length + 1)
  const g = canvas.getContext('2d')!
  g.scale(SIZE / UNIT, SIZE / UNIT)
  const square = (x: number, y: number, w: number, h: number, r: number, fill: string, stroke = '') => {
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    g.fillStyle = fill
    g.fill()
    if (!stroke) return
    g.strokeStyle = stroke
    g.lineWidth = 4
    g.stroke()
  }
  const mark = (logo: Logo, x: number, y: number, r: number) => {
    const p = logoPoints(logo, x, y, r)
    g.beginPath()
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
    g.fillStyle = '#fff'
    g.fill()
  }
  const suitcase = (a: Airline, x: number, y: number, w: number, h: number) => {
    square(x + w / 2 - 5, y - 5, 10, 8, 2, LIGHT, INK)
    square(x, y, w, h, 4, a.color, INK)
    mark(a.logo, x + w / 2, y + h / 2, Math.min(w, h) * 0.3)
  }
  const { source } = Texture.from(canvas)
  source.autoGenerateMipmaps = true
  const cut = (x: number, y: number) => new Texture({ source, frame: new Rectangle(x * SIZE, y * SIZE, SIZE, SIZE) })

  const sets = airlines.map((a, row): AirlineSet => {
    g.save()
    g.translate(0, row * UNIT)
    const people: Texture[] = []
    for (let i = 0; i < 12; i++) {
      const x = i * UNIT
      const mood = i >> 2
      square(x + 14, 8, 32, 48, 8, a.color, mood === 1 ? '#D13B2E' : INK)
      square(x + 22, 13, 16, 14, 7, '#F2E3D3')
      mark(a.logo, x + 30, 42, 8)
      if (i & 1) square(x + 43, 30, 15, 18, 4, LIGHT, INK)
      if (i & 2) suitcase(a, x + 4, 40, 17, 20)
      if (mood === 1) {
        square(x + 2, 2, 22, 22, 11, '#D13B2E')
        g.fillStyle = '#fff'
        g.fillRect(x + 11, 6, 4, 9)
        g.fillRect(x + 11, 17, 4, 4)
      } else if (mood === 2) {
        // Čeká na boxy: žlutý odznak s prázdným boxem.
        square(x + 2, 2, 26, 22, 5, '#F2B705', INK)
        square(x + 8, 9, 14, 8, 2, LIGHT)
      }
      people.push(cut(i, row))
    }
    square(UNIT * 12 + 8, 12, 48, 40, 5, '#DDE1E4', INK)
    square(UNIT * 12 + 17, 19, 30, 26, 4, a.color)
    mark(a.logo, UNIT * 12 + 32, 32, 8)
    suitcase(a, UNIT * 13 + 14, 12, 36, 44)
    g.restore()
    return { people, tray: cut(12, row), suitcase: cut(13, row) }
  })

  // Nosič v bílé uniformě, bez nákladu a s ním.
  g.translate(0, airlines.length * UNIT)
  for (const at of [0, UNIT]) {
    square(at + 14, 10, 32, 44, 8, LIGHT, INK)
    square(at + 22, 16, 16, 14, 7, '#F2E3D3')
    square(at + 17, 38, 26, 6, 1, '#4C5666')
  }
  for (let k = 0; k < 3; k++) square(UNIT + 30, 44 - k * 9, 30, 8, 2, '#DDE1E4', INK)
  return { airlines: sets, porter: cut(0, airlines.length), porterLoaded: cut(1, airlines.length) }
}

const labels = new Map<string, Texture>()

/** Popisek objektu jako textura, stejný text se vyrobí jen jednou. */
export function labelTexture(text: string): Texture {
  const known = labels.get(text)
  if (known) return known
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')!
  const font = '600 36px "Inter Variable", sans-serif'
  g.font = font
  canvas.width = Math.ceil(g.measureText(text).width) + 4
  canvas.height = 46
  g.font = font
  g.fillStyle = '#1C2430'
  g.textBaseline = 'middle'
  g.fillText(text, 2, 24)
  const texture = Texture.from(canvas)
  texture.source.autoGenerateMipmaps = true
  labels.set(text, texture)
  return texture
}
