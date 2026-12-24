const DB = 'departures'
const STORE = 'saves'

function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE)
    r.onsuccess = () => ok(r.result)
    r.onerror = () => fail(r.error)
  })
}

export async function readSave<T = string>(key: string): Promise<T | null> {
  const db = await open()
  try {
    return await new Promise((ok, fail) => {
      const r = db.transaction(STORE).objectStore(STORE).get(key)
      r.onsuccess = () => ok((r.result as T | undefined) ?? null)
      r.onerror = () => fail(r.error)
    })
  } finally {
    db.close()
  }
}

/** Zapíše všechno naráz, nebo nic. `null` klíč smaže. */
export async function writeSave(entries: Record<string, unknown>): Promise<void> {
  const db = await open()
  try {
    await new Promise<void>((ok, fail) => {
      const t = db.transaction(STORE, 'readwrite')
      for (const [key, value] of Object.entries(entries)) {
        if (value === null) t.objectStore(STORE).delete(key)
        else t.objectStore(STORE).put(value, key)
      }
      t.oncomplete = () => ok()
      t.onerror = t.onabort = () => fail(t.error)
    })
  } finally {
    db.close()
  }
}
