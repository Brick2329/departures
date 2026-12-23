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

export async function readSave(key: string): Promise<string | null> {
  const db = await open()
  try {
    return await new Promise((ok, fail) => {
      const r = db.transaction(STORE).objectStore(STORE).get(key)
      r.onsuccess = () => ok((r.result as string | undefined) ?? null)
      r.onerror = () => fail(r.error)
    })
  } finally {
    db.close()
  }
}

export async function writeSave(key: string, text: string): Promise<void> {
  const db = await open()
  try {
    await new Promise<void>((ok, fail) => {
      const t = db.transaction(STORE, 'readwrite')
      t.objectStore(STORE).put(text, key)
      t.oncomplete = () => ok()
      t.onerror = t.onabort = () => fail(t.error)
    })
  } finally {
    db.close()
  }
}
