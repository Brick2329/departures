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
