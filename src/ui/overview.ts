import { airlines } from '../data/airlines.ts'
import { goals, nextRank, rankOf } from '../data/goals.ts'
import type { Info } from '../worker/protocol.ts'
import { button, el, logo } from './dom.ts'
import { czk } from './names.ts'

const DAYS = 14

interface Bar { label: string; value: number; text: string; now: boolean }

/** Jeden sloupcový graf po dnech. Hodnota je vidět při najetí, nejvyšší a poslední i bez něj. */
function chart(title: string, bars: Bar[]): HTMLElement {
  const top = Math.max(1, ...bars.map((b) => b.value))
  const best = bars.findIndex((b) => b.value === top)
  const readout = el('output', {})
  const rest = () => { readout.textContent = best >= 0 ? `nejvíc ${bars[best]?.text ?? ''}` : '' }
  rest()
  return el('figure', { className: 'chart' },
    el('figcaption', {}, el('b', {}, title), readout),
    el('div', { className: 'bars' }, ...bars.map((b) => {
      const fill = el('i', { className: b.now ? 'now' : '' })
      fill.style.height = `${Math.max(b.value > 0 ? 2 : 0, (Math.max(0, b.value) / top) * 100)}%`
      const col = el('div', { tabIndex: 0 }, el('span', {}, fill), el('small', {}, b.label))
      col.setAttribute('aria-label', `${b.label}: ${b.text}`)
      col.onpointerenter = col.onfocus = () => { readout.textContent = `${b.label}: ${b.text}` }
      col.onpointerleave = col.onblur = rest
      return col
    })))
}

/** Okno s cíli a statistikou. */
export function overview(info: Info): HTMLElement {
  const done = info.goal.index
  const parts: HTMLElement[] = []
  const days = [...info.history.slice(-(DAYS - 1)), { day: info.day, boarded: info.today.boarded, departed: info.today.departed, income: info.incomeToday, sales: info.salesToday, wages: 0, mood: info.mood }]
  const label = (d: { day: number }) => (d.day === info.day ? 'dnes' : `${d.day}.`)
  parts.push(el('section', { className: 'tiles' },
    ...([['Odletělo lidí', String(info.boarded)], ['Odletělo letů', String(info.departed)], ['Reputace', String(info.reputation)], ['Spokojenost', info.mood < 0 ? '–' : `${info.mood} %`], ['Tržby obchodů', czk(info.totals.sales)], ['Zaplacené mzdy', czk(info.wages.paid)]] as const)
      .map(([k, v]) => el('div', {}, el('small', {}, k), el('b', {}, v)))))
  parts.push(el('section', { className: 'charts' },
    chart('Lidí za den', days.map((d) => ({ label: label(d), value: d.boarded, text: `${d.boarded} lidí`, now: d.day === info.day }))),
    chart('Příjmy za den', days.map((d) => ({ label: label(d), value: d.income, text: czk(d.income), now: d.day === info.day })))))
  const table = el('table', { hidden: true }, el('tr', {}, ...['Den', 'Lidí', 'Letů', 'Příjmy', 'Z toho obchody', 'Mzdy', 'Spokojenost'].map((t) => el('th', {}, t))),
    ...days.toReversed().map((d) => el('tr', {}, ...[label(d), String(d.boarded), String(d.departed), czk(d.income), czk(d.sales), d.day === info.day ? '–' : czk(d.wages), d.mood < 0 ? '–' : `${d.mood} %`].map((t) => el('td', {}, t)))))
  const show = button('Ukázat tabulku', () => { table.hidden = !table.hidden; show.textContent = table.hidden ? 'Ukázat tabulku' : 'Schovat tabulku' })
  parts.push(el('section', {}, show, table))
  parts.push(el('section', {}, el('h3', {}, 'Lety podle společností'), el('div', { className: 'fleet' }, ...airlines.map((a, i) => el('span', {}, logo(a), a.name, el('b', {}, String(info.totals.byAirline[i] ?? 0)))))))
  if (done >= 0) {
    const next = nextRank(done)
    parts.unshift(el('p', { className: 'rank' }, el('b', {}, rankOf(done)), next ? ` Po ${next.at}. cíli z něj bude ${next.name.toLowerCase()}.` : ' Všechny cíle jsou splněné, dál se staví jen pro radost.'))
    parts.push(el('section', {}, el('h3', {}, `Cíle, splněno ${done} ze ${goals.length}`), el('ol', { className: 'goals' }, ...goals.map((g, i) => el('li', { className: i < done ? 'done' : i === done ? 'now' : '' },
      el('b', {}, g.title), el('span', {}, i > done ? '' : g.text), el('em', {}, czk(g.reward)))))))
  }
  return el('div', { className: 'overview' }, ...parts)
}
