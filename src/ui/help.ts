import { airlines } from '../data/airlines.ts'
import { contractDefs } from '../data/contracts.ts'
import type { Kind } from '../data/objects.ts'
import { button, el, logo } from './dom.ts'
import { thumbnail } from './icons.ts'
import { NAMES } from './names.ts'

const item = (kind: Kind, text: string) => el('li', {}, el('span', { className: 'thumb' }, thumbnail(kind, 76, 58)), el('div', {}, el('b', {}, NAMES[kind]), el('p', {}, text)))
const list = (...items: HTMLElement[]) => el('ul', { className: 'parts' }, ...items)
const p = (text: string) => el('p', {}, text)
const keys = (rows: [string, string][]) => el('table', { className: 'keys' }, ...rows.map(([k, text]) => el('tr', {}, el('td', {}, ...k.split(' ').map((x) => el('kbd', {}, x))), el('td', {}, text))))

const PAGES: [string, () => HTMLElement[]][] = [
  ['Začátek', () => [
    p('Stavíš odbavení na letišti. Lidé přijdou vchodem vlevo nahoře a potřebují se dostat ke gatu vpravo dole. Příruční věci přitom putují rentgenem zvlášť a za kontrolou se musí se svým majitelem zase sejít.'),
    el('ol', { className: 'steps' },
      el('li', {}, 'Klikni na prázdný gate a vyber leteckou společnost.'),
      el('li', {}, 'Postav přepážku. Od ní veď pás kufrů přes stěnu až k otvoru vedle gatu.'),
      el('li', {}, 'Do stěny postav rentgen a rám. Před rentgen patří odkládání, za něj vyzvednutí, všechno spojené pásem.'),
      el('li', {}, 'K odkládání dej vratný bod s boxy.'),
      el('li', {}, 'Sleduj, kde se tvoří fronta, a to místo posil.')),
    p('Nikam nespěcháš. Letadlo počká, až nastoupí všichni a naloží se poslední kufr. Pomalé letiště jen méně vydělává a nic nejde prohrát. Bourání vrátí celou cenu.'),
  ]],
  ['Stavby', () => [list(
    item('counter', 'Odbaví cestující jedné společnosti a jejich kufry pošle na pás. Pás se otočí na tu stranu, kam napojíš další.'),
    item('deposit', 'Lidé tu vyloží věci do boxů. Potřebuje pás k rentgenu a v dosahu vratný bod.'),
    item('returns', 'Zásoba boxů. Nosič je sem vozí zpátky z vyzvednutí.'),
    item('xray', 'Přilne ke stěně a prohlíží boxy. Podezřelý otevře obsluha na místě a rentgen zatím stojí.'),
    item('frame', 'Přilne ke stěně, projdou jím lidé. Když pípne, prověření ho zdrží.'),
    item('reclaim', 'Lidé si tu seberou věci. Prázdné boxy se vrší na konci a plná zóna zastaví pás.'),
    item('check', 'Otevírá podezřelé boxy místo rentgenu. Patří na jednu větev rozdělovače, ten je sem posílá sám.'),
    item('search', 'Převezme lidi, na které rám pípl, a rám může pokračovat.'),
    item('shop', 'Vydělává na lidech, kterým po kontrole zbyl volný čas. Nejlíp cestou ke gatu.'))]],
  ['Pásy', () => [
    p('Pás táhni myší ve směru jízdy. V rohu se sám zaoblí a tam, kde přejede stěnu, vznikne tunel: ven z haly pro kufry, zpátky do haly pro prázdné boxy.'),
    list(
      item('underpass', 'Vede pás pod podlahou, lidé přes něj přejdou.'),
      item('merger', 'Spojí dva nebo tři pásy do jednoho a vstupy střídá.'),
      item('splitter', 'Rozdělí pás do větví. Filtr v něm vybírá společnost nebo podezřelé boxy.'),
      item('crossing', 'Převede jeden pás přes druhý.')),
    p('Fronty u přepážky, odkládání a rámu jde vytvarovat páskami, třeba do hada. Lidé pak nestojí v cestě ostatním.'),
  ]],
  ['Společnosti', () => [
    p('Každá společnost potřebuje vlastní gate, přepážku a pás kufrů od přepážky k otvoru vedle gatu. Lidé i kufry mají její barvu.'),
    el('ul', { className: 'parts' }, ...airlines.map((a) => {
      const c = contractDefs[a.kind]
      return el('li', {}, el('span', { className: 'thumb' }, logo(a, 34)), el('div', {}, el('b', {}, `${a.name}, ${c.name.toLowerCase()}`), el('p', {}, `${a.focus} Na let ${c.passengers} lidí, kufr má ${c.bagShare} %.`)))
    })),
    p('Peníze dostaneš za každý odlet a z obchodů, mzdy se platí na konci dne. Reputace roste s odlety, za spokojené lidi dvakrát rychleji. Spokojený je ten, kdo došel ke gatu, než mu vypršel volný čas.'),
  ]],
  ['Klávesy', () => [keys([
    ['Mezerník', 'Pauza'], [', .', 'Zpomalit, zrychlit'], ['W A S D', 'Posun mapy, jde to i šipkami a tažením myší'], ['Kolečko', 'Přiblížení'], ['Home', 'Celé letiště na obrazovku'],
    ['1 … 9 0 -', 'Stavby podle čísel v liště'], ['O C H', 'Obchod, dodatečná kontrola, prohlídka'], ['P', 'Pásky fronty'], ['X', 'Bourání'],
    ['R', 'Otočit'], ['F', 'Přístup z druhé strany'], ['M', 'Přesunout vybrané'], ['U', 'Vylepšit vybrané'], ['Delete', 'Zbourat vybrané'],
    ['K', 'Kontrakty'], ['L', 'Pozemek'], ['T', 'Přehled a cíle'], ['Q', 'Vytížení'], ['N', 'Zvuk'], ['Esc', 'Zrušit, pak menu'],
  ])]],
]

/** Obsah nápovědy se záložkami. */
export function help(): HTMLElement {
  const nav = el('nav', { className: 'segments' })
  const page = el('div', { className: 'page' })
  const open = (k: number) => {
    nav.replaceChildren(...PAGES.map(([name], i) => {
      const b = button(name, () => open(i))
      b.setAttribute('aria-pressed', String(i === k))
      return b
    }))
    page.replaceChildren(...PAGES[k][1]())
  }
  open(0)
  return el('div', { className: 'help' }, nav, page)
}
