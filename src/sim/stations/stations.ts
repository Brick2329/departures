import { advance, glide, leave } from '../people/people.ts'
import { boxOf, Loc, record, Stage, State, type World } from '../state.ts'

/** Posouvá fronty a posílá lidi z čela na volná místa obsluhy. */
export function updateQueues(w: World): void {
  const p = w.people.f
  for (const o of w.objects.values()) {
    if (o.queue.length === 0 || o.kind === 'gate' || !o.usable) continue
    const slots = Math.min(w.data.objects[o.kind].slots, o.slots.length)
    for (let s = 0; s < slots && o.queue.length > 0; s++) {
      if (o.slots[s] >= 0) continue
      const i = o.queue[0]
      if (p.to[i] !== p.tile[i]) break
      o.queue.shift()
      o.slots[s] = i
      p.slot[i] = s
      p.state[i] = State.TO_SLOT
      glide(w, i, o.spots[s % o.spots.length])
    }
    if (o.chain.length === 0) continue
    for (let k = 0; k < o.queue.length; k++) {
      const i = o.queue[k]
      const want = Math.min(k, o.chain.length - 1)
      if (p.chain[i] === want || p.to[i] !== p.tile[i]) continue
      const at = p.chain[i]
      p.chain[i] = at < 0 ? want : at + Math.sign(want - at)
      glide(w, i, o.chain[p.chain[i]])
    }
  }
}

export function finishService(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])!
  record(o.log, w.tick)
  if (o.kind === 'counter') {
    advance(w, i, Stage.DEPOSIT)
  } else if (o.kind === 'deposit') {
    const b = w.boxes.f
    for (let k = 0; k < p.boxes[i]; k++) {
      const box = boxOf(w, i, k)
      b.loc[box] = Loc.PENDING
      b.ref[box] = o.id
      b.last[box] = k === p.boxes[i] - 1 ? 1 : 0
      o.pending.push(box)
    }
    p.state[i] = State.UNLOAD
  } else {
    leave(w, i)
    advance(w, i, Stage.RECLAIM)
  }
}
