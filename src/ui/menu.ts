import type { Mode } from '../data/modes.ts'
import { AIRPORTS, modes } from '../data/modes.ts'
import { goals, rankOf } from '../data/goals.ts'
import type { SlotInfo } from '../worker/slots.ts'
import { Dialog } from './dialog.ts'
import { button, byId, el } from './dom.ts'
import { Flap } from './flap.ts'
import { help } from './help.ts'
import { icon } from './icons.ts'
import { czk } from './names.ts'
import { options } from './options.ts'
import { onSettings, settings } from './settings.ts'

export const VERSION = '1.0'
const SLOT_IDS = ['auto', 'slot2', 'slot3']

export interface MenuHooks {
  resume: (slot: string) => void
  create: (mode: Mode, name: string, slot: string) => void
  importGame: (file: File, slot: string) => void
  exportGame: () => void
  erase: (slot: string) => void
  /** Zpátky do hlavního menu. */
  quit: () => void
  /** Zavřelo se menu uprostřed hry. */
  closed: () => void
  flap: () => void
}

interface Row { root: HTMLButtonElement; time: Flap; name: Flap; gate: Flap; note: Flap; act: () => void }

const plural = (n: number, one: string, few: string, many: string) => (n === 1 ? one : n > 1 && n < 5 ? few : many)
const ago = (at: number) => (at ? new Date(at).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')

/** Hlavní menu jako odletová tabule a okna, která se z něj i ze hry otevírají. */
export class Menu {
  private readonly hooks: MenuHooks
  private readonly dialog: Dialog
  private readonly pauseDialog: Dialog
  private readonly rows: Row[]
  private slots: (SlotInfo | null)[] = [null, null, null]
  private known = false

  constructor(hooks: MenuHooks) {
    this.hooks = hooks
    // Pauza leží pod ostatními okny, zavření nastavení se vrátí do ní.
    this.pauseDialog = new Dialog('pause', () => hooks.closed())
    this.dialog = new Dialog('wide')
    const row = (act: () => void): Row => {
      const r = { time: new Flap(5), name: new Flap(12, hooks.flap, 'name'), gate: new Flap(2), note: new Flap(23, () => {}, 'note'), act }
      const root = button(null, act)
      root.append(r.time.root, r.name.root, r.gate.root, r.note.root)
      return { root, ...r }
    }
    this.rows = [
      row(() => { const last = this.last(); if (last) hooks.resume(last.slot); else this.newGame() }),
      row(() => this.newGame()), row(() => this.load()),
      row(() => this.help()), row(() => this.settings()), row(() => this.about()),
    ]
    const head = (t: string) => el('span', {}, t)
    byId('title').append(
      el('div', { className: 'board' },
        el('h1', {}, 'Departures'),
        el('p', {}, 'Postav odbavení, které stíhá'),
        el('div', { className: 'heads' }, head('Čas'), head('Směr'), head('Gate'), head('Poznámka')),
        el('nav', { ariaLabel: 'Hlavní menu' }, ...this.rows.map((r) => r.root))),
      el('p', { className: 'foot' }, `Verze ${VERSION}`))
    byId('title').addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (!step) return
      const list = this.rows.map((r) => r.root).filter((b) => !b.hidden)
      const at = list.indexOf(document.activeElement as HTMLButtonElement)
      list[(at + step + list.length) % list.length].focus()
      e.preventDefault()
    })
    onSettings(() => this.draw())
  }

  private last(): SlotInfo | null {
    return this.slots.filter((s) => s !== null && s.day > 0).sort((a, b) => b!.at - a!.at)[0] ?? null
  }

  setSlots(list: (SlotInfo | null)[]): void {
    this.slots = list
    this.known = true
    this.draw()
    if (this.dialog.open && this.dialog.root.dataset.page === 'load') this.load()
  }

  showTitle(on: boolean): void {
    document.body.dataset.screen = on ? 'title' : 'game'
    if (!on) { this.dialog.close(); this.pauseDialog.close() }
    this.draw()
  }

  private draw(): void {
    if (!this.known || !this.rows) return
    const last = this.last()
    const used = this.slots.filter((s) => s !== null).length
    const texts: [string, string][] = [
      ['Pokračovat', last ? `${last.name}, den ${last.day}` : ''],
      ['Nová hra', used < 3 ? 'Odbavení' : 'Vše obsazeno'],
      ['Uložené hry', `${used} ze 3`],
      ['Jak se hraje', 'Informace'],
      ['Nastavení', settings.muted ? 'Zvuk vypnutý' : `Hudba ${settings.music} %`],
      ['O hře', `Verze ${VERSION}`],
    ]
    this.rows[0].root.hidden = !last
    const now = new Date()
    now.setMinutes(Math.ceil(now.getMinutes() / 5) * 5)
    let k = 0
    texts.forEach(([name, note], i) => {
      const r = this.rows[i]
      if (r.root.hidden) return
      const delay = k * 90
      r.time.set(now.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }), delay)
      r.name.set(name, delay)
      r.gate.set(`${'AB'[Math.floor(k / 3)]}${(k % 3) + 1}`, delay)
      r.note.set(note, delay)
      r.root.setAttribute('aria-label', note ? `${name}, ${note}` : name)
      now.setMinutes(now.getMinutes() + 15)
      k++
    })
  }

  private show(page: string, title: string, ...content: (Node | string)[]): void {
    this.dialog.root.dataset.page = page
    this.dialog.show(title, ...content)
  }

  settings(): void { this.show('settings', 'Nastavení', options()) }
  help(): void { this.show('help', 'Jak se hraje', help()) }
  panel(title: string, content: HTMLElement): void { this.show('panel', title, content) }

  private about(): void {
    this.show('about', 'O hře',
      el('p', {}, 'Departures je hra o odbavení na letišti. Lidé a jejich zavazadla jdou každý svou cestou a tvým úkolem je, aby se nikdo nezdržel.'),
      el('p', {}, 'Obraz, zvuky i hudba vznikají přímo v prohlížeči. Hra nepotřebuje server, nic neposílá a uložené hry zůstávají jen v tomhle počítači.'),
      el('p', {}, 'Písma Space Grotesk, Inter a IBM Plex Mono jsou pod licencí SIL Open Font License. Letecké společnosti jsou smyšlené.'),
      el('p', { className: 'small' }, `Verze ${VERSION}`))
  }

  /** Menu uprostřed hry. */
  pause(persist: boolean, name: string): void {
    const file = this.filePicker((f) => {
      const slot = this.current ?? this.free()
      if (slot) this.hooks.importGame(f, slot)
    })
    const go = (text: string, act: () => void, main = false) => { const b = button(text, act); if (main) b.className = 'main'; return b }
    this.pauseDialog.show(persist ? name : 'Pauza',
      el('p', { className: 'small' }, persist ? 'Hra se ukládá sama.' : 'Tahle scéna se neukládá.'),
      el('div', { className: 'stack' },
        go('Pokračovat ve hře', () => this.pauseDialog.close(), true),
        go('Jak se hraje', () => this.help()),
        go('Nastavení', () => this.settings()),
        persist ? go('Uložit do souboru', this.hooks.exportGame) : null,
        persist ? go('Nahrát ze souboru místo téhle hry', () => file.click()) : null,
        go('Do hlavního menu', () => { this.pauseDialog.close(); this.hooks.quit() }), file))
  }

  /** Místo, kam se ukládá rozehraná hra. */
  current: string | null = null

  get pausing(): boolean {
    return this.pauseDialog.open
  }

  private free(): string | null {
    const i = this.slots.indexOf(null)
    return i < 0 ? null : SLOT_IDS[i]
  }

  private filePicker(pick: (f: File) => void): HTMLInputElement {
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true })
    file.onchange = () => { if (file.files?.[0]) pick(file.files[0]); file.value = '' }
    return file
  }

  private newGame(): void {
    const slot = this.free()
    if (!slot) {
      this.load('Všechna tři místa jsou obsazená. Nejdřív některou hru smaž.')
      return
    }
    let mode: Mode = 'career'
    const taken = this.slots.map((s) => s?.name)
    const fresh = AIRPORTS.filter((a) => !taken.includes(a))
    const name = el('input', { type: 'text', maxLength: 14, value: fresh[Math.floor(Math.random() * fresh.length)], spellcheck: false })
    const cards = el('div', { className: 'modes' })
    const draw = () => cards.replaceChildren(...modes.map((m) => {
      const b = button(null, () => { mode = m.id; draw() })
      b.setAttribute('aria-pressed', String(m.id === mode))
      b.append(el('b', {}, m.name), el('span', {}, m.text))
      return b
    }))
    draw()
    const start = button('Otevřít letiště', () => this.hooks.create(mode, name.value.trim() || fresh[0], slot))
    start.className = 'main'
    name.onkeydown = (e) => { if (e.key === 'Enter') start.click() }
    this.show('new', 'Nová hra', cards, el('label', { className: 'field' }, el('span', {}, 'Jméno letiště'), name), start)
  }

  private load(note = ''): void {
    const target = this.free()
    const file = this.filePicker((f) => { if (target) this.hooks.importGame(f, target) })
    const upload = button('Nahrát hru ze souboru', () => file.click())
    upload.disabled = !target
    this.show('load', 'Uložené hry', ...(note ? [el('p', { className: 'bad' }, note)] : []),
      el('div', { className: 'slots' }, ...this.slots.map((s) => {
        if (!s) return el('article', { className: 'empty' }, el('p', {}, 'Volné místo'))
        const erase = button('Smazat', () => {
          if (erase.dataset.sure) return this.hooks.erase(s.slot)
          erase.dataset.sure = '1'
          erase.textContent = 'Opravdu smazat?'
        })
        const play = button('Hrát', () => this.hooks.resume(s.slot))
        play.className = 'main'
        play.disabled = s.day === 0
        return el('article', {}, el('h3', {}, s.name),
          s.day === 0 ? el('p', {}, 'Tuhle hru nejde přečíst.') : el('p', {}, `${modes.find((m) => m.id === s.mode)!.name}, den ${s.day}`, el('br'),
            s.mode === 'free' ? 'volné stavění' : czk(s.money), el('br'), `${s.boarded} ${plural(s.boarded, 'cestující', 'cestující', 'cestujících')}`,
            ...(s.mode === 'free' ? [] : [el('br'), `${rankOf(s.goal)}, cíle ${s.goal}/${goals.length}`])),
          el('small', {}, ago(s.at)), el('div', { className: 'row' }, play, erase))
      })), el('div', { className: 'row' }, upload, file))
  }

  /** Poslední cíl je splněný. */
  finale(name: string, day: number): void {
    this.show('finale', 'Světový uzel',
      el('div', { className: 'medal' }, icon('goal', 44)),
      el('p', {}, `Letiště ${name} zvládlo za jeden den lety všech čtyř společností. Trvalo to ${day} ${plural(day, 'den', 'dny', 'dní')}.`),
      el('p', {}, 'Tím je kariéra dokončená. Letiště ale můžeš rozšiřovat dál, parcely nemají konec.'),
      button('Stavět dál', () => this.dialog.close()))
  }
}
