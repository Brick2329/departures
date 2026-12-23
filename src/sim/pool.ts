/**
 * Úložiště entit v typovaných polích: každá vlastnost je jedno Int32Array.
 * Uvolněné indexy se používají znovu, za běhu tak nevzniká odpad pro GC.
 */
export type Fields<K extends string> = Record<K, Int32Array>

export function makeFields<K extends string>(keys: readonly K[], size: number): Fields<K> {
  const f = {} as Fields<K>
  for (const k of keys) f[k] = new Int32Array(size)
  return f
}

export interface PoolDump {
  hi: number
  free: number[]
  fields: Record<string, number[]>
}

export class Pool<K extends string> {
  readonly keys: readonly K[]
  f: Fields<K | 'alive'>
  /** Horní mez použitých indexů. */
  hi = 0
  count = 0
  private free: number[] = []

  constructor(keys: readonly K[], size = 256) {
    this.keys = keys
    this.f = makeFields<K | 'alive'>([...keys, 'alive'], size)
  }

  add(): number {
    let i = this.free.pop()
    if (i === undefined) {
      i = this.hi++
      if (i >= this.f.alive.length) this.grow()
    }
    for (const k of this.keys) this.f[k][i] = 0
    this.f.alive[i] = 1
    this.count++
    return i
  }

  remove(i: number): void {
    this.f.alive[i] = 0
    this.free.push(i)
    this.count--
  }

  /** Obsah jako obyčejná data. Pořadí volných indexů je součást stavu, rozhoduje o dalších číslech. */
  dump(): PoolDump {
    const fields: Record<string, number[]> = {}
    for (const k of [...this.keys, 'alive'] as const) fields[k] = Array.from(this.f[k].subarray(0, this.hi))
    return { hi: this.hi, free: [...this.free], fields }
  }

  load(d: PoolDump): void {
    this.hi = d.hi
    this.free = [...d.free]
    this.count = d.hi - d.free.length
    this.f = makeFields<K | 'alive'>([...this.keys, 'alive'], Math.max(256, d.hi * 2))
    // Vlastnost, kterou starší uložená hra nezná, zůstane nulová.
    for (const k of [...this.keys, 'alive'] as const) if (d.fields[k]) this.f[k].set(d.fields[k])
  }

  private grow(): void {
    const next = makeFields<K | 'alive'>([...this.keys, 'alive'], this.f.alive.length * 2)
    for (const k of [...this.keys, 'alive'] as const) next[k].set(this.f[k])
    this.f = next
  }
}
