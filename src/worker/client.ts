import type { FromWorker, ToWorker } from './protocol.ts'

type Handlers = { [T in FromWorker['type']]: (m: Extract<FromWorker, { type: T }>) => void }

/** Spojení hlavního vlákna se simulací ve workeru. */
export function connect(handlers: Handlers, crashed: () => void): (m: ToWorker) => void {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  worker.onerror = (e) => { console.error(e.message); crashed() }
  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    ;(handlers[e.data.type] as (m: FromWorker) => void)(e.data)
  }
  return (m) => worker.postMessage(m, m.type === 'buffer' ? [m.buffer] : [])
}
