import { effects, instruments, loops, type Sound } from './synth.ts'

export interface Rendered { group: 'effect' | 'loop' | 'note'; name: string; midi: number; data: Sound }

// Nejdřív krátké zvuky, ty hráč uslyší první. Hudba počká.
const send = (group: Rendered['group'], name: string, midi: number, data: Sound) => self.postMessage({ group, name, midi, data } satisfies Rendered, { transfer: [data.buffer] })
for (const [name, make] of Object.entries(effects)) send('effect', name, 0, make())
for (const [name, make] of Object.entries(loops)) send('loop', name, 0, make())
for (const [name, { notes, make }] of Object.entries(instruments)) for (const midi of notes) send('note', name, midi, make(midi))
self.postMessage(null)
