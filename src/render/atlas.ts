import { Rectangle, Texture } from 'pixi.js'

/** Strana jednoho obrázku v atlasu v pixelech. */
const SIZE = 96
/** Kresby počítají se čtvercem 64×64, v herním světě měří 44 jednotek. */
const UNIT = 64
export const SPRITE_SCALE = 44 / SIZE

export interface Atlas {
  person: Texture
  personWithBag: Texture
  stuck: Texture
  stuckWithBag: Texture
  box: Texture
  needsTrays: Texture
  porter: Texture
  porterLoaded: Texture
}

/** Nakreslí všechny pohyblivé obrázky do jedné textury, aby se kreslily jedním voláním. */
export function makeAtlas(company: string): Atlas {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE * 8
  canvas.height = SIZE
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
  const person = (at: number, bag: boolean, stuck: boolean) => {
    square(at + 14, 10, 32, 44, 8, company, stuck ? '#D13B2E' : '#1C2430')
    square(at + 22, 16, 16, 14, 7, '#F2E3D3')
    if (bag) square(at + 40, 32, 16, 20, 4, '#F3F5F1', '#1C2430')
    if (stuck) {
      square(at + 2, 2, 22, 22, 11, '#D13B2E')
      g.fillStyle = '#fff'
      g.fillRect(at + 11, 6, 4, 9)
      g.fillRect(at + 11, 17, 4, 4)
    }
  }
  person(0, false, false)
  person(UNIT, true, false)
  person(UNIT * 2, false, true)
  person(UNIT * 3, true, true)
  square(UNIT * 4 + 8, 12, 48, 40, 5, '#DDE1E4', '#1C2430')
  square(UNIT * 4 + 18, 20, 28, 24, 4, company)
  // Čeká na boxy: žlutý odznak s prázdným boxem.
  person(UNIT * 5, true, false)
  square(UNIT * 5 + 1, 1, 26, 22, 5, '#F2B705', '#1C2430')
  square(UNIT * 5 + 7, 8, 14, 8, 2, '#F3F5F1')
  // Nosič v bílé uniformě, s nákladem a bez něj.
  for (const at of [UNIT * 6, UNIT * 7]) {
    square(at + 14, 10, 32, 44, 8, '#F3F5F1', '#1C2430')
    square(at + 22, 16, 16, 14, 7, '#F2E3D3')
    square(at + 17, 38, 26, 6, 1, '#4C5666')
  }
  for (let k = 0; k < 3; k++) square(UNIT * 7 + 30, 44 - k * 9, 30, 8, 2, '#DDE1E4', '#1C2430')

  const { source } = Texture.from(canvas)
  source.autoGenerateMipmaps = true
  const cut = (i: number) => new Texture({ source, frame: new Rectangle(i * SIZE, 0, SIZE, SIZE) })
  return { person: cut(0), personWithBag: cut(1), stuck: cut(2), stuckWithBag: cut(3), box: cut(4),
    needsTrays: cut(5), porter: cut(6), porterLoaded: cut(7) }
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
