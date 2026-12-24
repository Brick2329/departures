import { button, el } from './dom.ts'
import { change, settings, type Quality, type Settings } from './settings.ts'

type Numeric = 'music' | 'effects' | 'ambience' | 'scale'
type Flag = 'calm' | 'edge' | 'away' | 'fps' | 'muted'

function slider(key: Numeric, name: string, min: number, max: number, step: number): HTMLElement {
  const value = el('output', {}, `${settings[key]} %`)
  const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(settings[key]) })
  const act = () => { change({ [key]: Number(input.value) }); value.textContent = `${input.value} %` }
  // Velikost panelů až po puštění, jinak by jezdec ujížděl pod rukou.
  if (key === 'scale') { input.onchange = act; input.oninput = () => { value.textContent = `${input.value} %` } } else input.oninput = act
  return el('label', { className: 'slider' }, el('span', {}, name), input, value)
}

function toggle(key: Flag, name: string, note = ''): HTMLElement {
  const input = el('input', { type: 'checkbox', checked: settings[key] })
  input.onchange = () => change({ [key]: input.checked } as Partial<Settings>)
  return el('label', { className: 'toggle' }, input, el('span', {}, name, note ? el('small', {}, note) : null))
}

function quality(): HTMLElement {
  const names: [Quality, string][] = [['auto', 'Automatická'], ['full', 'Nejvyšší'], ['low', 'Úsporná']]
  const row = el('div', { className: 'segments' })
  const draw = () => row.replaceChildren(...names.map(([q, name]) => {
    const b = button(name, () => { change({ quality: q }); draw() })
    b.setAttribute('aria-pressed', String(settings.quality === q))
    return b
  }))
  draw()
  return el('div', { className: 'field' }, el('span', {}, 'Ostrost obrazu'), row,
    el('small', {}, 'Automatická ji sama sníží, kdyby hra na tvém počítači nestíhala.'))
}

function screen(): HTMLElement {
  const text = () => (document.fullscreenElement ? 'Zpět do okna' : 'Přes celou obrazovku')
  const b = button(text(), () => {
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
    void done.then(() => { b.textContent = text() }, () => {})
  })
  return b
}

/** Obsah okna s nastavením. */
export function options(): HTMLElement {
  return el('div', { className: 'options' },
    el('section', {}, el('h3', {}, 'Zvuk'),
      slider('music', 'Hudba', 0, 100, 5), slider('effects', 'Zvuky', 0, 100, 5), slider('ambience', 'Ruch letiště', 0, 100, 5),
      toggle('muted', 'Ztlumit všechno')),
    el('section', {}, el('h3', {}, 'Obraz'),
      quality(), slider('scale', 'Velikost panelů', 80, 130, 5),
      toggle('calm', 'Méně animací'), toggle('fps', 'Ukazovat snímky za sekundu'), screen()),
    el('section', {}, el('h3', {}, 'Ovládání'),
      toggle('edge', 'Posouvat mapu u kraje obrazovky'),
      toggle('away', 'Pozastavit, když přepnu jinam', 'Jinak letiště běží dál i na pozadí.')),
  )
}
