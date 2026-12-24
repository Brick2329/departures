import { el } from './dom.ts'
import { settings } from './settings.ts'

const LETTERS = 'AÁBCČDĎEÉFGHIÍJKLMNOPRŘSŠTUVYZŽ0123456789 '
const STEP = 45

/** Text z překlápěcích písmen, jako na odletové tabuli. Mění se jen písmena, která jsou jiná. */
export class Flap {
  readonly root: HTMLElement
  private readonly cells: HTMLElement[] = []
  private shown = ''
  private goal = ''
  private timer = 0
  private left = 0
  private readonly tick: () => void

  /** `tick` se zavolá při každém překlopení, pro zvuk. */
  constructor(length: number, tick: () => void = () => {}, className = '') {
    this.tick = tick
    this.root = el('span', { className: `flap ${className}` })
    for (let i = 0; i < length; i++) {
      const c = el('i', {}, ' ')
      this.cells.push(c)
      this.root.append(c)
    }
    this.root.setAttribute('aria-hidden', 'true')
    this.shown = ' '.repeat(length)
  }

  set(text: string, delay = 0): void {
    const goal = text.toLocaleUpperCase('cs').slice(0, this.cells.length).padEnd(this.cells.length)
    if (goal === this.goal) return
    this.goal = goal
    clearInterval(this.timer)
    if (settings.calm) return this.write(goal)
    // Písmena se zastavují zleva doprava.
    this.left = -Math.round(delay / STEP)
    this.timer = window.setInterval(() => this.turn(), STEP)
  }

  private turn(): void {
    const k = this.left++
    if (k < 0) return
    const settled = Math.floor(k * 1.6) - 3
    let text = ''
    for (let i = 0; i < this.goal.length; i++) {
      text += i <= settled || this.shown[i] === this.goal[i] ? this.goal[i] : LETTERS[(i * 7 + k * 5) % LETTERS.length]
    }
    if (text !== this.shown && k % 2 === 0) this.tick()
    this.write(text)
    if (settled >= this.goal.length) clearInterval(this.timer)
  }

  private write(text: string): void {
    for (let i = 0; i < text.length; i++) if (text[i] !== this.shown[i]) this.cells[i].textContent = text[i]
    this.shown = text
  }
}
