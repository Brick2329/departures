import { button, el } from './dom.ts'
import { icon } from './icons.ts'

/** Okno přes celou hru. Zavírá se křížkem, klávesou Esc a klepnutím vedle. */
export class Dialog {
  readonly root = document.createElement('dialog')
  readonly body = el('div', { className: 'body' })
  private readonly title = el('h2')
  private readonly onClose: () => void

  constructor(className: string, onClose: () => void = () => {}) {
    this.onClose = onClose
    this.root.className = `dialog ${className}`
    const close = button(icon('close'), () => this.close())
    close.className = 'close'
    close.setAttribute('aria-label', 'Zavřít')
    this.root.append(el('div', { className: 'card' }, el('header', {}, this.title, close), this.body))
    this.root.addEventListener('pointerdown', (e) => { if (e.target === this.root) this.close() })
    this.root.addEventListener('close', () => this.onClose())
    document.body.append(this.root)
  }

  get open(): boolean {
    return this.root.open
  }

  show(title: string, ...content: (Node | string)[]): void {
    this.title.textContent = title
    this.body.replaceChildren(...content)
    if (!this.root.open) this.root.showModal()
    // Prohlížeč by jinak označil křížek.
    const first = this.body.querySelector<HTMLElement>('.main, [aria-pressed="true"]')
    if (first) first.focus({ preventScroll: true })
    else (document.activeElement as HTMLElement | null)?.blur()
    this.body.scrollTop = 0
  }

  close(): void {
    if (this.root.open) this.root.close()
  }
}

/** Je přes hru otevřené nějaké okno? */
export const dialogOpen = (): boolean => document.querySelector('dialog[open]') !== null
