import type { GameObject, World } from '../state.ts'
import { fieldOf } from '../world/flow.ts'
import { upgradeOf } from '../world/level.ts'

/** Pípne rám na dalšího cestujícího? */
export function beepAt(w: World, frame: GameObject): boolean {
  const share = w.data.beepShare * (upgradeOf(w, frame)?.alarm ?? 1)
  return share > 0 && w.rng.int(1, 1000) <= share * 10
}

/** Musí člověka prohlédnout obsluha přímo v rámu, protože se odsud k ruční prohlídce nedojde? */
export function needsHand(w: World, frame: GameObject): boolean {
  return !w.ofKind('search').some((o) => o.usable && fieldOf(w, o)[frame.exit] >= 0)
}
