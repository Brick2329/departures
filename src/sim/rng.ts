/** Generátor náhody se seedem (mulberry32). Stav je jedno číslo, takže jde snadno uložit. */
export class Rng {
  state: number

  constructor(seed: number) {
    this.state = seed >>> 0
  }

  /** Celé 32bitové číslo bez znaménka. */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (t ^ (t >>> 14)) >>> 0
  }

  /** Celé číslo z rozsahu včetně obou mezí. */
  int(min: number, max: number): number {
    return min + (this.next() % (max - min + 1))
  }
}
