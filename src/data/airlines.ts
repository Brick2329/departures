export interface Airline {
  name: string
  color: string
}

/** Smyšlené letecké společnosti. */
export const airlines: Record<string, Airline> = {
  vltavia: { name: 'Vltavia Air', color: '#2457D6' },
}
